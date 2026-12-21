package main

import (
	"context"
	"database/sql"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestScopesAndPrivileges(t *testing.T) {
	c := newClient(t)
	rest, mcp := c.token, c.mcpToken
	c.token = mcp
	c.mcpToken = rest
	c.request("GET", "me", nil, 403, "")
	c.request("POST", "/qingdan/mcp", obj{}, 403, "")
	issue := func(channel, grant string) string { return c.issuer.issue(c.owner, time.Hour, channel, grant) }
	c.token = issue("rest", "read")
	c.get("me")
	c.request("POST", "items", obj{"name": "b"}, 403, "")
	c.token = issue("rest", "write")
	id := str(c.post("items", obj{"name": "a"}), "id")
	c.request("DELETE", "items/"+id, obj{"dry_run": true}, 403, "")
	c.mcpToken = issue("mcp", "read")
	c.call("whoami", obj{})
	equal(t, c.call("create_items", obj{"items": []obj{{"name": "c"}}}, true)["code"], "scope_denied")
	c.mcpToken = issue("mcp", "write")
	c.call("create_items", obj{"items": []obj{{"name": "b"}}})
	equal(t, c.call("delete_item", obj{"item": id, "dry_run": true}, true)["code"], "scope_denied")
	for _, check := range []struct {
		pool *sql.DB
		stmt string
	}{{c.pool, "UPDATE access_tokens SET revoked_at=now()"}, {c.pool, "INSERT INTO users DEFAULT VALUES"}, {c.pool, "INSERT INTO access_tokens DEFAULT VALUES"}, {c.issuer.pool, "SELECT * FROM items"}} {
		if _, err := check.pool.Exec(check.stmt); err == nil || !strings.Contains(err.Error(), "42501") {
			t.Fatalf("expected permission denial, got %v", err)
		}
	}
}
func TestRuntimeLimits(t *testing.T) {
	c := newClient(t)
	equal(t, c.pool.Stats().MaxOpenConnections, 12)
	var statement, lock string
	must(c.pool.QueryRow(`SELECT current_setting('statement_timeout'),current_setting('lock_timeout')`).Scan(&statement, &lock))
	equal(t, statement, "8s")
	equal(t, lock, "2s")
	c.request("POST", "items", obj{"items": make([]obj, maxBatch+1)}, 413, "")
	c.request("POST", "sync/push", obj{"operations": make([]obj, maxBatch+1)}, 413, "")
	check := func(path string, want int) {
		w := httptest.NewRecorder()
		c.h.ServeHTTP(w, httptest.NewRequest("GET", "/qingdan/"+path, nil))
		equal(t, w.Code, want)
	}
	check("healthz", 200)
	check("readyz", 200)
	c.pool.Close()
	check("readyz", 503)
	check("healthz", 200)
}
func TestContendedOwner(t *testing.T) {
	c := newClient(t)
	tx := c.begin(context.Background(), c.owner)
	defer tx.Rollback()
	_, err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, c.owner.String())
	must(err)
	equal(t, c.request("POST", "items", obj{"name": "item"}, 503, "")["code"], "retry_later")
	must(tx.Rollback())
	equal(t, len(array(c.get("items")["items"])), 0)
}

func TestLimiter(t *testing.T) {
	l := newLimiter()
	equal(t, l.allow("a", 1, 1), true)
	equal(t, l.allow("a", 1, 1), false)
	equal(t, l.allow("b", 1, 1), true)
	h := server{}.handler()
	for i := 0; i < 500; i++ {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/qingdan/api/v1/me", nil))
		if w.Code == 429 {
			equal(t, w.Header().Get("Retry-After"), "1")
			return
		}
	}
	t.Fatal("expected global rate limit")
}
func TestSQLPages(t *testing.T) {
	c := newClient(t)
	items := []obj{}
	for _, name := range []string{"Alpha", "Beta", "Gamma"} {
		items = append(items, obj{"name": name, "tags": []string{"set"}, "category": "group", "location": "A/B"})
	}
	c.post("items", obj{"items": items})
	c.post("items", obj{"name": "delta"})
	path := "items?limit=2&q=A&tag=set&category=group&location=A"
	p := c.get(path)
	equal(t, len(array(p["items"])), 2)
	next := c.get(path + "&cursor=" + str(p, "cursor"))
	equal(t, len(array(next["items"])), 1)
	equal(t, next["cursor"], nil)
	p = c.call("search_items", obj{"tags": []string{"set"}, "limit": 1})
	equal(t, len(array(p["items"])), 1)
	id := str(c.post("scenes", obj{"title": "move", "type": "move"}), "id")
	base := "scenes/" + id + "/"
	equal(t, c.post(base+"copy-from-items", obj{"filter": obj{"categories": []string{"group"}}})["added"], 3)
	p = c.get(base + "items?phase_status=undecided&limit=1")
	equal(t, len(array(p["items"])), 1)
	equal(t, len(array(c.get(base + "items?cursor=" + str(p, "cursor"))["items"])), 2)
	p = c.call("get_scene", obj{"scene": id, "view": "pending", "limit": 2})
	equal(t, p["pending"], 3)
	equal(t, len(array(p["items"])), 2)
	for _, code := range []string{"A", "B"} {
		c.post(base+"boxes", obj{"code": code})
	}
	p = c.call("manage_boxes", obj{"scene": id, "action": "list", "limit": 1})
	equal(t, len(array(p["boxes"])), 1)
}
