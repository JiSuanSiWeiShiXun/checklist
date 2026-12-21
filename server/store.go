package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/sqlc-dev/pqtype"
	"log"
	"maps"
	"math"
	"qingdan/db"
	"slices"
	"strconv"
	"strings"
	"time"
)

type obj = map[string]any
type problem struct {
	status int
	data   obj
}

func fail(status int, code string) { panic(problem{status, obj{"code": code, "message": code}}) }
func must(err error) {
	if err != nil {
		panic(err)
	}
}

func require(ok bool) {
	if !ok {
		fail(400, "invalid_arguments")
	}
}

func failure(e any) problem {
	if p, ok := e.(problem); ok {
		return p
	}
	status, code := 500, "internal_error"
	var pe *pgconn.PgError
	if e == context.DeadlineExceeded || e == context.Canceled {
		status, code = 503, "request_timeout"
	} else if e == sql.ErrNoRows {
		status, code = 404, "not_found"
	} else if err, ok := e.(error); ok && errors.As(err, &pe) {
		switch pe.ConstraintName {
		case "immutable_box_code":
			return problem{409, obj{"code": "box_code_fixed", "message": "箱号不可更改，请新建箱子再把物品移过去"}}
		case "box_code":
			return problem{409, obj{"code": "box_code_reserved", "message": "箱号已使用，请选择已有箱子或输入新箱号"}}
		}
		switch pe.Code {
		case "55P03", "57014":
			status, code = 503, "retry_later"
		case "23503":
			status, code = 404, "not_found"
		case "23505":
			status, code = 409, "duplicate"
		default:
			if strings.HasPrefix(pe.Code, "22") || strings.HasPrefix(pe.Code, "23") {
				status, code = 400, "invalid_value"
			}
		}
		if status == 500 {
			log.Print(pe.Code, ": ", pe.Message)
		}
	} else {
		log.Printf("unexpected error %T", e)
	}
	return problem{status, obj{"code": code, "message": code}}
}

func encode(v any) []byte { b, err := json.Marshal(v); must(err); return b }
func decode(b []byte) obj { var m obj; require(json.Unmarshal(b, &m) == nil && m != nil); return m }
func str(m obj, key string) string {
	if m[key] == nil {
		return ""
	}
	v, ok := m[key].(string)
	require(ok)
	return v
}

func flag(m obj, key string) bool {
	if _, ok := m[key]; !ok {
		return false
	}
	v, ok := m[key].(bool)
	require(ok)
	return v
}

func number(v any) int {
	switch n := v.(type) {
	case float64:
		require(math.Trunc(n) == n && math.Abs(n) <= 9007199254740991)
		return int(n)
	case int:
		return n
	case string:
		value, err := strconv.Atoi(n)
		require(err == nil)
		return value
	default:
		fail(400, "invalid_number")
		return 0
	}
}
func object(v any) obj  { m, ok := v.(obj); require(ok && m != nil); return m }
func array(v any) []any { a, ok := v.([]any); require(ok); return a }
func check(m obj, fields string) {
	allowed := strings.Fields(fields)
	for k := range m {
		if !slices.Contains(allowed, k) {
			fail(400, "unknown_field:"+k)
		}
	}
}

func rejectIdentity(v any) {
	switch x := v.(type) {
	case obj:
		for k, val := range x {
			switch strings.ToLower(k) {
			case "owner_id", "owner", "user", "user_id", "userid", "ownerid", "sub", "keycloak_sub":
				fail(400, "identity_forbidden")
			}
			rejectIdentity(val)
		}
	case []any:
		if len(x) > maxAggregate {
			fail(413, "batch_too_large")
		}
		for _, val := range x {
			rejectIdentity(val)
		}
	}
}

func newID() string          { id, err := uuid.NewV7(); must(err); return id.String() }
func validID(id string) bool { v, e := uuid.Parse(id); return e == nil && v.String() == id }
func now() string            { return time.Now().UTC().Format(time.RFC3339Nano) }

type service struct {
	ctx context.Context
	*sql.Tx
	*db.Queries
	principal
	via       string
	operation uuid.UUID
	writes    int
}

// A failure aborts the entire command (including batch writes, audit and dedup records).
// The only recovery boundaries are here and the HTTP adapter.
func (s server) run(ctx context.Context, via string, args obj, fn func(*service) obj) (out obj, err *problem) {
	defer func() {
		if e := recover(); e != nil {
			p := failure(e)
			err = &p
		}
	}()
	rejectIdentity(args)
	for _, k := range []string{"items", "entries", "operations", "updates", "item_ids", "exclude", "checklists", "categories"} {
		if rows, ok := args[k].([]any); ok {
			batchLimit(len(rows))
		}
	}
	u := ctx.Value(identityKey{}).(principal)
	tx := s.begin(ctx, u.OwnerID)
	defer tx.Rollback()
	// Serialize per owner so event cursors never skip an uncommitted lower sequence.
	_, e := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, u.OwnerID.String())
	must(e)
	a := &service{ctx: ctx, Tx: tx, Queries: db.New(tx), principal: u, via: via, operation: uuid.New()}
	out = fn(a)
	if flag(args, "dry_run") {
		out["dry_run"] = true
	} else {
		must(tx.Commit())
	}
	return
}

func (a *service) once(key string, input any, fn func() obj) obj {
	if key == "" {
		return fn()
	}
	require(len(key) <= 512)
	hash := fmt.Sprintf("%x", digest(string(encode(input))))
	r, err := a.GetRequest(a.ctx, db.GetRequestParams{OwnerID: a.OwnerID, Key: key})
	if err == nil {
		if r.Fingerprint != hash {
			fail(409, "key_reused")
		}
		return decode(r.Result)
	}
	if err != sql.ErrNoRows {
		must(err)
	}
	result := fn()
	must(a.SaveRequest(a.ctx, db.SaveRequestParams{OwnerID: a.OwnerID, Key: key, Fingerprint: hash, Result: encode(result)}))
	return result
}

// Table names and predicates are internal constants. Values always use parameters.
func (a *service) rows(table, where string, params ...any) []obj {
	out := a.queryRows(table, where, maxAggregate+1, params...)
	if len(out) > maxAggregate {
		fail(413, "aggregate_too_large")
	}
	return out
}
func (a *service) queryRows(table, where string, n int, params ...any) []obj {
	q := `SELECT to_jsonb(t)-'owner_id' FROM ` + pgx.Identifier{table}.Sanitize() + ` t WHERE owner_id=$1 AND deleted_at IS NULL ` + where + fmt.Sprintf(` ORDER BY id LIMIT $%d`, len(params)+2)
	params = append(params, n)
	rs, err := a.QueryContext(a.ctx, q, append([]any{a.OwnerID}, params...)...)
	must(err)
	defer rs.Close()
	out := []obj{}
	bytesRead := 0
	for rs.Next() {
		var raw []byte
		must(rs.Scan(&raw))
		bytesRead += len(raw)
		if bytesRead > 8<<20 {
			fail(413, "result_too_large")
		}
		out = append(out, decode(raw))
	}
	must(rs.Err())
	return out
}

func (a *service) get(table, id string) obj {
	if !validID(id) {
		fail(404, "not_found")
	}
	rows := a.rows(table, "AND id=$2", id)
	if len(rows) == 0 {
		fail(404, "not_found")
	}
	return rows[0]
}

func expect(old, patch obj) {
	if v, ok := patch["expected_version"]; ok {
		if number(v) != number(old["version"]) {
			panic(problem{409, obj{"code": "conflict", "message": "version conflict", "current": old, "version": old["version"]}})
		}
		delete(patch, "expected_version")
	}
}

// jsonb_populate_record coerces arbitrary JSON into text. Reject malformed
// values before the database can interpret e.g. an object as an item name.
func validatePatch(data obj) {
	for k, v := range data {
		if v == nil {
			continue
		}
		switch k {
		case "snapshot", "source_filter":
			object(v)
		case "tags":
			for _, tag := range array(v) {
				_, ok := tag.(string)
				require(ok)
			}
		case "quantity", "sort", "purchase_price_cents", "expected_price_cents":
			switch v.(type) {
			case float64, int:
				n := number(v)
				require(n <= 9007199254740991)
			default:
				fail(400, "invalid_number")
			}
		case "fragile", "valuable", "pinned", "archived", "checked", "collapsed", "indeterminate":
			flag(data, k)
		default:
			str(data, k)
		}
	}
}

func (a *service) save(table string, old, patch obj, action string) obj {
	a.writes++
	if a.writes > maxAggregate {
		fail(413, "batch_too_large")
	}
	data := maps.Clone(patch)
	validatePatch(data)
	if table == "scene_items" {
		data["updated_via"] = a.via
	}
	name := pgx.Identifier{table}.Sanitize()
	var q string
	if old == nil {
		if _, ok := data["id"]; !ok {
			data["id"] = newID()
		}
		require(validID(str(data, "id")))
		data["owner_id"] = a.OwnerID
	} else {
		expect(old, data)
		data["version"] = number(old["version"]) + 1
		data["updated_at"] = now()
	}
	columns := []string{}
	for k := range data {
		columns = append(columns, pgx.Identifier{k}.Sanitize())
	}
	cols := strings.Join(columns, ",")
	source := `(SELECT ` + cols + ` FROM jsonb_populate_record(NULL::` + name + `,$1::jsonb))`
	params := []any{encode(data)}
	if old == nil {
		q = `INSERT INTO ` + name + ` AS t (` + cols + `) ` + source
	} else {
		q = `UPDATE ` + name + ` AS t SET (` + cols + `)=` + source + ` WHERE owner_id=$2 AND id=$3 AND version=$4`
		params = append(params, a.OwnerID, old["id"], number(old["version"]))
	}
	var raw []byte
	must(a.QueryRowContext(a.ctx, q+` RETURNING to_jsonb(t)-'owner_id'`, params...).Scan(&raw))
	out := decode(raw)
	if len(raw) > 32<<10 {
		fail(413, "record_too_large")
	}
	must(a.Audit(a.ctx, db.AuditParams{OwnerID: a.OwnerID, Operation: a.operation, Entity: table, EntityID: uuid.MustParse(str(out, "id")), Action: action, BeforeRow: pqtype.NullRawMessage{RawMessage: encode(old), Valid: old != nil}, AfterRow: raw, Via: a.via, ActorClient: a.token}))
	return out
}
