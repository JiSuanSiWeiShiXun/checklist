package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	_ "github.com/jackc/pgx/v5/stdlib"
	"golang.org/x/time/rate"
)

const issuer = "https://youling.org.cn/realms/hubu"
const prefix = "/v1/qingdan/"
const maxList, maxTotal = 192 << 10, 768 << 10

type service struct {
	db       *sql.DB
	verifier *oidc.IDTokenVerifier
	check    func(context.Context, string, string) bool
}

func verifier(keys oidc.KeySet) *oidc.IDTokenVerifier {
	return oidc.NewVerifier(issuer, keys, &oidc.Config{ClientID: "hubu", SupportedSigningAlgs: []string{"RS256"}})
}

func (s service) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET "+prefix+"share/{id}", s.open)
	mux.HandleFunc("POST "+prefix+"sync", s.private(s.sync))
	mux.HandleFunc("POST "+prefix+"share", s.private(s.share))
	mux.HandleFunc("DELETE "+prefix+"account", s.private(s.erase))
	limit := rate.NewLimiter(30, 60)
	slots := make(chan struct{}, 12)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		if !limit.Allow() {
			w.WriteHeader(429)
			return
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			w.WriteHeader(429)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 16*time.Second)
		defer cancel()
		mux.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (s service) private(action func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		raw, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok {
			w.WriteHeader(401)
			return
		}
		token, err := s.verifier.Verify(r.Context(), raw)
		var claims struct {
			Azp, Typ string
			Nbf      int64
		}
		if err != nil || token.Subject == "" || token.Claims(&claims) != nil || claims.Azp != "qingdan" || claims.Typ != "Bearer" || claims.Nbf > time.Now().Unix() || !slices.Contains(token.Audience, "qingdan") || !token.Expiry.After(time.Now()) {
			w.WriteHeader(401)
			return
		}
		action(w, r, token.Subject)
	}
}

func read(w http.ResponseWriter, r *http.Request, value any) bool {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		w.WriteHeader(413)
		return false
	}
	if json.Unmarshal(b, value) != nil {
		w.WriteHeader(400)
		return false
	}
	return true
}

func (s service) erase(w http.ResponseWriter, r *http.Request, user string) {
	if _, err := s.db.ExecContext(r.Context(), "DELETE FROM cloud_lists WHERE owner_id=$1", user); err != nil {
		w.WriteHeader(503)
		return
	}
	w.WriteHeader(204)
}

func main() {
	dsn := os.Getenv("QINGDAN_DATABASE_URL")
	if dsn == "" {
		log.Fatal("missing QINGDAN_DATABASE_URL")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil || db.Ping() != nil {
		log.Fatal("database unavailable")
	}
	db.SetMaxOpenConns(8)
	defer db.Close()
	if len(os.Args) == 3 && os.Args[1] == "erase" {
		if _, err = db.Exec("DELETE FROM cloud_lists WHERE owner_id=$1", os.Args[2]); err != nil {
			log.Fatal("erase failed")
		}
		return
	}
	go func() {
		for {
			if _, err := db.Exec("DELETE FROM cloud_shares WHERE expires_at<=now()"); err != nil {
				log.Print("cleanup failed")
			}
			time.Sleep(time.Minute)
		}
	}()
	ctx := oidc.ClientContext(context.Background(), &http.Client{Timeout: 6 * time.Second})
	s := service{db, verifier(oidc.NewRemoteKeySet(ctx, issuer+"/protocol/openid-connect/certs")), checkText}
	server := http.Server{Addr: "127.0.0.1:8097", Handler: s.routes(), ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 30 * time.Second, ErrorLog: log.New(io.Discard, "", 0)}
	log.Fatal(server.ListenAndServe())
}

type record struct {
	ID       string          `json:"id"`
	Base     string          `json:"base,omitempty"`
	Version  string          `json:"version"`
	Data     json.RawMessage `json:"data"`
	Previous []string        `json:"previous,omitempty"`
}

func (r record) deleted() bool { return string(r.Data) == "null" }

func merge(records, changes []record) ([]record, int) {
	pos := map[string]int{}
	for i, r := range records {
		pos[r.ID] = i
	}
	for _, c := range changes {
		if len(c.Data) > maxList {
			return nil, 413
		}
		if c.ID == "" || len(c.ID) > 128 || len(c.Version) != 36 || len(c.Data) == 0 {
			return nil, 400
		}
		var list map[string]json.RawMessage
		var id, title string
		if !c.deleted() && (json.Unmarshal(c.Data, &list) != nil || json.Unmarshal(list["id"], &id) != nil || id != c.ID || json.Unmarshal(list["title"], &title) != nil) {
			return nil, 400
		}
		c.Previous = nil // Never take version history from the client.
		i, found := pos[c.ID]
		if found && (records[i].Version == c.Version || slices.Contains(records[i].Previous, c.Version)) {
			continue
		}
		// The fork may still exist after the original list was deleted.
		if _, forked := pos[c.Version]; forked && c.ID != c.Version {
			continue
		}
		if found && records[i].Version != c.Base {
			// A stale deletion never beats an edit. A stale edit revives a deletion.
			if c.deleted() {
				continue
			}
			if !records[i].deleted() {
				c.ID, found = c.Version, false
				list["id"], _ = json.Marshal(c.ID)
				list["title"], _ = json.Marshal(title + "（另一台手机改的）")
				c.Data, _ = json.Marshal(list)
			}
		}
		c.Base = ""
		if found {
			// Remember recent acknowledgments even if another device has since edited.
			previous := records[i].Previous
			c.Previous = append([]string{records[i].Version}, previous[:min(63, len(previous))]...)
			records[i] = c
		} else {
			pos[c.ID] = len(records)
			records = append(records, c)
		}
	}
	return records, 200
}

func (s service) sync(w http.ResponseWriter, r *http.Request, user string) {
	var in struct {
		Epoch   string
		Changes []record
	}
	if !read(w, r, &in) {
		return
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer tx.Rollback()
	if in.Epoch == "" {
		_, err = tx.ExecContext(ctx, "INSERT INTO cloud_lists VALUES ($1,$2,'[]',now()) ON CONFLICT DO NOTHING", user, rand.Text())
		if err != nil {
			w.WriteHeader(503)
			return
		}
	}
	var epoch string
	var raw []byte
	var rows []record
	err = tx.QueryRowContext(ctx, "SELECT epoch,records FROM cloud_lists WHERE owner_id=$1 FOR UPDATE", user).Scan(&epoch, &raw)
	if err == sql.ErrNoRows || err == nil && in.Epoch != "" && in.Epoch != epoch {
		w.WriteHeader(410)
		return
	}
	if err != nil || json.Unmarshal(raw, &rows) != nil {
		w.WriteHeader(503)
		return
	}
	rows, status := merge(rows, in.Changes)
	if status != 200 {
		w.WriteHeader(status)
		return
	}
	raw, err = json.Marshal(rows)
	if err != nil || len(raw) > maxTotal {
		w.WriteHeader(413)
		return
	}
	if len(in.Changes) > 0 {
		_, err = tx.ExecContext(ctx, "UPDATE cloud_lists SET records=$2,updated_at=now() WHERE owner_id=$1", user, string(raw))
	}
	if err != nil || tx.Commit() != nil {
		w.WriteHeader(503)
		return
	}
	// A retry may have been superseded by another device before its reply.
	prior := map[string]bool{}
	for i := range rows {
		for _, version := range rows[i].Previous {
			prior[version] = true
		}
		rows[i].Previous = nil
	}
	var superseded []string
	for _, c := range in.Changes {
		if prior[c.Version] {
			superseded = append(superseded, c.Version)
		}
	}
	json.NewEncoder(w).Encode(map[string]any{"epoch": epoch, "records": rows, "superseded": superseded})
}
