package main

import "testing"

func TestBoxCodes(t *testing.T) {
	t.Run("manual input", func(t *testing.T) {
		c := newClient(t)
		s, e, _ := move(c)
		path := "scenes/" + s + "/boxes"
		c.confirmed("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing"})
		b := c.post(path, obj{"code": " \uFEFFB02\u3000"})
		equal(t, b["code"], "B02")
		c.request("POST", path, obj{"code": "\uFEFF "}, 400, "")
		c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "existing_box": "\uFEFFB02"}, 409, "")
		c.request("POST", path, obj{"code": "1234567890123456789012345"}, 400, "")
		packed := c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "box": "\uFEFFB02"}, 200, "")
		equal(t, packed["box_id"], b["id"])
		c.call("manage_boxes", obj{"scene": s, "action": "create", "fields": obj{"code": "\uFEFFB02"}}, true)
	})
	for _, channel := range []string{"REST", "MCP", "sync"} {
		t.Run(channel, func(t *testing.T) {
			c := newClient(t)
			s, _, _ := move(c)
			b := c.post("scenes/"+s+"/boxes", obj{"code": "B02"})
			path := "boxes/" + str(b, "id")
			patch := obj{"code": "C03"}
			var result obj
			switch channel {
			case "REST":
				result = c.request("PATCH", path, patch, 409, "")
			case "MCP":
				result = c.call("manage_boxes", obj{"scene": s, "action": "update", "box": "B02", "fields": patch}, true)
			case "sync":
				result = c.request("POST", "sync/push", obj{"operations": []obj{{"entity": "boxes", "id": b["id"], "patch": patch, "base_version": 1, "client_op_id": "box"}}}, 409, "")
			}
			equal(t, result["message"], "箱号不可更改，请新建箱子再把物品移过去")
			edited := c.request("PATCH", path, obj{"code": "B02", "target_room": "Study", "notes": "books"}, 200, "")
			equal(t, edited["target_room"], "Study")
			equal(t, edited["notes"], "books")
		})
	}
	for _, how := range []string{"delete", "undo"} {
		t.Run(how, func(t *testing.T) {
			c := newClient(t)
			s, e, _ := move(c)
			c.confirmed("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing"})
			args := obj{"scene": s, "action": "create", "fields": obj{"code": "B02"}}
			b := c.call("manage_boxes", args)
			if how == "undo" {
				c.approved("undo_last", obj{})
			} else {
				c.confirmed("DELETE", "boxes/"+str(b, "id"), obj{})
			}
			equal(t, c.call("manage_boxes", args, true)["code"], "box_code_reserved")
			c.request("POST", "scenes/"+s+"/boxes", obj{"code": " B02 "}, 409, "")
			c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "box": "B02"}, 409, "")
			for _, code := range []string{"B02", "never-created"} {
				refused := c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "existing_box": code}, 409, "")
				equal(t, refused["code"], "box_unavailable")
			}
			equal(t, c.get("scene-items/" + e)["box_id"], nil)
			other, _, _ := move(c)
			c.post("scenes/"+other+"/boxes", obj{"code": "B02"})
		})
	}
	t.Run("box references", func(t *testing.T) {
		c := newClient(t)
		s, e, _ := move(c)
		c.confirmed("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing"})
		b := c.post("scenes/"+s+"/boxes", obj{"code": "B02"})
		// Keep the original ID reference syntax, but a selected code is always literal.
		m := obj{"pack_status": "packed", "box": b["id"]}
		equal(t, c.request("PATCH", "scene-items/"+e, m, 200, "")["box_id"], b["id"])
		c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "existing_box": b["id"]}, 409, "")
		c.call("set_pack_status", obj{"scene": s, "updates": []obj{{"entry": e, "status": "packed", "existing_box": "B02"}}})
		equal(t, c.get("scene-items/" + e)["box_id"], b["id"])
	})
	t.Run("undo packing", func(t *testing.T) {
		c := newClient(t)
		s, e, _ := move(c)
		c.confirmed("POST", "scenes/"+s+"/advance", obj{"to_phase": "packing"})
		first := c.request("PATCH", "scene-items/"+e, obj{"pack_status": "packed", "box": "A01"}, 200, "")
		c.call("set_pack_status", obj{"scene": s, "updates": []obj{{"entry": e, "status": "packed", "box": "B02"}}})
		c.confirmed("DELETE", "boxes/"+str(first, "box_id"), obj{})
		equal(t, c.call("undo_last", obj{"dry_run": true}, true)["code"], "box_unavailable")
	})
}
