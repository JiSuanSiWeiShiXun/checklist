package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"embed"
	"encoding/hex"
	"fmt"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"log"
	"net/http"
	"os"
	"qingdan/db"
	"strings"
	"time"
)

//go:embed migrations/*.sql
var migrations embed.FS

type server struct{ pool *sql.DB }
type principal struct {
	db.User
	token uuid.UUID
}
type identityKey struct{}

func main() {
	pool, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	must(err)
	defer pool.Close()
	s := server{pool}
	args := os.Args[1:]
	if len(args) > 0 && args[0] == "migrate" {
		goose.SetBaseFS(migrations)
		must(goose.SetDialect("postgres"))
		must(goose.Up(pool, "migrations"))
		return
	}
	var unsafe bool
	must(pool.QueryRow(`SELECT rolsuper OR rolbypassrls OR current_user <> 'qingdan_app' FROM pg_roles WHERE rolname=current_user`).Scan(&unsafe))
	if unsafe {
		log.Fatal("runtime requires unprivileged qingdan_app")
	}
	if len(args) > 0 {
		if len(args) < 2 {
			log.Fatal("issue SUB [duration] | revoke SUB TOKEN_ID")
		}
		sub, err := uuid.Parse(args[1])
		must(err)
		switch args[0] {
		case "issue":
			ttl := 30 * 24 * time.Hour
			if len(args) == 3 {
				ttl, err = time.ParseDuration(args[2])
				must(err)
			}
			if ttl <= 0 || len(args) > 3 {
				log.Fatal("invalid duration")
			}
			fmt.Println(s.issue(sub, ttl))
		case "revoke":
			if len(args) != 3 {
				log.Fatal("revoke SUB TOKEN_ID")
			}
			id, err := uuid.Parse(args[2])
			must(err)
			s.revoke(sub, id)
		default:
			log.Fatal("unknown command")
		}
		return
	}
	h := http.Server{Addr: ":8080", Handler: s.handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	log.Fatal(h.ListenAndServe())
}

func (s server) begin(ctx context.Context, owner uuid.UUID) *sql.Tx {
	tx, err := s.pool.BeginTx(ctx, nil)
	must(err)
	if _, err = tx.ExecContext(ctx, `SELECT set_config('app.owner_id',$1,true)`, owner.String()); err != nil {
		tx.Rollback()
		must(err)
	}
	return tx
}

func digest(text string) []byte { sum := sha256.Sum256([]byte(text)); return sum[:] }
func (s server) issue(sub uuid.UUID, ttl time.Duration) string {
	ctx := context.Background()
	tx := s.begin(ctx, sub)
	defer tx.Rollback()
	_, err := tx.Exec(`INSERT INTO users(owner_id,keycloak_sub) VALUES($1,$1) ON CONFLICT(owner_id) DO NOTHING`, sub)
	must(err)
	id := uuid.New()
	secret := make([]byte, 32)
	_, err = rand.Read(secret)
	must(err)
	token := "qd." + sub.String() + "." + id.String() + "." + hex.EncodeToString(secret)
	must(db.New(tx).Token(ctx, db.TokenParams{OwnerID: sub, ID: id, Digest: digest(token), ExpiresAt: time.Now().Add(ttl)}))
	must(tx.Commit())
	return token
}

func (s server) revoke(sub, id uuid.UUID) {
	ctx := context.Background()
	tx := s.begin(ctx, sub)
	defer tx.Rollback()
	n, err := db.New(tx).Revoke(ctx, db.RevokeParams{OwnerID: sub, ID: id})
	must(err)
	if n != 1 {
		panic("token not found")
	}
	must(tx.Commit())
}

func (s server) auth(ctx context.Context, header string) (principal, error) {
	raw, ok := strings.CutPrefix(header, "Bearer ")
	p := strings.Split(raw, ".")
	if !ok || len(p) != 4 || p[0] != "qd" {
		return principal{}, sql.ErrNoRows
	}
	owner, e := uuid.Parse(p[1])
	id, e2 := uuid.Parse(p[2])
	if e != nil || e2 != nil {
		return principal{}, sql.ErrNoRows
	}
	tx := s.begin(ctx, owner)
	defer tx.Rollback()
	user, err := db.New(tx).Authenticate(ctx, db.AuthenticateParams{OwnerID: owner, ID: id, Digest: digest(raw)})
	return principal{user, id}, err
}

func (s server) handler() http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/qingdan/mcp", s.mcp())
	mux.HandleFunc("/qingdan/api/v1/", s.rest)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if e := recover(); e != nil {
				writeError(w, failure(e))
			}
		}()
		if r.Header.Get("Origin") != "" {
			fail(403, "origin_not_allowed")
		}
		user, err := s.auth(r.Context(), r.Header.Get("Authorization"))
		if err == sql.ErrNoRows {
			w.Header().Set("WWW-Authenticate", "Bearer")
			fail(401, "unauthorized")
		}
		must(err)
		r.Body = http.MaxBytesReader(w, r.Body, 5<<20)
		mux.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), identityKey{}, user)))
	})
}
