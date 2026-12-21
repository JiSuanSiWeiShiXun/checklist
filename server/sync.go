package main

import (
	"encoding/json"
	"fmt"
	"github.com/google/uuid"
	"maps"
	"qingdan/db"
	"reflect"
	"slices"
	"strings"
)

func limit(m obj) int {
	if m["limit"] == nil {
		return 100
	}
	n := number(m["limit"])
	require(n > 0 && n <= 500)
	return n
}

func (a *service) cursor(route string, n any) string {
	return fmt.Sprintf("%v.%x", n, digest(fmt.Sprint(a.OwnerID, "/", route, "/", n))[:16])
}

func (a *service) position(route, c string) string {
	v, _, ok := strings.Cut(c, ".")
	if !ok || a.cursor(route, v) != c {
		fail(404, "not_found")
	}
	return v
}

func (a *service) changes(m obj) obj {
	n := 0
	if c := str(m, "since"); c != "" && c != "0" {
		n = number(a.position("sync", c))
	}
	size := limit(m)
	rows, err := a.Changes(a.ctx, db.ChangesParams{OwnerID: a.OwnerID, Seq: int64(n), Limit: int32(size + 1)})
	must(err)
	changes := []obj{}
	for _, r := range rows[:min(len(rows), size)] {
		changes = append(changes, obj{"entity": r.Entity, "row": r.AfterRow, "action": r.Action})
		n = int(r.Seq)
	}
	return obj{"changes": changes, "cursor": a.cursor("sync", n), "has_more": len(rows) > size}
}

func (a *service) push(m obj) obj {
	check(m, "operations")
	results := []obj{}
	operations := array(m["operations"])
	for _, v := range operations {
		op := object(v)
		if op["entity"] == "check_box" {
			require(len(operations) == 1)
			check(op, "client_op_id entity id guard")
		} else {
			check(op, "client_op_id entity id base_version updated_at patch guard")
		}
		key := str(op, "client_op_id")
		require(key != "")
		result := a.once("op:"+key, op, func() obj {
			entity, id := str(op, "entity"), str(op, "id")
			if entity == "check_box" {
				guard := object(op["guard"])
				require(guard["scope"] == "box")
				first := a.get("scene_items", id)
				sc := a.get("scenes", str(first, "scene_id"))
				// Verify all members, including exceptions, once inside the
				// deduplicated transaction. Only pending rows are writable.
				pending := a.checkSelection(sc, first, guard)
				require(len(pending) > 0)
				checked := make([]obj, 0, len(pending))
				for _, entry := range pending {
					row := a.patchEntry(sc, entry, obj{"unpack_status": "ok"}, "check_all")
					checked = append(checked, obj{"id": row["id"], "version": row["version"]})
				}
				return obj{"client_op_id": key, "checked": checked, "conflicts": []string{}}
			}
			require(slices.Contains([]string{"scene_items", "items", "scenes", "boxes", "locations"}, entity))
			row := a.get(entity, id)
			base := number(op["base_version"])
			require(base >= 1 && base <= number(row["version"]))
			patch := maps.Clone(object(op["patch"]))
			require(len(patch) > 0 && patch["expected_version"] == nil)
			conflicts := []string{}
			action := "sync"
			if base != number(row["version"]) {
				var raw []byte
				must(a.QueryRowContext(a.ctx, `SELECT after_row FROM events WHERE owner_id=$1 AND entity=$2 AND entity_id=$3 AND (after_row->>'version')::int=$4`, a.OwnerID, entity, id, base).Scan(&raw))
				prev := decode(raw)
				for field := range patch {
					col := field
					switch field {
					case "box", "existing_box":
						col = "box_id"
					case "disposed":
						col = "disposed_at"
					case "price":
						col = "purchase_price_cents"
					case "location", "from_location", "to_location":
						col = field + "_id"
					}
					// Scene actions depend on the entire preceding decision and phase.
					if entity == "scene_items" || !reflect.DeepEqual(prev[col], row[col]) {
						conflicts = append(conflicts, field)
					}
				}
				if len(conflicts) > 0 {
					slices.Sort(conflicts)
					details := obj{"code": "sync_conflict", "message": "choose a version", "conflicts": conflicts, "current": row, "local": patch, "client_op_id": key}
					// Another device may have created a box since the last pull.
					if entity == "scene_items" && row["box_id"] != nil {
						details["current_box_code"] = a.get("boxes", str(row, "box_id"))["code"]
					}
					panic(problem{409, details})
				}
			}
			var out obj
			switch {
			case entity == "scene_items":
				sc := a.get("scenes", str(row, "scene_id"))
				if op["guard"] != nil {
					a.checkSelection(sc, row, object(op["guard"]))
				}
				out = a.patchEntry(sc, row, patch, action)
			default:
				out = a.editAction(entity, row, patch, action)
			}
			return obj{"client_op_id": key, "row": out, "conflicts": conflicts}
		})
		results = append(results, result)
	}
	return obj{"results": results}
}

// Undo an entire MCP command, never an isolated row of a multi-row write.
// Don't clobber a newer app edit or leave active dependents behind.
func (a *service) undo(m obj) obj {
	steps := 1
	if m["steps"] != nil {
		steps = number(m["steps"])
	}
	require(steps > 0 && steps <= 20)
	scope := str(m, "scope")
	require(scope == "" || scope == "item" || scope == "scene")
	out := []obj{}
	for range steps {
		var operation uuid.UUID
		must(a.QueryRowContext(a.ctx, `SELECT operation FROM events WHERE owner_id=$1 AND via='mcp' AND action<>'undo' AND undone_by IS NULL AND ($2='' OR ($2='scene' AND entity IN ('scenes','scene_items','boxes')) OR ($2='item' AND entity='items')) ORDER BY seq DESC LIMIT 1`, a.OwnerID, scope).Scan(&operation))
		var data []byte
		must(a.QueryRowContext(a.ctx, `SELECT jsonb_agg(jsonb_build_object('table',entity,'prev',before_row,'next',after_row) ORDER BY seq DESC) FROM events WHERE owner_id=$1 AND operation=$2`, a.OwnerID, operation).Scan(&data))
		var events []obj
		must(json.Unmarshal(data, &events))
		for _, ev := range events {
			table := str(ev, "table")
			next := object(ev["next"])
			// Check each step inside the transaction: earlier steps in a multi-step
			// undo have already marked their original events as undone.
			var dependent bool
			switch {
			case table == "scene_items" || table == "boxes":
				must(a.QueryRowContext(a.ctx, `SELECT EXISTS(
                  SELECT 1 FROM scenes WHERE owner_id=$1 AND id=$2 AND finalized_at IS NOT NULL
                  UNION ALL
                  SELECT 1 FROM events WHERE owner_id=$1 AND entity='scenes' AND entity_id=$2
                    AND action <> 'undo' AND undone_by IS NULL
                    AND before_row->>'phase' IS DISTINCT FROM after_row->>'phase'
                    AND seq>(SELECT max(seq) FROM events WHERE owner_id=$1 AND operation=$3)
                )`, a.OwnerID, next["scene_id"], operation).Scan(&dependent))
			case table == "scenes" && ev["prev"] != nil && object(ev["prev"])["phase"] != next["phase"]:
				must(a.QueryRowContext(a.ctx, `SELECT EXISTS(
                  SELECT 1 FROM events WHERE owner_id=$1 AND entity IN ('scene_items','boxes')
                    AND after_row->>'scene_id'=$2 AND action <> 'undo' AND undone_by IS NULL
                    AND seq>(SELECT max(seq) FROM events WHERE owner_id=$1 AND operation=$3)
                )`, a.OwnerID, next["id"], operation).Scan(&dependent))
			}
			if dependent {
				fail(409, "dependent_changes")
			}
			var raw []byte
			must(a.QueryRowContext(a.ctx, `SELECT after_row FROM events WHERE owner_id=$1 AND entity=$2 AND entity_id=$3 ORDER BY seq DESC LIMIT 1`, a.OwnerID, table, next["id"]).Scan(&raw))
			cur := decode(raw)
			clean := func(r obj) obj {
				v := maps.Clone(r)
				for _, k := range []string{"version", "updated_at", "updated_via", "created_at", "id"} {
					delete(v, k)
				}
				return v
			}
			if !reflect.DeepEqual(clean(cur), clean(next)) {
				fail(409, "newer_edit")
			}
			patch := obj{"deleted_at": now()}
			if ev["prev"] != nil {
				patch = clean(object(ev["prev"]))
				if table == "scene_items" && patch["box_id"] != nil && len(a.rows("boxes", "AND id=$2", patch["box_id"])) == 0 {
					boxUnavailable()
				}
			} else {
				var inUse bool
				must(a.QueryRowContext(a.ctx, `SELECT EXISTS(SELECT 1 FROM scene_items WHERE owner_id=$1 AND deleted_at IS NULL AND (scene_id=$2 OR item_id=$2 OR parent_id=$2 OR box_id=$2) UNION ALL SELECT 1 FROM boxes WHERE owner_id=$1 AND deleted_at IS NULL AND scene_id=$2 UNION ALL SELECT 1 FROM items WHERE owner_id=$1 AND deleted_at IS NULL AND location_id=$2 UNION ALL SELECT 1 FROM locations WHERE owner_id=$1 AND deleted_at IS NULL AND parent_id=$2 UNION ALL SELECT 1 FROM scenes WHERE owner_id=$1 AND deleted_at IS NULL AND (from_location_id=$2 OR to_location_id=$2))`, a.OwnerID, cur["id"]).Scan(&inUse))
				if inUse {
					fail(409, "in_use")
				}
			}
			a.save(table, cur, patch, "undo")
			out = append(out, obj{"entity": table, "id": cur["id"]})
		}
		_, err := a.ExecContext(a.ctx, `UPDATE events SET undone_by=$1 WHERE owner_id=$2 AND operation=$3`, a.operation, a.OwnerID, operation)
		must(err)
	}
	return obj{"undone": out}
}
