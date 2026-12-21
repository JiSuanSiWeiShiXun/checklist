package main

import (
	"maps"
	"testing"
	"time"
)

func (c *client) approved(tool string, m obj) obj {
	c.t.Helper()
	m = maps.Clone(m)
	m["dry_run"] = true
	p := c.call(tool, m)
	delete(m, "dry_run")
	m["confirm"] = true
	if p["preview_token"] == nil {
		c.t.Fatal("missing preview")
	}
	m["preview_token"] = p["preview_token"]
	return c.call(tool, m)
}

func (c *client) confirmed(method, path string, m obj) obj {
	c.t.Helper()
	m = maps.Clone(m)
	m["dry_run"] = true
	p := c.request(method, path, m, 200, "")
	delete(m, "dry_run")
	m["confirm"] = true
	if p["preview_token"] == nil {
		c.t.Fatal("missing preview")
	}
	m["preview_token"] = p["preview_token"]
	return c.request(method, path, m, 200, "")
}

func move(c *client) (string, string, string) {
	item := c.post("items", obj{"name": "book"})
	s := str(c.post("scenes", obj{"title": "move", "type": "move"}), "id")
	e := c.post("scenes/"+s+"/items", obj{"item_id": item["id"]})
	c.request("PATCH", "scene-items/"+str(e, "id"), obj{"decision": "keep"}, 200, "")
	return s, str(e, "id"), str(item, "id")
}

func TestLegacyKeys(t *testing.T) {
	c := newClient(t)
	l := obj{"id": "old", "title": "one"}
	m := obj{"checklists": []obj{l}}
	first := c.post("import/local", m)
	l["type"] = "general"
	m["checklists"] = []obj{l, {"title": "two", "id": "next"}}
	second := c.post("import/local", m)
	equal(t, array(first["scenes"])[0], array(second["scenes"])[0])
	equal(t, len(array(c.get("scenes")["items"])), 2)
	l["title"] = "edited"
	c.request("POST", "import/local", m, 409, "")
	c.confirmed("POST", "import/local", m)
	equal(t, len(array(c.get("scenes")["items"])), 3)
}

func TestAliases(t *testing.T) {
	c := newClient(t)
	i := c.post("items", obj{"name": "book", "location": "old", "price": 2})
	path := "items/" + str(i, "id")
	latest := c.request("PATCH", path, obj{"price": 100, "location": "new"}, 200, "")
	op := obj{"client_op_id": "edit", "base_version": 1, "entity": "items", "id": i["id"], "updated_at": "2020-01-01T00:00:00Z", "patch": obj{"location": "old", "price": 7}}
	r := c.request("POST", "sync/push", obj{"operations": []obj{op}}, 409, "")
	equal(t, len(array(r["conflicts"])), 2)
	equal(t, c.get(path), latest)
}

func TestDependentUndo(t *testing.T) {
	c := newClient(t)
	s, e, _ := move(c)
	c.approved("advance_scene_phase", obj{"scene": s, "to_phase": "packing"})
	c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "box": "A"}, 200, "")
	equal(t, c.call("undo_last", obj{"dry_run": true}, true)["code"], "dependent_changes")
	equal(t, c.get("scenes/" + s)["phase"], "packing")
}

func TestPreviewGuards(t *testing.T) {
	t.Run("rest delete", func(t *testing.T) {
		c := newClient(t)
		i := c.post("items", obj{"name": "book"})
		c.request("DELETE", "items/"+str(i, "id"), obj{"confirm": false}, 400, "")
	})
	t.Run("rest advance", func(t *testing.T) {
		c := newClient(t)
		s, _, _ := move(c)
		c.request("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing", "force": true, "confirm": false}, 400, "")
	})
	t.Run("tool", func(t *testing.T) {
		c := newClient(t)
		s, _, _ := move(c)
		c.call("advance_scene_phase", obj{"scene": s, "to_phase": "packing", "confirm": true}, true)
	})
	t.Run("undo", func(t *testing.T) {
		c := newClient(t)
		create := func(name string) { c.call("create_items", obj{"items": []obj{{"name": name}}}) }
		create("A")
		p := c.call("undo_last", obj{"dry_run": true})
		create("B")
		m := obj{"confirm": true}
		if p["preview_token"] != nil {
			m["preview_token"] = p["preview_token"]
		}
		equal(t, c.call("undo_last", m, true)["code"], "preview_stale")
	})
	t.Run("version", func(t *testing.T) {
		c := newClient(t)
		s, e, i := move(c)
		path := "scenes/" + s + "/"
		advance := func(to string) { c.confirmed("POST", path+"advance", obj{"to_phase": to}) }
		advance("packing")
		c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "box": "A"}, 200, "")
		advance("unpacking")
		c.request("PATCH", "scene-items/"+e, obj{"unpack_status": "missing"}, 200, "")
		advance("done")
		p := c.post(path+"finalize", obj{"dry_run": true})
		c.request("PATCH", "items/"+i, obj{"status": "lent"}, 200, "")
		m := obj{"confirm": true}
		if p["preview_token"] != nil {
			m["preview_token"] = p["preview_token"]
		}
		c.request("POST", path+"finalize", m, 409, "")
		equal(t, c.get("items/" + i)["status"], "lent")
	})
}

func TestActiveReferences(t *testing.T) {
	c := newClient(t)
	_, _, i := move(c)
	c.call("delete_item", obj{"item": i, "dry_run": true}, true)
}

func TestAmounts(t *testing.T) {
	c := newClient(t)
	for _, n := range []int{10000, 17000} {
		equal(t, c.post("items", obj{"name": "book", "price": n})["purchase_price_cents"], n*100)
	}
	for _, v := range []float64{-1, 0.5, 1e16} {
		c.request("POST", "items", obj{"name": "book", "purchase_price_cents": v}, 400, "")
	}
}

func TestPackingBox(t *testing.T) {
	c := newClient(t)
	s, e, _ := move(c)
	c.confirmed("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing"})
	c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed"}, 400, "")
	c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "box": "A"}, 200, "")
	c.request("PATCH", "scene-items/"+e, obj{"box_id": nil}, 400, "")
}

func TestUnpackEligibility(t *testing.T) {
	_, pending := phaseStatus(obj{"phase": "unpacking"}, obj{"decision": "discard", "pack_status": "packed", "unpack_status": "pending"})
	equal(t, pending, false)
}

func TestPreviewScope(t *testing.T) {
	c := newClient(t)
	s, _, _ := move(c)
	path := "scenes/" + s + "/advance"
	p := c.post(path, obj{"to_phase": "packing", "dry_run": true})
	m := obj{"to_phase": "packing", "confirm": true, "preview_token": p["preview_token"]}
	old := c.token
	c.token = c.issuer.issue(c.owner, time.Hour, "rest", "confirm")
	c.request("POST", path, m, 409, "")
	c.token = old
	m["force"] = true
	c.request("POST", path, m, 409, "")
	delete(m, "force")
	c.post(path, m)
	c.request("POST", path, m, 409, "")
}

func TestEntryUndoOrder(t *testing.T) {
	for _, decision := range []string{"keep", "sell"} {
		t.Run(decision, func(t *testing.T) {
			c := newClient(t)
			item := c.post("items", obj{"name": "book"})
			s := str(c.post("scenes", obj{"title": "move", "type": "move"}), "id")
			path := "scenes/" + s + "/"
			e := str(c.post(path+"items", obj{"item_id": item["id"]}), "id")
			c.call("set_decisions", obj{"scene": s, "updates": []obj{{"entry": e, "decision": decision, "disposed": decision == "sell"}}})
			c.confirmed("POST", path+"advance", obj{"to_phase": "packing"})
			if decision == "sell" {
				for _, phase := range []string{"unpacking", "done"} {
					c.confirmed("POST", path+"advance", obj{"to_phase": phase})
				}
				c.confirmed("POST", path+"finalize", obj{})
				equal(t, c.get("items/" + str(item, "id"))["status"], "sold")
			}
			equal(t, c.call("undo_last", obj{"dry_run": true}, true)["code"], "dependent_changes")
			equal(t, c.get("scene-items/" + e)["decision"], decision)
		})
	}
}

func TestSequentialUndo(t *testing.T) {
	for _, mode := range []string{"one-by-one", "together"} {
		t.Run(mode, func(t *testing.T) {
			c := newClient(t)
			s, e, _ := move(c)
			c.approved("advance_scene_phase", obj{"scene": s, "to_phase": "packing"})
			c.call("set_pack_status", obj{"scene": s, "updates": []obj{{"entry": e, "status": "packed", "box": "A"}}})
			if mode == "together" {
				c.approved("undo_last", obj{"steps": 2})
			} else {
				c.approved("undo_last", obj{})
				c.approved("undo_last", obj{})
			}
			equal(t, c.get("scenes/" + s)["phase"], "sorting")
			equal(t, c.get("scene-items/" + e)["pack_status"], "pending")
		})
	}
}

func TestLegacyCopyChoice(t *testing.T) {
	c := newClient(t)
	m := obj{"checklists": []obj{{"id": "old", "title": "one"}}}
	first := object(array(c.request("POST", "import/local", m, 200, "first")["scenes"])[0])
	c.confirmed("DELETE", "scenes/"+str(first, "id"), obj{})
	equal(t, c.request("POST", "import/local", m, 409, "")["code"], "migration_deleted")
	equal(t, c.request("POST", "import/local", m, 409, "first")["code"], "migration_deleted")
	preview := c.post("import/local", obj{"checklists": m["checklists"], "dry_run": true})
	equal(t, array(preview["deleted"])[0], "one")
	equal(t, len(array(c.get("scenes")["items"])), 0)
	c.confirmed("POST", "import/local", m)
	c.post("import/local", m)
	equal(t, len(array(c.get("scenes")["items"])), 1)
}
