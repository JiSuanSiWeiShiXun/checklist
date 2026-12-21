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
	c.post("sync/push", obj{"operations": []obj{op}})
	equal(t, len(array(c.call("get_scene_report", obj{"scene": s})["undisposed"])), 0)
	c.request("PATCH", entry, obj{"decision": "discard"}, 400, "")
	equal(t, c.get("items/" + i)["status"], "in_use")
	c.confirmed("POST", path+"finalize", obj{})
	equal(t, c.get("items/" + i)["status"], "donated")
	c.request("PATCH", entry, obj{"disposed": false}, 200, "")
	equal(t, c.get("items/" + i)["status"], "donated")
}
