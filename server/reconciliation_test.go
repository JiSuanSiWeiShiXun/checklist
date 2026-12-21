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
	equal(t, committed["location_id"], c.get("items/" + i)["location_id"])
}
