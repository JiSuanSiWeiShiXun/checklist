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
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
	"io/fs"
	"log"
	"net/http"
	"os"
	"qingdan/db"
	"slices"
	"strings"
	"time"
)

//go:embed migrations/*.sql
var migrations embed.FS

type server struct{ pool *sql.DB }
type principal struct {
	db.AuthenticateRow
	token uuid.UUID
}
type identityKey struct{}

func secret(name string) string {
	b, err := os.ReadFile("/run/secrets/" + name)
	must(err)
	s := strings.TrimSpace(string(b))
	raw, err := hex.DecodeString(s)
	if err != nil || len(raw) != 32 {
		log.Fatal("expected 32 random bytes in hex for ", name)
	}
	return s
}

func connect(role string) server {
	cfg, err := pgx.ParseConfig("host=/var/run/postgresql dbname=qingdan connect_timeout=4")
	must(err)
	cfg.User = map[string]string{"app": "qingdan_app", "issuer": "qingdan_issuer", "admin": "postgres"}[role]
	cfg.Password = secret(role)
	if role != "admin" {
		cfg.RuntimeParams["statement_timeout"] = "8s"
		cfg.RuntimeParams["lock_timeout"] = "2s"
		cfg.RuntimeParams["idle_in_transaction_session_timeout"] = "12s"
	}
	pool := stdlib.OpenDB(*cfg)
	pool.SetMaxOpenConns(12)
	pool.SetMaxIdleConns(4)
	pool.SetConnMaxLifetime(30 * time.Minute)
	pool.SetConnMaxIdleTime(2 * time.Minute)
	var unsafe bool
	must(pool.QueryRow(`SELECT current_user<>$1 OR ($1<>'postgres' AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)) FROM pg_roles WHERE rolname=current_user`, cfg.User).Scan(&unsafe))
	if unsafe {
		log.Fatal("unexpected database privileges")
	}
	return server{pool}
}

// pg_restore and the schema grants need role names, not login credentials.
// Never change an existing login until every pending migration has succeeded.
func (s server) bootstrap() {
	tx, err := s.pool.Begin()
	must(err)
	defer tx.Rollback()
	for _, name := range []string{"qingdan_issuer", "qingdan_app"} {
		var exists bool
		must(tx.QueryRow("SELECT EXISTS(SELECT FROM pg_roles WHERE rolname=$1)", name).Scan(&exists))
		if !exists {
			_, err = tx.Exec("CREATE ROLE " + name + " NOLOGIN")
			must(err)
		}
	}
	must(tx.Commit())
}

func (s server) migrate(ctx context.Context) {
	app, issuer, admin := secret("app"), secret("issuer"), secret("admin")
	if app == issuer || app == admin || issuer == admin {
		log.Fatal("use distinct secrets")
	}
	dir, err := fs.Sub(migrations, "migrations")
	must(err)
	provider, err := goose.NewProvider(goose.DialectPostgres, s.pool, dir)
	must(err)
	_, err = provider.HasPending(ctx) // reject gaps before provisioning roles
	must(err)
	current, target, err := provider.GetVersions(ctx)
	must(err)
	if current > target {
		log.Fatal("database is newer than this build")
	}
	s.bootstrap()
	_, err = provider.Up(ctx)
	must(err)

	tx, err := s.pool.BeginTx(ctx, nil)
	must(err)
	defer tx.Rollback()
	_, err = tx.Exec(`SET LOCAL log_statement='none'; SET LOCAL log_min_duration_statement=-1; SET LOCAL log_min_error_statement='panic'`)
	must(err)
	for role, key := range map[string]string{"qingdan_app": app, "qingdan_issuer": issuer} {
		// Both identifiers are constants and secret accepts exactly 64 hex digits.
		_, err = tx.Exec("ALTER ROLE " + role + " LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD '" + key + "'")
		must(err)
	}
	must(tx.Commit())
}

func main() {
	args := os.Args[1:]
	role := "app"
	if len(args) > 0 {
		switch args[0] {
		case "healthcheck":
			c := http.Client{Timeout: 2 * time.Second}
			r, err := c.Get("http://127.0.0.1:8080/qingdan/readyz")
			if err != nil || r.StatusCode != 200 {
				os.Exit(1)
			}
			r.Body.Close()
			return
		case "migrate", "bootstrap", "verify-restore":
			role = "admin"
		case "issue", "revoke":
			role = "issuer"
		default:
			log.Fatal("unknown command")
		}
	}
	s := connect(role)
	defer s.pool.Close()
	if role == "admin" {
		switch args[0] {
		case "verify-restore":
			s.verifyRestore()
		case "bootstrap":
			s.bootstrap()
		default:
			s.migrate(context.Background())
		}
		return
	}
	if role == "issuer" {
		if len(args) < 3 {
			log.Fatal("issue SUB rest|mcp read|write|confirm [duration] | revoke SUB TOKEN_ID")
		}
		sub, err := uuid.Parse(args[1])
		must(err)
		if args[0] == "revoke" && len(args) == 3 {
			id, err := uuid.Parse(args[2])
			must(err)
			s.revoke(sub, id)
			return
		}
		if args[0] != "issue" || len(args) < 4 || len(args) > 5 || !slices.Contains([]string{"rest", "mcp"}, args[2]) || !slices.Contains([]string{"read", "write", "confirm"}, args[3]) {
			log.Fatal("invalid scope")
		}
		ttl := 30 * 24 * time.Hour
		if len(args) == 5 {
			ttl, err = time.ParseDuration(args[4])
			must(err)
		}
		if ttl <= 0 || ttl > 90*24*time.Hour {
			log.Fatal("invalid duration")
		}
		fmt.Println(s.issue(sub, ttl, args[2], args[3]))
		return
	}
	var unsafe bool
	must(s.pool.QueryRow(`SELECT has_table_privilege('access_tokens','INSERT') OR has_any_column_privilege('access_tokens','UPDATE') OR pg_has_role('qingdan_issuer','MEMBER')`).Scan(&unsafe))
	if unsafe {
		log.Fatal("runtime role must not issue tokens")
	}
	must(s.serve())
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
func (s server) issue(sub uuid.UUID, ttl time.Duration, channel, privilege string) string {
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
	must(db.New(tx).Token(ctx, db.TokenParams{OwnerID: sub, ID: id, Digest: digest(token), ExpiresAt: time.Now().Add(ttl), Channel: sql.NullString{String: channel, Valid: true}, Privilege: sql.NullString{String: privilege, Valid: true}}))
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
	limiter := newLimiter()
	slots := make(chan struct{}, 16)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		r = r.WithContext(ctx)
		defer func() {
			if e := recover(); e != nil {
				writeError(w, failure(e))
			}
		}()
		if r.Method == "GET" && (r.URL.Path == "/qingdan/healthz" || r.URL.Path == "/qingdan/readyz") {
			if r.URL.Path == "/qingdan/readyz" {
				if !limiter.allow("ready", 2, 8) {
					w.WriteHeader(429)
					return
				}
				ping, stop := context.WithTimeout(ctx, time.Second)
				defer stop()
				if s.pool.PingContext(ping) != nil {
					w.WriteHeader(503)
					return
				}
			}
			w.WriteHeader(200)
			return
		}
		if !limiter.allow("all", 120, 240) {
			w.Header().Set("Retry-After", "1")
			fail(429, "rate_limited")
		}
		if r.Header.Get("Origin") != "" {
			fail(403, "origin_not_allowed")
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			w.Header().Set("Retry-After", "1")
			fail(503, "busy")
		}
		user, err := s.auth(r.Context(), r.Header.Get("Authorization"))
		if err == sql.ErrNoRows {
			w.Header().Set("WWW-Authenticate", "Bearer")
			fail(401, "unauthorized")
		}
		must(err)
		if !limiter.allow(user.OwnerID.String(), 20, 100) {
			w.Header().Set("Retry-After", "1")
			fail(429, "rate_limited")
		}
		channel := "rest"
		if r.URL.Path == "/qingdan/mcp" {
			channel = "mcp"
		}
		if user.Channel.String != channel || r.URL.EscapedPath() != r.URL.Path {
			fail(403, "scope_denied")
		}
		if channel == "rest" {
			user.authorize(r.Method == "GET", r.Method == "DELETE" || strings.HasSuffix(r.URL.Path, "/advance") || strings.HasSuffix(r.URL.Path, "/finalize"))
		}
		r.Body = http.MaxBytesReader(w, r.Body, 5<<20)
		mux.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), identityKey{}, user)))
	})
}
