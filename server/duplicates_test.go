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
