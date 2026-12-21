package main

import "testing"

func TestRecordLateDisposition(t *testing.T) {
	c := newClient(t)
	s, e, i := move(c)
	path := "scenes/" + s + "/"
	entry := "scene-items/" + e
	row := c.request("PATCH", entry, obj{"decision": "donate"}, 200, "")
	for _, phase := range []string{"packing", "unpacking", "done"} {
		c.confirmed("POST", path+"advance", obj{"to_phase": phase})
	}
	sc := c.get("scenes/" + s)
	guard := obj{"scene": s, "scope": "row", "phase": "done", "version": sc["version"], "target": e, "rows": []obj{{"id": e, "version": row["version"], "disposed": false, "status": "done", "box_id": "", "code": ""}}}
	op := obj{"entity": "scene_items", "id": e, "base_version": row["version"], "guard": guard, "client_op_id": "late", "patch": obj{"disposed": true}}
	preview := c.post(path+"finalize", obj{"dry_run": true})
	equal(t, object(array(preview["skipped"])[0])["reason"], "尚未实际处理")
	c.post("sync/push", obj{"operations": []obj{op}})
	equal(t, len(array(c.call("get_scene_report", obj{"scene": s})["undisposed"])), 0)
	c.request("PATCH", entry, obj{"decision": "discard"}, 400, "")
	equal(t, c.get("items/" + i)["status"], "in_use")
	c.confirmed("POST", path+"finalize", obj{})
	equal(t, c.get("items/" + i)["status"], "donated")
	c.request("PATCH", entry, obj{"disposed": false}, 200, "")
	equal(t, c.get("items/" + i)["status"], "donated")
}

func damagedMove(c *client) (string, string, string) {
	s, e, i := move(c)
	path := "scenes/" + s
	c.request("PATCH", path, obj{"to_location": "新家"}, 200, "")
	c.request("PATCH", "items/"+i, obj{"location": "旧家/书房", "condition": "good"}, 200, "")
	c.confirmed("POST", path+"/advance", obj{"to_phase": "packing"})
	c.post(path+"/boxes", obj{"code": "A01", "target_room": "书房"})
	c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "existing_box": "A01"}, 200, "")
	c.confirmed("POST", path+"/advance", obj{"to_phase": "unpacking"})
	c.request("PATCH", "scene-items/"+e, obj{"unpack_status": "damaged"}, 200, "")
	c.confirmed("POST", path+"/advance", obj{"to_phase": "done"})
	return s, e, i
}

func TestDamageReview(t *testing.T) {
	for _, choice := range []string{"", "later", "stay", "repair"} {
		t.Run("choice_"+choice, func(t *testing.T) {
			c := newClient(t)
			s, e, i := damagedMove(c)
			path := "scenes/" + s + "/finalize"
			original := c.get("items/" + i)
			p := c.post(path, obj{"dry_run": true})
			m := c.call("finalize_scene", obj{"scene": s, "dry_run": true})
			for _, k := range []string{"changes", "skipped", "damaged"} {
				equal(t, p[k], m[k])
			}
			equal(t, object(array(p["skipped"])[0])["reason"], "损坏，未选择去向")
			detail := object(array(p["damaged"])[0])
			equal(t, detail["entry_id"], e)
			equal(t, detail["choice"], "")
			equal(t, len(object(detail["options"])), 3)
			options := []obj{{"entry_id": e, "choice": choice}}
			args := obj{"scene": s}
			if choice != "" {
				c.request("POST", path, obj{"damage_choices": options, "preview_token": p["preview_token"], "confirm": true}, 409, "")
				args["damage_choices"] = options
			}
			if choice == "stay" {
				c.request("PATCH", "scene-items/"+e, obj{"damage_choice": choice}, 200, "")
				c.request("POST", path, obj{"preview_token": p["preview_token"], "confirm": true}, 409, "")
				delete(args, "damage_choices")
			}
			args["dry_run"] = true
			preview := c.call("finalize_scene", args)
			delete(args, "dry_run")
			equal(t, c.get("items/"+i), original)
			res := c.approved("finalize_scene", args)
			equal(t, res["skipped"], preview["skipped"])
			equal(t, res["damaged"], preview["damaged"])
			saved := c.get("items/" + i)
			if choice == "repair" {
				equal(t, len(array(res["skipped"])), 0)
				equal(t, saved["condition"], "broken")
				equal(t, saved["status"], "stored")
				equal(t, c.get("locations/" + str(saved, "location_id"))["name"], "书房")
			} else {
				equal(t, len(array(res["skipped"])), 1)
				equal(t, saved, original)
			}
			equal(t, str(object(c.get("scene-items/" + e)["snapshot"]), "damage_choice"), choice)
			c.request("PATCH", "scene-items/"+e, obj{"damage_choice": "repair"}, 400, "")
		})
	}
}

func TestWritebackLocationPaths(t *testing.T) {
	c := newClient(t)
	s, e, i := damagedMove(c)
	path := "scenes/" + s + "/finalize"
	choices := []obj{{"entry_id": e, "choice": "repair"}}
	p := c.post(path, obj{"dry_run": true, "damage_choices": choices})
	preview := object(array(p["changes"])[0])
	equal(t, object(preview["before"])["location_path"], "旧家 / 书房")
	after := object(preview["after"])
	equal(t, after["location_path"], "新家 / 书房")
	if _, ok := after["location_id"]; ok {
		t.Fatal("preview leaked a transient destination ID")
	}
	m := c.call("finalize_scene", obj{"scene": s, "dry_run": true, "damage_choices": choices})
	equal(t, m["changes"], p["changes"])
	result := c.post(path, obj{"confirm": true, "preview_token": p["preview_token"], "damage_choices": choices})
	committed := object(object(array(result["changes"])[0])["after"])
	equal(t, committed["location_path"], after["location_path"])
	saved := c.get("items/" + i)
	equal(t, committed["location_id"], saved["location_id"])
	room := c.get("locations/" + str(saved, "location_id"))
	home := c.get("locations/" + str(room, "parent_id"))
	actual := str(home, "name") + " / " + str(room, "name")
	equal(t, actual, "新家 / 书房")
	equal(t, after["location_path"], actual)
	for _, field := range []string{"status", "condition"} {
		equal(t, after[field], saved[field])
	}
	equal(t, object(c.get("scene-items/" + e)["snapshot"])["writeback"], obj{"written": true, "reason": ""})
}

func TestWritebackQuantityAndUnit(t *testing.T) {
	c := newClient(t)
	s := str(c.post("scenes", obj{"type": "move", "title": "核对数量", "to_location": "新家"}), "id")
	path := "scenes/" + s + "/"
	entries, items := map[string]string{}, map[string]string{}
	states := []string{"ok", "damaged", "missing", "disposed", "matched"}
	for _, state := range states {
		it := c.post("items", obj{"name": state, "quantity": 1, "unit": "件", "location": "旧家"})
		items[state] = str(it, "id")
		entries[state] = str(c.post(path+"items", obj{"item_id": it["id"]}), "id")
		decision := obj{"decision": "keep"}
		if state == "disposed" {
			decision = obj{"decision": "donate", "disposed": true}
		}
		c.request("PATCH", "scene-items/"+entries[state], decision, 200, "")
	}
	c.confirmed("POST", path+"advance", obj{"to_phase": "packing"})
	for _, state := range states {
		if state != "disposed" {
			c.request("PATCH", "scene-items/"+entries[state], obj{"pack_status": "packed", "box": "A01"}, 200, "")
		}
	}
	c.confirmed("POST", path+"advance", obj{"to_phase": "unpacking"})
	before := map[string]obj{}
	for _, state := range states {
		status := state
		if state == "matched" {
			status = "ok"
		}
		if state != "disposed" {
			c.request("PATCH", "scene-items/"+entries[state], obj{"unpack_status": status}, 200, "")
		}
		if state == "matched" {
			continue
		}
		patch := obj{"quantity": 12}
		if state == "missing" {
			patch = obj{"unit": "盒"}
		}
		before[state] = c.request("PATCH", "items/"+items[state], patch, 200, "")
	}
	c.confirmed("POST", path+"advance", obj{"to_phase": "done"})
	choices := []obj{{"entry_id": entries["damaged"], "choice": "repair"}}
	preview := c.post(path+"finalize", obj{"dry_run": true, "damage_choices": choices})
	mcp := c.call("finalize_scene", obj{"scene": s, "dry_run": true, "damage_choices": choices})
	equal(t, preview["skipped"], mcp["skipped"])
	equal(t, object(array(mcp["damaged"])[0])["inventory_quantity"], 12)
	equal(t, len(array(preview["changes"])), 1)
	equal(t, len(array(preview["skipped"])), 4)
	equal(t, object(c.get("scene-items/" + entries["damaged"])["snapshot"])["writeback"], nil)
	res := c.approved("finalize_scene", obj{"scene": s, "damage_choices": choices})
	equal(t, res["skipped"], preview["skipped"])
	for _, raw := range array(res["skipped"]) {
		skip := object(raw)
		state := str(skip, "name")
		equal(t, skip["quantity"], 1)
		equal(t, skip["unit"], "件")
		equal(t, skip["inventory_unit"], before[state]["unit"])
		equal(t, skip["inventory_quantity"], before[state]["quantity"])
		equal(t, skip["reason"], "清单与库存的数量或单位不一致")
		equal(t, c.get("items/"+items[state]), before[state])
		equal(t, object(c.get("scene-items/" + entries[state])["snapshot"])["writeback"], obj{"written": false, "reason": skip["reason"]})
	}
	equal(t, c.get("items/" + items["matched"])["location_id"], c.get("scenes/" + s)["to_location_id"])
}

func TestSkippedRepairReceipt(t *testing.T) {
	c := newClient(t)
	s, e, i := damagedMove(c)
	before := c.get("items/" + i)
	c.request("PATCH", "scenes/"+s, obj{"to_location_id": nil}, 200, "")
	res := c.confirmed("POST", "scenes/"+s+"/finalize", obj{"damage_choices": []obj{{"entry_id": e, "choice": "repair"}}})
	equal(t, len(array(res["changes"])), 0)
	c.request("PATCH", "scenes/"+s, obj{"to_location": "新家"}, 200, "")
	equal(t, object(c.get("scene-items/" + e)["snapshot"])["writeback"], obj{"written": false, "reason": "未设置新家位置"})
	equal(t, c.get("items/"+i), before)
}

func TestLegacyTargetRoom(t *testing.T) {
	c := newClient(t)
	s, _, _ := move(c)
	path := "scenes/" + s + "/"
	c.post(path+"boxes", obj{"code": "A01"})
	c.request("POST", path+"boxes", obj{"code": "A02", "target_room": "书房/桌边"}, 400, "")
	s, e, _ := damagedMove(c)
	id := str(c.get("scene-items/"+e), "box_id")
	tx := c.begin(t.Context(), c.owner)
	defer tx.Rollback()
	_, err := tx.Exec(`UPDATE boxes SET target_room='书房/桌边' WHERE id=$1`, id)
	must(err)
	must(tx.Commit())
	c.request("PATCH", "boxes/"+id, obj{"target_room": "书房/桌边"}, 400, "")
	c.request("PATCH", "boxes/"+id, obj{"target_room": "书房", "label": "x"}, 400, "")
	c.request("PATCH", "boxes/"+id, obj{"target_room": "书房"}, 200, "")
	c.request("PATCH", "boxes/"+id, obj{"target_room": "厨房"}, 400, "")
	c.confirmed("POST", "scenes/"+s+"/finalize", obj{"damage_choices": []obj{{"entry_id": e, "choice": "repair"}}})
}
