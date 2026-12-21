package main

import (
	"bytes"
	"context"

	"encoding/json"
	"github.com/google/uuid"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

type client struct {
	t *testing.T
	server
	h               http.Handler
	token, mcpToken string
	issuer          server
	owner           uuid.UUID
}

func newClient(t *testing.T) *client {
	t.Helper()
	if os.Getenv("QINGDAN_INTEGRATION_TEST") != "1" {
		t.Skip("use ./local.ps1 -Test for isolated PostgreSQL")
	}
	s, issuer := connect("app"), connect("issuer")
	t.Cleanup(func() { s.pool.Close(); issuer.pool.Close() })
	id := uuid.New()
	return &client{t, s, s.handler(), issuer.issue(id, time.Hour, "rest", "confirm"), issuer.issue(id, time.Hour, "mcp", "confirm"), issuer, id}
}

func (c *client) request(method, path string, body any, want int, key string) obj {
	c.t.Helper()
	var data []byte
	if text, ok := body.(string); ok {
		data = []byte(text)
	} else if body != nil {
		data = encode(body)
	}
	if path != "/qingdan/mcp" {
		path = "/qingdan/api/v1/" + path
	}
	r := httptest.NewRequest(method, "http://localhost"+path, bytes.NewReader(data))
	token := c.token
	if path == "/qingdan/mcp" {
		token = c.mcpToken
	}
	r.Header.Set("Authorization", "Bearer "+token)
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Accept", "application/json, text/event-stream")
	r.Header.Set("Idempotency-Key", key)
	w := httptest.NewRecorder()
	c.h.ServeHTTP(w, r)
	if w.Code != want {
		c.t.Fatalf("%s %s: wanted %d got %d: %s", method, path, want, w.Code, w.Body.String())
	}
	if strings.Contains(w.Header().Get("Content-Type"), "text/csv") {
		return obj{"csv": w.Body.String()}
	}
	return decode(w.Body.Bytes())
}

func (c *client) get(path string) obj { c.t.Helper(); return c.request("GET", path, nil, 200, "") }
func (c *client) post(path string, m obj) obj {
	c.t.Helper()
	return c.request("POST", path, m, 200, "")
}

func (c *client) rpc(method string, m obj) obj {
	c.t.Helper()
	v := c.post("/qingdan/mcp", obj{"jsonrpc": "2.0", "id": 1, "method": method, "params": m})
	if v["error"] != nil {
		c.t.Fatalf("rpc: %v", v)
	}
	return object(v["result"])
}

func (c *client) call(tool string, m obj, failed ...bool) obj {
	c.t.Helper()
	r := c.rpc("tools/call", obj{"name": tool, "arguments": m})
	if flag(r, "isError") != (len(failed) > 0) {
		c.t.Fatalf("%s: %v", tool, r)
	}
	return object(r["structuredContent"])
}

func equal(t *testing.T, v, w any) {
	t.Helper()
	if string(encode(v)) != string(encode(w)) {
		t.Fatalf("got %v, want %v", v, w)
	}
}

func TestTenantAndAuth(t *testing.T) {
	a, b := newClient(t), newClient(t)
	item := a.post("items", obj{"name": "电脑"})
	a.post("items", obj{"name": "电脑2"})
	loc := a.post("locations", obj{"name": "家"})
	sc := a.post("scenes", obj{"title": "搬家", "type": "move"})
	id := str(sc, "id")
	box := a.post("scenes/"+id+"/boxes", obj{"code": "A"})
	entry := a.post("scenes/"+id+"/items", obj{"item_id": item["id"]})
	for table, row := range map[string]obj{"items": item, "locations": loc, "scenes": sc, "scene-items": entry, "boxes": box} {
		path := table + "/" + str(row, "id")
		for _, method := range []string{"GET", "PATCH", "DELETE"} {
			b.request(method, path, obj{}, 404, "")
		}
		equal(t, a.get(path)["version"], 1)
	}
	b.request("POST", "items", obj{"name": "偷", "location_id": loc["id"]}, 404, "")
	b.request("POST", "items", obj{"items": []obj{{"owner_id": a.owner, "name": "偷"}}}, 400, "")
	b.request("GET", "items?cursor="+str(a.get("items?limit=1"), "cursor"), nil, 404, "")
	b.request("GET", "sync/changes?since="+str(a.get("sync/changes"), "cursor"), nil, 404, "")
	equal(t, len(array(b.call("search_items", obj{"query": "电脑"})["items"])), 0)
	equal(t, b.call("get_item", obj{"item": "电脑"}, true)["code"], "not_found")
	equal(t, len(array(a.get("items")["items"])), 2)
	tx := b.begin(context.Background(), b.owner)
	defer tx.Rollback()
	var n int
	must(tx.QueryRow(`SELECT count(*) FROM items`).Scan(&n))
	equal(t, n, 0)
	_, err := tx.Exec(`INSERT INTO items(owner_id,id,name) VALUES($1,$2,'forbidden')`, a.owner, uuid.New())
	if err == nil {
		t.Fatal("RLS allowed forged owner")
	}
	old := a.token
	a.token = a.issuer.issue(a.owner, -time.Minute, "rest", "confirm")
	a.request("GET", "me", nil, 401, "")
	a.token = old + "x"
	a.request("GET", "me", nil, 401, "")
	a.token = old
	a.issuer.revoke(a.owner, uuid.MustParse(strings.Split(old, ".")[2]))
	a.request("GET", "me", nil, 401, "")
	a.mcpToken = old
	a.request("POST", "/qingdan/mcp", obj{}, 401, "")
}

func TestMoveMCP(t *testing.T) {
	c := newClient(t)
	equal(t, len(array(c.rpc("tools/list", obj{})["tools"])), 21)
	equal(t, c.call("whoami", obj{})["sub"], c.owner)
	proposal := obj{"items": []obj{{"name": "电视", "location": "旧家/客厅", "price": 99.5}, {"name": "书"}, {"name": "书"}}}
	review := c.call("create_items", proposal)
	equal(t, object(array(review["possible_duplicates"])[0])["input_numbers"], []int{2, 3})
	equal(t, len(array(c.get("items")["items"])), 0)
	proposal["duplicate_review"] = review["duplicate_review"]
	c.call("create_items", proposal)
	equal(t, c.call("get_item", obj{"item": "书"}, true)["code"], "ambiguous")
	sc := c.call("create_scene", obj{"type": "move", "title": "搬家", "to_location": "新家"})
	id := str(sc, "id")
	equal(t, c.call("copy_items_to_scene", obj{"scene": id, "filter": obj{"locations": []string{"旧家"}}})["added"], 1)
	equal(t, c.call("copy_items_to_scene", obj{"scene": id, "filter": obj{"locations": []string{"旧家"}}})["added"], 0)
	c.call("update_item", obj{"item": "电视", "patch": obj{"name": "电视机"}})
	entry := object(array(c.get("scenes/" + id + "/items")["items"])[0])
	equal(t, object(entry["snapshot"])["name"], "电视")
	advance := func(phase string) {
		c.approved("advance_scene_phase", obj{"scene": id, "to_phase": phase})
	}
	c.call("advance_scene_phase", obj{"scene": id, "to_phase": "packing"}, true)
	c.call("advance_scene_phase", obj{"scene": id, "to_phase": "packing", "confirm": true}, true)
	c.call("advance_scene_phase", obj{"scene": id, "to_phase": "packing", "force": true, "dry_run": true})
	equal(t, c.get("scenes/" + id)["phase"], "sorting")
	c.call("set_decisions", obj{"scene": id, "updates": []obj{{"entry": "电视", "decision": "keep"}}})
	advance("packing")
	c.call("set_pack_status", obj{"scene": id, "updates": []obj{{"entry": "电视", "status": "packed", "box": "A01"}}})
	c.call("manage_boxes", obj{"scene": id, "action": "update", "box": "A01", "fields": obj{"target_room": "卧室"}})
	advance("unpacking")
	c.call("set_unpack_status", obj{"scene": id, "box": "A01", "all_ok": true})
	advance("done")
	c.rpc("resources/read", obj{"uri": "qingdan://scenes/" + id + "/report"})
	c.rpc("prompts/get", obj{"name": "moving_assistant"})
	before := c.call("get_item", obj{"item": "电视机"})
	c.call("finalize_scene", obj{"scene": id}, true)
	c.call("finalize_scene", obj{"scene": id, "dry_run": true})
	equal(t, c.call("get_item", obj{"item": "电视机"}), before)
	c.approved("finalize_scene", obj{"scene": id})
	equal(t, len(array(c.call("search_items", obj{"location": "新家/卧室"})["items"])), 1)
	c.approved("undo_last", obj{})
	equal(t, c.call("get_item", obj{"item": "电视机"})["location_id"], before["location_id"])
	c.call("delete_item", obj{"item": "电视机"}, true)
	c.call("delete_item", obj{"item": "电视机", "dry_run": true}, true)
	c.approved("finalize_scene", obj{"scene": id})
	c.approved("delete_item", obj{"item": "电视机"})
	c.call("get_item", obj{"item": "电视机"}, true)
	c.approved("undo_last", obj{})
	c.call("get_item", obj{"item": "电视机"})
}

func TestImportSync(t *testing.T) {
	c := newClient(t)
	data := obj{"checklists": []obj{{"title": "买菜", "items": []obj{{"title": "菜", "children": []obj{{"title": "葱", "checked": true}}}}}}}
	v := c.post("import/local", data)
	equal(t, c.post("import/local", data), v)
	id := str(object(array(v["scenes"])[0]), "id")
	entries := array(c.get("scenes/" + id + "/items")["items"])
	child := object(entries[1])
	equal(t, child["checked"], true)
	equal(t, child["parent_id"], object(entries[0])["id"])
	csv := c.get("scenes/" + id + "/export.csv")["csv"]
	c.request("POST", "import/csv", csv, 200, "")
	c.request("POST", "import/csv", strings.Join(inventoryHeader, ",")+"\n电视,电器,,,2,99,,新家/客厅,大|重,易碎", 200, "")
	it := c.request("POST", "items", obj{"name": "手机"}, 200, "abc")
	equal(t, c.request("POST", "items", obj{"name": "手机"}, 200, "abc"), it)
	c.request("POST", "items", obj{"name": "平板"}, 409, "abc")
	path := "items/" + str(it, "id")
	c.request("PATCH", path, obj{"expected_version": 1, "notes": "A"}, 200, "")
	c.request("PATCH", path, obj{"expected_version": 1, "notes": "B"}, 409, "")
	op := obj{"entity": "items", "id": it["id"], "base_version": 1, "patch": obj{"notes": "old", "brand": "new"}, "updated_at": "2020-01-01T00:00:00Z", "client_op_id": "op"}
	m := obj{"operations": []obj{op}}
	c.request("POST", "sync/push", m, 409, "")
	equal(t, c.get(path)["version"], 2)
	op["patch"] = obj{"brand": "new"}
	r := c.post("sync/push", m)
	equal(t, c.post("sync/push", m), r)
	updated := c.get(path)
	equal(t, updated["notes"], "A")
	equal(t, updated["brand"], "new")
	equal(t, updated["version"], 3)
	equal(t, len(array(c.get("sync/changes?limit=2")["changes"])), 2)
	equal(t, c.get("sync/changes?since=" + str(c.get("sync/changes"), "cursor"))["has_more"], false)
}

func TestSchema(t *testing.T) {
	for _, spec := range tools {
		if _, e := json.Marshal(schema(spec.name, spec.fields(), spec.required)); e != nil {
			t.Fatal(e)
		}
	}
}

func TestThreeStageREST(t *testing.T) {
	c := newClient(t)
	c.request("POST", "items", obj{"items": []obj{{"name": "rollback"}, {"name": "bad", "quantity": 0}}}, 400, "")
	equal(t, len(array(c.get("items")["items"])), 0)
	c.post("items", obj{"items": []obj{{"name": "杯子"}, {"name": "碗"}, {"name": "桌子"}, {"name": "床"}}})
	sc := c.post("scenes", obj{"title": "搬", "type": "move"})
	path := "scenes/" + str(sc, "id") + "/"
	entries := array(c.post(path+"copy-from-items", obj{})["items"])
	e := object(entries[0])
	entry := "scene-items/" + str(e, "id")
	c.request("PATCH", entry, obj{"pack_status": "packed"}, 400, "")
	c.request("POST", path+"advance", obj{"to_phase": "done", "dry_run": true}, 409, "")
	c.post(path+"items:batch", obj{"updates": []obj{{"entry": "桌子", "decision": "sell", "disposed": true}, {"entry": "床", "decision": "donate"}}})
	c.confirmed("POST", path+"advance", obj{"to_phase": "packing", "force": true})
	equal(t, len(array(c.get(path + "items")["items"])), 2)
	c.post(path+"items:batch", obj{"updates": []obj{{"entry": "杯子", "pack_status": "packed", "box": "A1"}, {"entry": "碗", "pack_status": "packed", "box": "A1"}}})
	c.confirmed("POST", path+"advance", obj{"to_phase": "unpacking"})
	c.post(path+"items:batch", obj{"updates": []obj{{"entry": "杯子", "unpack_status": "missing"}, {"entry": "碗", "unpack_status": "damaged"}}})
	r := c.confirmed("POST", path+"advance", obj{"to_phase": "done"})
	for _, k := range []string{"missing", "damaged", "undisposed"} {
		equal(t, len(array(object(r["report"])[k])), 1)
	}
	c.confirmed("POST", path+"finalize", obj{})
	equal(t, c.call("get_item", obj{"item": "杯子"})["status"], "lost")
	equal(t, c.call("get_item", obj{"item": "桌子"})["status"], "sold")
}
