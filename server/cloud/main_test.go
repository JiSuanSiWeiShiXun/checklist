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
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-jose/go-jose/v4"
	"github.com/google/uuid"
)

func edit(base, title string) record {
	data := `null`
	if title != "" {
		data = fmt.Sprintf(`{"id":"list","title":%q}`, title)
	}
	return record{"list", base, uuid.NewString(), json.RawMessage(data), nil}
}
func TestDevices(t *testing.T) {
	initial := edit("", "old")
	a, b, del := edit(initial.Version, "first"), edit(initial.Version, "second"), edit(initial.Version, "")
	for _, tt := range []struct {
		name    string
		changes []record
		n       int
		want    string
	}{
		{"replay", []record{a, a}, 1, "first"},
		{"lost reply followed by edit", []record{a, edit(a.Version, "newer"), a}, 1, "newer"},
		{"concurrent", []record{a, b, b}, 2, "second（另一台手机改的）"},
		{"delete last", []record{a, del}, 1, "first"},
		{"edit last", []record{del, b}, 1, "second"},
		{"remove", []record{del, del}, 1, "null"},
	} {
		t.Run(tt.name, func(t *testing.T) {
			rows, status := merge([]record{initial}, tt.changes)
			if status != 200 || len(rows) != tt.n || !strings.Contains(string(rows[tt.n-1].Data), tt.want) {
				t.Fatal(status, rows)
			}
		})
	}
	rows, _ := merge([]record{initial}, []record{a, b, edit(a.Version, ""), b})
	if len(rows) != 2 || !rows[0].deleted() {
		t.Fatal("retry resurrected original")
	}
	if _, status := merge(nil, []record{edit("", strings.Repeat("a", maxList))}); status != 413 {
		t.Fatal(status)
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
	in, _ := json.Marshal(map[string]any{"user_id": "test-b", "changes": []record{edit("", "first")}})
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
	if strings.Contains(do("POST", "sync", b, `{"user_id":"test-a"}`, 200), "first") {
		t.Fatal("cross-user read")
	}
	share := `{"epoch":"` + state.Epoch + `","code":"ok","list":{"title":"trip","description":"private","items":[{"title":"bag","children":[{"title":"book","checked":true,"note":"private"}]}]}}`
	do("POST", "share", a, strings.Replace(share, "ok", "blocked", 1), 422)
	var card struct{ ID string }
	create := func() string {
		if json.Unmarshal([]byte(do("POST", "share", a, share, 200)), &card) != nil || len(card.ID) != 26 {
			t.Fatal("share id")
		}
		return "share/" + card.ID
	}
	path := create()
	body := do("GET", path, "", "", 200)
	if strings.Contains(body, "private") || strings.Contains(body, "checked") || !strings.Contains(body, "book") {
		t.Fatal(body)
	}
	do("GET", "share/"+rand.Text(), "", "", 404)
	if _, err = db.Exec("UPDATE cloud_shares SET expires_at=now()"); err != nil {
		t.Fatal(err)
	}
	do("GET", path, "", "", 404)
	path = create()
	do("DELETE", "account", a, "", 204)
	do("GET", path, "", "", 404)
	do("POST", "sync", a, out, 410)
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
		row := edit("", strings.Repeat("x", 170<<10))
		row.ID = fmt.Sprintf("list%d", i)
		row.Data = []byte(strings.Replace(string(row.Data), "list", row.ID, 1))
		lots = append(lots, row)
	}
	batch, _ := json.Marshal(map[string]any{"changes": lots})
	do("POST", "sync", b, string(batch), 413)
	if do("POST", "sync", b, `{}`, 200) == "" {
		t.Fatal("rollback")
	}

}
