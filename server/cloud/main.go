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
	"reflect"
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
	mux.HandleFunc("POST "+prefix+"account", s.private(s.login))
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
	epoch := r.Header.Get("X-Qingdan-Epoch")
	if epoch == "" {
		w.WriteHeader(400)
		return
	}
	var deleted int
	err := s.db.QueryRowContext(r.Context(), "DELETE FROM cloud_lists WHERE owner_id=$1 AND epoch=$2 RETURNING 1", user, epoch).Scan(&deleted)
	if err == sql.ErrNoRows {
		w.WriteHeader(410)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	w.WriteHeader(204)
}

// Operator erasure also removes snapshots left behind by a self-service deletion.
func eraseOwner(db *sql.DB, owner string) error {
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	// Serialize with share preparation, which locks the list row first.
	if _, err = tx.Exec("DELETE FROM cloud_lists WHERE owner_id=$1", owner); err != nil {
		return err
	}
	if _, err = tx.Exec("DELETE FROM cloud_shares WHERE owner_id=$1", owner); err != nil {
		return err
	}
	return tx.Commit()
}

func cleanupShares(db *sql.DB) error {
	_, err := db.Exec("DELETE FROM cloud_shares WHERE expires_at<=now()")
	return err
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
		if err := eraseOwner(db, os.Args[2]); err != nil {
			log.Fatal("erase failed")
		}
		return
	}
	go func() {
		for {
			if err := cleanupShares(db); err != nil {
				log.Print("cleanup failed")
			}
			time.Sleep(time.Minute)
		}
	}()
	ctx := oidc.ClientContext(context.Background(), &http.Client{Timeout: 6 * time.Second})
	s := service{db, verifier(oidc.NewRemoteKeySet(ctx, issuer+"/protocol/openid-connect/certs")), checkText}
	addr := os.Getenv("QINGDAN_LISTEN_ADDR")

	if addr == "" {
		addr = "127.0.0.1:8097"
	}
	server := http.Server{Addr: addr, Handler: s.routes(), ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second, IdleTimeout: 30 * time.Second, ErrorLog: log.New(io.Discard, "", 0)}
	log.Fatal(server.ListenAndServe())
}

func (s service) login(w http.ResponseWriter, r *http.Request, user string) {
	var epoch string
	err := s.db.QueryRowContext(r.Context(), `INSERT INTO cloud_lists VALUES ($1,$2,'[]',now())
 ON CONFLICT(owner_id) DO UPDATE SET owner_id=excluded.owner_id RETURNING epoch`, user, rand.Text()).Scan(&epoch)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"epoch": epoch})
}

type record struct {
	ID      string          `json:"id"`
	Version int64           `json:"version"`
	Data    json.RawMessage `json:"data"`
}

// A conflict never writes a new list. Only the phone knows the latest draft.
func merge(rows, changes []record) ([]record, []string, int) {
	pos := map[string]int{}
	for i, r := range rows {
		pos[r.ID] = i
	}
	conflicts := []string{}
	for _, c := range changes {
		if len(c.Data) > maxList {
			return nil, nil, 413
		}
		var next, current map[string]any
		if c.ID == "" || len(c.ID) > 128 || json.Unmarshal(c.Data, &next) != nil {
			return nil, nil, 400
		}
		if _, ok := next["title"].(string); next != nil && (!ok || next["id"] != c.ID) {
			return nil, nil, 400
		}
		i, found := pos[c.ID]
		if !found {
			if c.Version != 0 {
				return nil, nil, 409
			}
			i = len(rows)
			pos[c.ID] = i
			rows = append(rows, record{})
		} else if json.Unmarshal(rows[i].Data, &current) != nil {
			return nil, nil, 503
		} else if reflect.DeepEqual(next, current) {
			continue
		}
		if rows[i].Version != c.Version {
			conflicts = append(conflicts, c.ID)
			continue
		}
		c.Version++
		rows[i] = c
	}
	return rows, conflicts, 200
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
	var epoch string
	var raw []byte
	var rows []record
	err = tx.QueryRowContext(ctx, "SELECT epoch,records FROM cloud_lists WHERE owner_id=$1 FOR UPDATE", user).Scan(&epoch, &raw)
	if err == sql.ErrNoRows || err == nil && in.Epoch != epoch {
		w.WriteHeader(410)
		return
	}
	if err != nil || json.Unmarshal(raw, &rows) != nil {
		w.WriteHeader(503)
		return
	}
	rows, conflicts, status := merge(rows, in.Changes)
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
	json.NewEncoder(w).Encode(map[string]any{"epoch": epoch, "records": rows, "conflicts": conflicts})
}
