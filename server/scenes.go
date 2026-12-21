package main

import (
	"maps"
	"slices"
	"strings"
	"unicode"
	"unicode/utf16"
)

// Match the page's String.trim and UTF-16 length for manually entered codes.
// Never normalize a selection: the stored code is its exact lookup key.
func manualBoxCode(raw string) string {
	code := strings.TrimFunc(raw, func(r rune) bool {
		return r == '\uFEFF' || (r != '\u0085' && unicode.IsSpace(r))
	})
	require(code != "" && len(utf16.Encode([]rune(code))) <= 24)
	return code
}

func (a *service) boxByCode(sc obj, code string) obj {
	require(code != "")
	rows := a.rows("boxes", "AND scene_id=$2 AND code=$3", sc["id"], code)
	if len(rows) == 0 {
		return nil
	}
	return rows[0]
}

func boxUnavailable() {
	panic(problem{409, obj{"code": "box_unavailable", "message": "箱子已不存在，请重新选择"}})
}

func (a *service) box(sc obj, ref string, create bool) obj {
	if validID(ref) {
		return a.resolve("boxes", ref, str(sc, "id"))
	}
	code := ref
	if create {
		code = manualBoxCode(ref)
	}
	if b := a.boxByCode(sc, code); b != nil {
		return b
	}
	if !create {
		fail(404, "not_found")
	}
	return a.edit("boxes", nil, obj{"scene_id": sc["id"], "code": code})
}

func (a *service) patchEntry(sc, e, m obj, action string) obj {
	expect(e, m)
	require(len(m) > 0)
	if _, ok := m["distinction"]; ok {
		// A scene-local annotation, not an unrestricted snapshot replacement.
		check(m, "distinction")
		require(sc["type"] == "move" && sc["archived"] != true && slices.Contains([]string{"sorting", "packing", "unpacking"}, str(sc, "phase")))
		text := strings.TrimSpace(str(m, "distinction"))
		require(text != "" && len([]rune(text)) <= 60)
		snap := maps.Clone(object(e["snapshot"]))
		snap["distinction"] = text
		return a.save("scene_items", e, obj{"snapshot": snap}, action)
	}
	switch sc["phase"] {
	case "done":
		// Only the actual disposition can be recorded late. This never
		// reopens decisions or runs inventory writeback a second time.
		check(m, "disposed")
		require(sc["type"] == "move" && sc["archived"] != true && e["decision"] != "keep" && e["decision"] != "undecided")
		patch := obj{"disposed_at": nil}
		if flag(m, "disposed") {
			patch["disposed_at"] = now()
		}
		return a.save("scene_items", e, patch, action)
	case "active":
		check(m, "checked collapsed indeterminate title quantity sort")
	case "sorting":
		check(m, "decision decision_note expected_price_cents disposed disposed_at sort")
		if _, ok := m["disposed"]; ok {
			m["disposed_at"] = nil
			if flag(m, "disposed") {
				m["disposed_at"] = now()
			}
			delete(m, "disposed")
		}
		if m["decision"] != nil && m["decision"] != e["decision"] && m["disposed_at"] == nil {
			m["disposed_at"] = nil
		}
		d := e["decision"]
		if m["decision"] != nil {
			d = m["decision"]
		}
		if m["disposed_at"] != nil {
			require(d != "undecided" && d != "keep")
		}
	case "packing":
		check(m, "pack_status box_id box existing_box")
		require(e["decision"] == "keep")
		if m["existing_box"] != nil {
			// Selection is a literal scene-local code, including offline boxes
			// that have not received their server ID yet. Never create here.
			require(m["box"] == nil && m["box_id"] == nil)
			selected := a.boxByCode(sc, str(m, "existing_box"))
			if selected == nil {
				boxUnavailable()
			}
			m["box_id"] = selected["id"]
			delete(m, "existing_box")
		} else if m["box"] != nil {
			require(m["box_id"] == nil)
			m["box_id"] = a.box(sc, str(m, "box"), true)["id"]
			delete(m, "box")
		}
		box := str(e, "box_id")
		if _, changed := m["box_id"]; changed {
			box = str(m, "box_id")
		}
		if m["pack_status"] == "packed" || m["pack_status"] == nil {
			require(box != "")
		}
		if box != "" && a.get("boxes", box)["scene_id"] != sc["id"] {
			fail(404, "not_found")
		}
		if m["pack_status"] != nil {
			if m["pack_status"] == "packed" {
				m["packed_at"] = now()
			} else {
				m["box_id"] = nil
				m["packed_at"] = nil
			}
		} else {
			require(e["pack_status"] == "packed")
		}
	case "returning", "unpacking":
		check(m, "unpack_status unpack_note")
		require(e["decision"] == "keep" && e["pack_status"] == "packed" && e["box_id"] != nil)
		if m["unpack_status"] != nil {
			m["unpacked_at"] = now()
			if m["unpack_status"] == "pending" {
				m["unpacked_at"] = nil
			}
		}
	default:
		fail(409, "scene_closed")
	}
	return a.save("scene_items", e, m, action)
}

func (a *service) checkAll(box, m obj) obj {
	check(m, "expected_version")
	expect(box, m)
	sc := a.get("scenes", str(box, "scene_id"))
	require(sc["phase"] == "unpacking" || sc["phase"] == "returning")
	out := []obj{}
	for _, e := range a.entries(sc) {
		if e["decision"] == "keep" && e["box_id"] == box["id"] && e["pack_status"] == "packed" && e["unpack_status"] == "pending" {
			out = append(out, a.patchEntry(sc, e, obj{"unpack_status": "ok"}, "check_all"))
		}
	}
	return obj{"items": out, "count": len(out)}
}

func phaseStatus(sc, e obj) (any, bool) {
	switch sc["phase"] {
	case "sorting":
		return e["decision"], e["decision"] == "undecided"
	case "packing":
		if e["decision"] == "keep" {
			return e["pack_status"], e["pack_status"] == "pending"
		}
	case "unpacking", "returning":
		if e["decision"] == "keep" && e["pack_status"] == "packed" {
			return e["unpack_status"], e["unpack_status"] == "pending"
		}
	case "active":
		if e["checked"] == true {
			return "checked", false
		}
		return "pending", true
	case "done":
		return "done", false
	}
	return nil, false
}

// Check the same visible selection the mini program confirmed. This runs in
// the write transaction, after deduplication and before the first batch edit.
func (a *service) checkSelection(sc, row, guard obj) []obj {
	stale := func() { fail(409, "selection_changed") }
	if sc["id"] != guard["scene"] || sc["phase"] != guard["phase"] || sc["version"] != guard["version"] || sc["archived"] == true {
		stale()
	}
	scope, target := str(guard, "scope"), str(guard, "target")
	entries := []obj{row}
	boxes := map[string]string{}
	if scope == "row" {
		require(row != nil && row["id"] == target)
		if id := str(row, "box_id"); id != "" {
			boxes[id] = str(a.get("boxes", id), "code")
		}
	} else {
		require(scope == "scene" && row == nil || scope == "box" && row != nil && sc["phase"] == "unpacking" && target != "")
		entries = a.entries(sc)
		for _, box := range a.rows("boxes", "AND scene_id=$2", sc["id"]) {
			boxes[str(box, "id")] = str(box, "code")
		}
		if row != nil && (boxes[str(row, "box_id")] != target || row["unpack_status"] != "pending") {
			stale()
		}
	}
	var pending []obj
	selected := map[string]obj{}
	for _, raw := range array(guard["rows"]) {
		r := object(raw)
		id := str(r, "id")
		if selected[id] != nil {
			stale()
		}
		selected[id] = r
	}
	for _, entry := range entries {
		status, isPending := phaseStatus(sc, entry)
		boxID := str(entry, "box_id")
		code := boxes[boxID]
		if status == nil || scope == "box" && code != target {
			continue
		}
		id := str(entry, "id")
		r := selected[id]
		// A box first created offline has a code but no server ID yet.
		if r == nil || r["version"] != entry["version"] || r["status"] != status ||
			r["disposed"] != (entry["disposed_at"] != nil) || r["code"] != code ||
			(r["box_id"] != "" && r["box_id"] != boxID) {
			stale()
		}
		if scope == "box" && isPending {
			pending = append(pending, entry)
		}
		delete(selected, id)
	}
	if len(selected) != 0 {
		stale()
	}
	return pending
}

func (a *service) advance(sc, m obj) obj {
	check(m, "to_phase expected_version force confirm dry_run scene guard")
	if m["guard"] != nil {
		a.checkSelection(sc, nil, object(m["guard"]))
	}
	expect(sc, m)
	p := phases[str(sc, "type")]
	i := slices.Index(p, str(sc, "phase"))
	if i < 0 || i+1 >= len(p) || p[i+1] != m["to_phase"] {
		fail(409, "invalid_transition")
	}
	pending := []obj{}
	for _, e := range a.entries(sc) {
		if sc["phase"] == "packing" && e["pack_status"] == "packed" && (e["decision"] != "keep" || e["box_id"] == nil || a.get("boxes", str(e, "box_id"))["scene_id"] != sc["id"]) {
			fail(409, "invalid_packing")
		}
		if _, todo := phaseStatus(sc, e); todo {
			pending = append(pending, e)
		}
	}
	if len(pending) > 0 && !flag(m, "force") {
		panic(problem{409, obj{"code": "unfinished", "message": "仍有未完成条目，请先核对", "pending": pending}})
	}
	if sc["phase"] == "sorting" {
		for _, e := range pending {
			a.patchEntry(sc, e, obj{"decision": "keep"}, "force_keep")
		}
	}
	patch := obj{"phase": p[i+1]}
	if p[i+1] == "done" {
		patch["finished_at"] = now()
	}
	row := a.save("scenes", sc, patch, "advance")
	out := obj{"scene": row, "warnings": pending}
	if row["phase"] == "done" {
		out["report"] = a.report(row)
	}
	return out
}

func (a *service) report(sc obj) obj {
	out := obj{"missing": []obj{}, "damaged": []obj{}, "undisposed": []obj{}, "pending": []obj{}}
	for _, e := range a.entries(sc) {
		if sc["type"] == "general" {
			if e["checked"] == false {
				out["pending"] = append(out["pending"].([]obj), e)
			}
			continue
		}
		key := ""
		switch e["unpack_status"] {
		case "missing", "damaged":
			key = str(e, "unpack_status")
		default:
			if e["decision"] != "keep" && e["decision"] != "undecided" && e["disposed_at"] == nil {
				key = "undisposed"
			} else if e["decision"] == "undecided" || e["decision"] == "keep" && (e["pack_status"] == "pending" || e["pack_status"] == "packed" && e["unpack_status"] == "pending") {
				key = "pending"
			}
		}
		if key != "" {
			out[key] = append(out[key].([]obj), e)
		}
	}
	return out
}

func (a *service) finalize(sc, m obj) obj {
	check(m, "confirm dry_run scene expected_version")
	expect(sc, m)
	if sc["phase"] != "done" || sc["finalized_at"] != nil || sc["type"] != "move" {
		fail(409, "not_finalizable")
	}
	changes := []obj{}
	for _, e := range a.entries(sc) {
		if e["item_id"] == nil {
			continue
		}
		patch := obj{}
		switch {
		case e["decision"] == "keep" && e["pack_status"] == "packed" && e["unpack_status"] == "missing":
			patch["status"] = "lost"
		case e["disposed_at"] != nil:
			patch["status"] = map[string]string{"sell": "sold", "discard": "discarded", "donate": "donated", "give_away": "donated"}[str(e, "decision")]
		case e["decision"] == "keep" && (e["unpack_status"] == "ok" || e["unpack_status"] == "found_later") && sc["to_location_id"] != nil:
			dst := sc["to_location_id"]
			if e["box_id"] != nil {
				room := strings.TrimSpace(str(a.get("boxes", str(e, "box_id")), "target_room"))
				if room != "" {
					ls := a.rows("locations", "AND parent_id=$2 AND name=$3", dst, room)
					if len(ls) == 0 {
						dst = a.edit("locations", nil, obj{"parent_id": dst, "name": room})["id"]
					} else {
						dst = ls[0]["id"]
					}
				}
			}
			patch["location_id"] = dst
		}
		if len(patch) > 0 {
			it := a.get("items", str(e, "item_id"))
			before := maps.Clone(patch)
			for k := range patch {
				before[k] = it[k]
			}
			a.save("items", it, patch, "finalize")
			changes = append(changes, obj{"item_id": it["id"], "name": it["name"], "before": before, "after": patch})
		}
	}
	a.save("scenes", sc, obj{"finalized_at": now()}, "finalize")
	return obj{"changes": changes}
}
