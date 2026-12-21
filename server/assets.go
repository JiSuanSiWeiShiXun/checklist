package main

import (
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"
)

const itemFields = "name category brand model serial_no quantity unit purchase_price_cents currency purchase_date purchase_channel warranty_until location_id status condition fragile valuable size_hint tags notes"
const sceneFields = "title description from_location_id to_location_id planned_date pinned archived category_id category_name source_filter"
const boxFields = "code label target_room fragile sealed_at notes"
const locationFields = "name parent_id sort address archived"

var phases = map[string][]string{"move": {"sorting", "packing", "unpacking", "done"}, "travel": {"packing", "returning", "done"}, "general": {"active", "done"}}

func (a *service) me() obj {
	return obj{"sub": a.KeycloakSub, "display_name": a.DisplayName, "email": a.Email}
}

func (a *service) resolve(table, ref, scene string) obj {
	ref = strings.TrimSpace(ref)
	require(ref != "")
	if validID(ref) {
		r := a.get(table, ref)
		if scene != "" && r["scene_id"] != scene {
			fail(404, "not_found")
		}
		return r
	}
	field := map[string]string{"items": "name", "locations": "name", "scenes": "title", "scene_items": "title", "boxes": "code"}[table]
	cond := "AND strpos(lower(" + field + "), lower($2))>0"
	args := []any{ref}
	if scene != "" {
		cond += " AND scene_id=$3"
		args = append(args, scene)
	}
	rows := a.rows(table, cond, args...)
	exact := []obj{}
	for _, r := range rows {
		if r[field] == ref {
			exact = append(exact, r)
		}
	}
	if len(exact) > 0 {
		rows = exact
	}
	if len(rows) == 0 {
		fail(404, "not_found")
	}
	if len(rows) > 1 {
		c := []obj{}
		for _, r := range rows {
			c = append(c, obj{"id": r["id"], field: r[field]})
		}
		panic(problem{409, obj{"code": "ambiguous", "message": "请选择具体 ID", "candidates": c}})
	}
	return rows[0]
}

func (a *service) path(path, address string, create bool) obj {
	var parent any
	var row obj
	parts := strings.Split(path, "/")
	require(len(parts) <= 64)
	for i, part := range parts {
		name := strings.TrimSpace(part)
		require(name != "")
		rows := a.rows("locations", "AND parent_id IS NOT DISTINCT FROM $2::uuid AND name=$3", parent, name)
		fields := obj{"parent_id": parent, "name": name}
		if i == 0 && address != "" {
			fields["address"] = address
		}
		if len(rows) == 0 {
			if !create {
				fail(404, "not_found")
			}
			row = a.save("locations", nil, fields, "create")
		} else {
			row = rows[0]
			if i == 0 && address != "" && row["address"] != address {
				row = a.save("locations", row, obj{"address": address}, "update")
			}
		}
		parent = row["id"]
	}
	return row
}

func (a *service) location(ref string, create bool) string {
	if validID(ref) {
		return str(a.get("locations", ref), "id")
	}
	return str(a.path(ref, "", create), "id")
}

func cents(m obj, src, dst string) {
	if v, ok := m[src]; ok {
		n, ok := v.(float64)
		require(ok && n >= 0 && n < 9e13)
		m[dst] = math.Round(n * 100)
		delete(m, src)
	}
}

func (a *service) edit(table string, old, m obj) obj {
	return a.editAction(table, old, m, "update")
}

func (a *service) editAction(table string, old, m obj, action string) obj {
	fields := map[string]string{"items": itemFields, "locations": locationFields, "scenes": sceneFields, "boxes": boxFields}[table]
	require(fields != "")

	if old == nil {
		action = "create"
		fields += " id"
		if table == "scenes" {
			fields += " type"
		}
		if table == "boxes" {
			fields += " scene_id"
		}
	} else {
		expect(old, m)
	}
	if table == "items" {
		cents(m, "price", "purchase_price_cents")
	}
	for _, k := range []string{"location", "from_location", "to_location"} {
		if v := str(m, k); v != "" {
			m[k+"_id"] = a.location(v, true)
			delete(m, k)
		}
	}
	check(m, fields)
	for _, k := range []string{"name", "title", "code"} {
		if _, ok := m[k]; ok {
			m[k] = strings.TrimSpace(str(m, k))
			require(m[k] != "")
		}
	}
	if table == "scenes" && old == nil {
		p := phases[str(m, "type")]
		require(len(p) > 0)
		m["phase"] = p[0]
	}
	if table == "locations" && m["parent_id"] != nil {
		id := str(m, "parent_id")
		for depth := 0; id != ""; depth++ {
			require(depth < 64 && id != old["id"])
			id = str(a.get("locations", id), "parent_id")
		}
	}
	for _, k := range []string{"location_id", "from_location_id", "to_location_id"} {
		if m[k] != nil {
			a.get("locations", str(m, k))
		}
	}
	if table == "boxes" {
		id := str(old, "scene_id")
		if old == nil {
			id = str(m, "scene_id")
		}
		scene := a.get("scenes", id)
		require(scene["phase"] != "done" && scene["type"] != "general")
	}
	return a.save(table, old, m, action)
}

func (a *service) remove(table string, row, m obj) obj {
	expect(row, m)
	check(m, "confirm dry_run")
	id := row["id"]
	switch table {
	case "items":
		var used bool
		must(a.QueryRowContext(a.ctx, `SELECT EXISTS(SELECT 1 FROM scene_items e JOIN scenes s ON (s.owner_id,s.id)=(e.owner_id,e.scene_id) WHERE e.owner_id=$1 AND e.item_id=$2 AND e.deleted_at IS NULL AND s.deleted_at IS NULL AND s.type='move' AND s.finalized_at IS NULL)`, a.OwnerID, id).Scan(&used))
		if used {
			fail(409, "item_in_use")
		}
	case "locations":
		if len(a.rows("items", "AND location_id=$2", id))+len(a.rows("locations", "AND parent_id=$2", id))+len(a.rows("scenes", "AND (from_location_id=$2 OR to_location_id=$2)", id)) > 0 {
			fail(409, "location_in_use")
		}
	case "boxes":
		if len(a.rows("scene_items", "AND box_id=$2", id)) > 0 {
			fail(409, "box_in_use")
		}
	case "scenes":
		for _, t := range []string{"scene_items", "boxes"} {
			for _, r := range a.rows(t, "AND scene_id=$2", id) {
				a.save(t, r, obj{"deleted_at": now()}, "delete")
			}
		}
	}
	return a.save(table, row, obj{"deleted_at": now()}, "delete")
}

func (a *service) createItems(list []any) obj {
	require(len(list) > 0)
	out := []obj{}
	for _, v := range list {
		out = append(out, a.edit("items", nil, object(v)))
	}
	return obj{"items": out, "count": len(out)}
}

func (a *service) search(m obj) []obj {
	q := strings.ToLower(str(m, "query") + str(m, "q"))
	ids := map[any]bool{}
	for _, k := range []string{"location", "location_id", "locations"} {
		if v := m[k]; v != nil {
			refs, ok := v.([]any)
			if !ok {
				refs = []any{v}
			}
			for _, ref := range refs {
				loc, ok := ref.(string)
				require(ok)
				if k == "location_id" {
					require(validID(loc))
				}
				ids[a.location(loc, false)] = true
			}
		}
	}
	if len(ids) > 0 {
		ls := a.rows("locations", "")
		for more := true; more; {
			more = false
			for _, l := range ls {
				if ids[l["parent_id"]] && !ids[l["id"]] {
					ids[l["id"]] = true
					more = true
				}
			}
		}
	}
	found := []obj{}
	for _, r := range a.rows("items", "") {
		if len(ids) > 0 && !ids[r["location_id"]] {
			continue
		}
		if q != "" && !strings.Contains(strings.ToLower(fmt.Sprint(r["name"], r["brand"], r["model"], r["notes"], r["tags"])), q) {
			continue
		}
		if m["tag"] != nil && !slices.Contains(array(r["tags"]), m["tag"]) {
			continue
		}
		match := true
		for _, k := range []string{"category", "status"} {
			if m[k] != nil && m[k] != r[k] {
				match = false
			}
		}
		for k, col := range map[string]string{"categories": "category", "statuses": "status", "tags": "tags"} {
			if m[k] != nil {
				vals := array(m[k])
				hit := len(vals) == 0
				for _, val := range vals {
					if k == "tags" {
						hit = hit || slices.Contains(array(r[k]), val)
					} else {
						hit = hit || r[col] == val
					}
				}
				match = match && hit
			}
		}
		if match {
			found = append(found, r)
		}
	}
	return found
}

func (a *service) list(table string, m obj) []obj {
	if table == "items" {
		return a.search(m)
	}
	out := []obj{}
	if table == "locations" && str(m, "parent") != "" {
		m["parent_id"] = a.location(str(m, "parent"), false)
	}
	for _, r := range a.rows(table, "") {
		if table == "scenes" && r["archived"] == true && fmt.Sprint(m["include_archived"]) != "true" {
			continue
		}
		if (m["type"] == nil || m["type"] == r["type"]) && (m["phase"] == nil || m["phase"] == r["phase"]) && (m["parent_id"] == nil || m["parent_id"] == r["parent_id"]) {
			out = append(out, r)
		}
	}
	return out
}

func (a *service) copyItems(sc, m obj) obj {
	check(m, "filter item_ids exclude expected_version")
	expect(sc, m)
	require(sc["phase"] == "sorting" || sc["phase"] == "active" || (sc["type"] == "travel" && sc["phase"] == "packing"))
	selected := []obj{}
	if m["filter"] != nil || m["item_ids"] == nil {
		f := obj{}
		if m["filter"] != nil {
			f = object(m["filter"])
		}
		check(f, "locations categories tags statuses")
		selected = a.search(f)
		a.save("scenes", sc, obj{"source_filter": f}, "copy")
	}
	if m["item_ids"] != nil {
		for _, id := range array(m["item_ids"]) {
			selected = append(selected, a.get("items", fmt.Sprint(id)))
		}
	}
	seen := map[any]bool{}
	for _, e := range a.entries(sc) {
		seen[e["item_id"]] = true
	}
	out := []obj{}
	skipped := []any{}
	for _, it := range selected {
		id := it["id"]
		if m["exclude"] != nil && slices.Contains(array(m["exclude"]), id) {
			continue
		}
		if seen[id] {
			skipped = append(skipped, id)
			continue
		}
		seen[id] = true
		out = append(out, a.addEntry(sc, obj{"item_id": id}))
	}
	return obj{"added": len(out), "skipped": skipped, "items": out}
}

func (a *service) entries(sc obj) []obj { return a.rows("scene_items", "AND scene_id=$2", sc["id"]) }
func (a *service) addEntry(sc, m obj) obj {
	require(sc["phase"] == "sorting" || sc["phase"] == "active" || sc["phase"] == "packing" && sc["type"] == "travel")
	check(m, "id title quantity item item_id parent_id sort checked collapsed indeterminate")
	if m["item"] != nil {
		m["item_id"] = a.resolve("items", str(m, "item"), "")["id"]
		delete(m, "item")
	}
	if m["item_id"] != nil {
		it := a.get("items", str(m, "item_id"))
		snap := obj{}
		for _, k := range []string{"name", "brand", "model", "location_id", "fragile", "valuable"} {
			snap[k] = it[k]
		}
		if it["location_id"] != nil {
			snap["location"] = a.get("locations", str(it, "location_id"))["name"]
		}
		m["snapshot"] = snap
		if m["title"] == nil {
			m["title"] = it["name"]
		}
		if m["quantity"] == nil {
			m["quantity"] = it["quantity"]
		}
	} else {
		require(sc["type"] != "move")
	}
	if m["parent_id"] != nil && a.get("scene_items", str(m, "parent_id"))["scene_id"] != sc["id"] {
		fail(404, "not_found")
	}
	if sc["type"] != "general" {
		require(m["checked"] == nil)
	}
	if sc["type"] == "travel" {
		m["decision"] = "keep"
	}
	m["scene_id"] = sc["id"]
	return a.save("scene_items", nil, m, "create")
}

func (a *service) batch(sc obj, updates []any, kind string) obj {
	require(len(updates) > 0)
	out := []obj{}
	for _, v := range updates {
		m := maps.Clone(object(v))
		if kind == "add" {
			out = append(out, a.addEntry(sc, m))
			continue
		}
		ref := str(m, "entry")
		if ref == "" {
			ref = str(m, "id")
		}
		delete(m, "id")
		delete(m, "entry")
		e := a.resolve("scene_items", ref, str(sc, "id"))
		switch kind {
		case "set_decisions":
			rename(m, "note", "decision_note")
			cents(m, "expected_price", "expected_price_cents")
			require(m["decision"] != nil)
		case "set_pack_status":
			rename(m, "status", "pack_status")
			require(m["pack_status"] != nil)
		case "set_unpack_status":
			rename(m, "status", "unpack_status")
			rename(m, "note", "unpack_note")
			require(m["unpack_status"] != nil)
		}
		out = append(out, a.patchEntry(sc, e, m, "update"))
	}
	return obj{"items": out, "count": len(out)}
}

func rename(m obj, src, dst string) {
	if v, ok := m[src]; ok {
		m[dst] = v
		delete(m, src)
	}
}
