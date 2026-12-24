package main

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-jose/go-jose/v4"
)

func edit(base int64, title string) record {
	data := `null`
	if title != "" {
		data = fmt.Sprintf(`{"id":"list","title":%q}`, title)
	}
	return record{"list", base, json.RawMessage(data)}
}
func TestDevices(t *testing.T) {
	a, b, del := edit(1, "first"), edit(1, "second"), edit(1, "")
	for _, tt := range []struct {
		name      string
		changes   []record
		want      string
		conflicts int
	}{
		{"replay", []record{a, a}, "first", 0}, {"concurrent", []record{a, b, b}, "first", 2},
		{"delete last", []record{a, del}, "first", 1}, {"edit last", []record{del, b}, "null", 1}, {"remove", []record{del, del}, "null", 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			rows, conflicts, status := merge([]record{edit(1, "old")}, tt.changes)
			if status != 200 || len(rows) != 1 || rows[0].Version != 2 || !strings.Contains(string(rows[0].Data), tt.want) || len(conflicts) != tt.conflicts {
				t.Fatal(status, rows, conflicts)
			}
		})
	}
	rows, _, _ := merge(nil, []record{edit(0, "old"), a})
	for i := 2; i < 68; i++ {
		rows, _, _ = merge(rows, []record{edit(int64(i), fmt.Sprint(i))})
	}
	for _, latest := range []string{"latest", ""} {
		result, c, status := merge(slices.Clone(rows), []record{edit(68, latest), a})
		if status != 200 || len(c) != 1 || len(result) != 1 || result[0].Version != 69 || string(result[0].Data) != string(edit(0, latest).Data) {
			t.Fatal("old request replayed", result)
		}
	}
	if _, _, status := merge(nil, []record{edit(0, strings.Repeat("a", maxList))}); status != 413 {
		t.Fatal(status)
	}
	if _, _, status := merge(nil, []record{a}); status != 409 {
		t.Fatal("missing base", status)
	}
}
func fixture(t *testing.T, db *sql.DB) (func(string, string, string, string, int) string, func(map[string]any) string) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	signer, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: key}, nil)
	if err != nil {
		t.Fatal(err)
	}
	token := func(extra map[string]any) string {
		claims := map[string]any{"iss": issuer, "aud": []string{"hubu", "qingdan"}, "azp": "qingdan", "sub": "test-a", "typ": "Bearer", "exp": time.Now().Unix() + 900}
		for k, v := range extra {
			claims[k] = v
		}
		data, _ := json.Marshal(claims)
		signed, err := signer.Sign(data)
		if err != nil {
			t.Fatal(err)
		}
		raw, _ := signed.CompactSerialize()
		return raw
	}
	handler := service{db, verifier(&oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}), func(_ context.Context, code, content string) bool {
		return code == "ok" && !strings.Contains(content, "private")
	}}.routes()
	return func(method, path, auth, data string, expected int) string {
		t.Helper()
		r := httptest.NewRequest(method, prefix+path, strings.NewReader(data))
		if method == "DELETE" {
			r.Header.Set("X-Qingdan-Epoch", data)
		}
		w := httptest.NewRecorder()
		if auth != "" {
			r.Header.Set("Authorization", "Bearer "+auth)
		}
		handler.ServeHTTP(w, r)
		if w.Code != expected {
			t.Fatalf("%s: %d expected %d", method, w.Code, expected)
		}
		return w.Body.String()
	}, token
}
func TestAuth(t *testing.T) {
	do, sign := fixture(t, nil)
	_, other := fixture(t, nil)
	for _, claim := range []map[string]any{{"azp": "other"}, {"aud": "hubu"}, {"aud": "qingdan"}, {"iss": "other"}, {"exp": 0}, {"typ": "ID"}, {"sub": ""}} {
		do("POST", "sync", sign(claim), "{}", 401)
	}
	do("POST", "sync", other(nil), "{}", 401)
	do("POST", "share", "", "{}", 401)
	do("POST", "sync", sign(nil), strings.Repeat("x", 1<<20+1), 413)
}
func TestShareDatabaseUnavailable(t *testing.T) {
	db, err := sql.Open("pgx", "")
	if err != nil {
		t.Fatal(err)
	}
	db.Close()
	do, _ := fixture(t, db)
	do("GET", "share/"+rand.Text(), "", "", 503)
	do("GET", "share/"+strings.Repeat("0", 26), "", "", 404)
}
func TestPostgres(t *testing.T) {
	url := os.Getenv("QINGDAN_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("use check.ps1 for isolated database")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	schema, err := os.ReadFile("schema.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(string(schema)); err != nil {
		t.Fatal(err)
	}
	do, sign := fixture(t, db)
	a, b := sign(nil), sign(map[string]any{"sub": "test-b"})
	open := func(token string) string {
		var acct struct{ Epoch string }
		if json.Unmarshal([]byte(do("POST", "account", token, "{}", 200)), &acct) != nil || acct.Epoch == "" {
			t.Fatal("open account")
		}
		return acct.Epoch
	}
	do("POST", "sync", a, `{}`, 410)
	ea, eb := open(a), open(b)
	if open(a) != ea || ea == eb {
		t.Fatal("epoch")
	}
	in, _ := json.Marshal(map[string]any{"epoch": ea, "user_id": "test-b", "changes": []record{edit(0, "first")}})
	out := do("POST", "sync", a, string(in), 200)
	var state struct {
		Epoch   string
		Records []record
	}
	if json.Unmarshal([]byte(out), &state) != nil || len(state.Records) != 1 {
		t.Fatal("not persisted")
	}
	if do("POST", "sync", a, string(in), 200) != out {
		t.Fatal("not idempotent")
	}
	do("POST", "sync", b, string(in), 410)
	if strings.Contains(do("POST", "sync", b, `{"epoch":"`+eb+`","user_id":"test-a"}`, 200), "first") {
		t.Fatal("cross-user read")
	}
	share := `{"epoch":"` + state.Epoch + `","code":"ok","list":{"title":"first","name":"  小王  ","description":"private","items":[{"title":"bag","children":[{"title":"book","checked":true,"note":"private"}]}]}}`
	do("POST", "share", a, strings.Replace(share, "ok", "blocked", 1), 422)
	do("POST", "share", a, strings.Replace(share, "  小王  ", "private", 1), 422)
	var card struct{ ID, Name string }
	create := func() string {
		if json.Unmarshal([]byte(do("POST", "share", a, share, 200)), &card) != nil || len(card.ID) != 26 || card.Name != "小王" {
			t.Fatal("share id")
		}
		return "share/" + card.ID
	}
	path := create()
	// A blocked code would fail if the cached projection were checked again.
	for range 4 {
		out := do("POST", "share", a, strings.Replace(share, "ok", "blocked", 1), 200)
		var repeated struct{ ID, Name string }
		if json.Unmarshal([]byte(out), &repeated) != nil || repeated.ID != card.ID || repeated.Name != card.Name {
			t.Fatal("different duplicate card")
		}
	}
	var count int
	if db.QueryRow("SELECT count(*) FROM cloud_shares").Scan(&count) != nil || count != 1 {
		t.Fatal("duplicate shares", count)
	}
	do("POST", "share", a, strings.Replace(share, "first", strings.Repeat("x", 2501), 1), 413)
	if _, err = db.Exec("INSERT INTO cloud_shares(id,owner_id,snapshot) VALUES ('quota','test-a',to_json(repeat('x',786432)))"); err != nil {
		t.Fatal(err)
	}
	do("POST", "share", a, strings.NewReplacer("ok", "blocked", "first", "other").Replace(share), 507)
	if _, err = db.Exec("DELETE FROM cloud_shares WHERE id='quota'"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("UPDATE cloud_shares SET expires_at=now()+interval '1 minute'"); err != nil {
		t.Fatal(err)
	}
	if path == create() {
		t.Fatal("reused a nearly expired card")
	}
	body := do("GET", path, "", "", 200)
	if !strings.Contains(body, `"name":"小王"`) || !strings.Contains(body, "first") || strings.Contains(body, "private") || strings.Contains(body, "checked") || !strings.Contains(body, "book") {
		t.Fatal(body)
	}
	do("POST", "share", a, strings.Replace(share, `"name":"  小王  "`, `"name":"坏\n名字"`, 1), 400)
	do("POST", "share", a, strings.Replace(share, `"name":"  小王  "`, `"name":"`+strings.Repeat("长", 41)+`"`, 1), 400)
	for _, control := range []string{"\u0085", "\u2028", "\u2029"} {
		do("POST", "share", a, strings.Replace(share, "  小王  ", "A"+control+"B", 1), 400)
	}
	// A nameless legacy request may use the full 2500-character audit limit.
	limit, _ := json.Marshal(map[string]any{"epoch": ea, "code": "ok", "list": snapshot{Title: "X", Items: []item{{Title: strings.Repeat("x", 2496)}}}})
	var legacy struct{ ID, Name string }
	if json.Unmarshal([]byte(do("POST", "share", a, string(limit), 200)), &legacy) != nil || len(legacy.ID) != 26 || legacy.Name != "" {
		t.Fatal("legacy share response", legacy)
	}
	if _, err = db.Exec("DELETE FROM cloud_shares WHERE id=$1", legacy.ID); err != nil {
		t.Fatal(err)
	}
	do("GET", "share/"+rand.Text(), "", "", 404)
	changed, _ := json.Marshal(map[string]any{"epoch": ea, "changes": []record{edit(1, "changed")}})
	if !strings.Contains(do("POST", "sync", a, string(changed), 200), "changed") || do("GET", path, "", "", 200) != body {
		t.Fatal("editing the original changed the snapshot")
	}
	do("DELETE", "account", a, "", 400)
	do("DELETE", "account", b, ea, 410)
	do("DELETE", "account", a, ea, 204)
	if do("GET", path, "", "", 200) != body {
		t.Fatal("deleting the list changed the snapshot")
	}
	do("POST", "share", a, share, 410)
	if _, err = db.Exec("UPDATE cloud_shares SET expires_at=now() WHERE id=$1", strings.TrimPrefix(path, "share/")); err != nil {
		t.Fatal(err)
	}
	do("GET", path, "", "", 404)
	if err = cleanupShares(db); err != nil {
		t.Fatal(err)
	}
	if db.QueryRow("SELECT count(*) FROM cloud_shares").Scan(&count) != nil || count != 1 {
		t.Fatal("cleanup should remove only the expired snapshot")
	}
	do("GET", "share/"+card.ID, "", "", 200)
	do("POST", "sync", a, string(in), 410)
	do("POST", "sync", a, `{}`, 410)
	// A delayed delete for the old account cannot remove a reopened account or its shares.
	next := open(a)
	do("POST", "share", a, share, 410)
	share = strings.Replace(share, ea, next, 1)
	path = create()
	current := strings.Replace(string(in), ea, next, 1)
	do("POST", "sync", a, current, 200)
	do("DELETE", "account", a, ea, 410)
	do("GET", path, "", "", 200)
	if !strings.Contains(do("POST", "sync", a, `{"epoch":"`+next+`"}`, 200), "first") {
		t.Fatal("new account lost")
	}
	do("DELETE", "account", a, next, 204)
	do("GET", path, "", "", 200)
	in = []byte(strings.Replace(string(in), ea, eb, 1))
	// Leave an actual document and live share to verify after pg_restore.
	state = struct {
		Epoch   string
		Records []record
	}{}
	if json.Unmarshal([]byte(do("POST", "sync", b, string(in), 200)), &state) != nil {
		t.Fatal("seed restore")
	}
	share = `{"epoch":"` + state.Epoch + `","code":"ok","list":{"title":"restored copy","items":[]}}`
	do("POST", "share", b, share, 200)
	var lots []record
	for i := 0; i < 5; i++ {
		row := edit(0, strings.Repeat("x", 170<<10))
		row.ID = fmt.Sprintf("list%d", i)
		row.Data = []byte(strings.Replace(string(row.Data), "list", row.ID, 1))
		lots = append(lots, row)
	}
	batch, _ := json.Marshal(map[string]any{"epoch": eb, "changes": lots})
	do("POST", "sync", b, string(batch), 413)
	if do("POST", "sync", b, `{"epoch":"`+eb+`"}`, 200) == "" {
		t.Fatal("rollback")
	}

}
