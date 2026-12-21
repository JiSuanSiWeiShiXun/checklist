package main

import "testing"

func TestMCPDuplicateReview(t *testing.T) {
	c, other := newClient(t), newClient(t)
	proposal := obj{"items": []obj{{"name": "充电器", "model": "65W"}}}
	created := object(array(c.call("create_items", proposal)["items"])[0])
	equal(t, other.call("create_items", proposal)["count"], 1)
	batch := obj{"items": []obj{{"name": "手机"}, {"name": " 充电器 "}}}
	review := c.call("create_items", batch)
	equal(t, review["count"], 0)
	matches := array(object(array(review["possible_duplicates"])[0])["existing"])
	equal(t, len(matches), 1)
	equal(t, object(matches[0])["id"], created["id"])
	equal(t, object(matches[0])["model"], "65W")
	equal(t, len(array(c.get("items")["items"])), 1)
	c.call("update_item", obj{"item": created["id"], "expected_version": created["version"], "patch": obj{"quantity": 2}})
	batch["duplicate_review"] = review["duplicate_review"]
	refreshed := c.call("create_items", batch)
	equal(t, refreshed["count"], 0)
	batch["duplicate_review"] = refreshed["duplicate_review"]
	batch["items"].([]obj)[1]["model"] = "手机用"
	equal(t, c.call("create_items", batch)["count"], 2)
	equal(t, c.call("create_items", batch)["count"], 0)
	equal(t, len(array(c.get("items")["items"])), 3)
}

func TestSceneDistinction(t *testing.T) {
	c := newClient(t)
	it := c.post("items", obj{"name": "充电器", "model": "65W", "tags": []string{"白色"}, "size_hint": "s", "unit": "盒"})
	sc := c.post("scenes", obj{"type": "move", "title": "家"})
	s := str(sc, "id")
	row := c.post("scenes/"+s+"/items", obj{"item_id": it["id"]})
	id := str(row, "id")
	guard := obj{"scene": s, "phase": "sorting", "scope": "row", "target": id, "version": sc["version"], "rows": []obj{{"id": id, "version": row["version"], "status": "undecided", "disposed": false, "code": "", "box_id": ""}}}
	op := obj{"client_op_id": "label", "entity": "scene_items", "id": id, "base_version": row["version"], "patch": obj{"distinction": " 手机用 "}, "guard": guard}
	body := obj{"operations": []obj{op}}
	res := c.post("sync/push", body)
	equal(t, c.post("sync/push", body), res)
	saved := object(object(array(res["results"])[0])["row"])
	snap := object(saved["snapshot"])
	equal(t, snap["distinction"], "手机用")
	equal(t, snap["model"], "65W")
	equal(t, snap["size_hint"], "s")
	equal(t, snap["unit"], "盒")
	equal(t, array(snap["tags"])[0], "白色")
	equal(t, saved["decision"], "undecided")
	op["client_op_id"] = "stale"
	c.request("POST", "sync/push", body, 409, "")
	path := "scene-items/" + id
	c.request("PATCH", path, obj{"distinction": " ", "decision": "keep"}, 400, "")
	c.request("PATCH", path, obj{"snapshot": obj{}}, 400, "")
	c.request("PATCH", path, obj{"decision": "keep"}, 200, "")
	c.confirmed("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing"})
	packed := c.request("PATCH", path, obj{"distinction": "备用"}, 200, "")
	equal(t, object(packed["snapshot"])["distinction"], "备用")
	equal(t, packed["pack_status"], "pending")
}

// The app submits merged row actions as one guarded batch, not separate writes.
func TestMergedRowAtomicity(t *testing.T) {
	c := newClient(t)
	scene := c.post("scenes", obj{"type": "move", "title": "搬家"})
	path := "scenes/" + str(scene, "id") + "/items"
	ops := []obj{}
	for range 2 {
		item := c.post("items", obj{"name": "杯子"})
		row := c.post(path, obj{"item_id": item["id"]})
		if _, known := object(row["snapshot"])["unit"]; !known {
			t.Fatal("missing explicit empty unit")
		}
		id := row["id"]
		guard := obj{"scene": scene["id"], "phase": "sorting", "scope": "row", "target": id, "version": scene["version"], "rows": []obj{{"id": id, "version": row["version"], "status": "undecided", "disposed": false, "code": "", "box_id": ""}}}
		ops = append(ops, obj{"client_op_id": id, "entity": "scene_items", "id": id, "guard": guard, "base_version": 1, "patch": obj{"decision": "keep"}})
	}
	body := obj{"operations": ops}
	stale := ops[1]["guard"].(obj)
	stale["phase"] = "packing"
	c.request("POST", "sync/push", body, 409, "")
	for _, row := range array(c.get(path)["items"]) {
		equal(t, object(row)["decision"], "undecided")
	}
	stale["phase"] = "sorting"
	res := c.post("sync/push", body)
	equal(t, c.post("sync/push", body), res)
	for _, row := range array(c.get(path)["items"]) {
		equal(t, object(row)["decision"], "keep")
	}
}
