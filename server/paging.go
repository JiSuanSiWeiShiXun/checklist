package main

import (
	"fmt"
)

const maxBatch = 200
const maxAggregate = 2000

func batchLimit(n int) {
	if n > maxBatch {
		fail(413, "batch_too_large")
	}
}

// Filter expressions only contain internal identifiers and placeholders. The
// owner is $1; all filters, cursor and limit are bound before query execution.
type predicate struct {
	where string
	args  []any
}

func (q *predicate) bind(v any) string {
	q.args = append(q.args, v)
	return fmt.Sprintf("$%d", len(q.args)+1)
}
func (q *predicate) and(expr string) { q.where += " AND (" + expr + ")" }
func (q *predicate) equal(m obj, keys ...string) {
	for _, k := range keys {
		if m[k] != nil {
			q.and(k + "=" + q.bind(str(m, k)))
		}
	}
}

func (a *service) filters(table string, m, sc obj) predicate {
	q := predicate{}
	switch table {
	case "items":
		q.equal(m, "category", "status")
		if text := str(m, "query") + str(m, "q"); text != "" {
			q.and(`strpos(lower(concat_ws(' ',name,brand,model,notes,array_to_string(tags,' '))),lower(` + q.bind(text) + `))>0`)
		}
		if m["tag"] != nil {
			q.and(q.bind(str(m, "tag")) + "=ANY(tags)")
		}
		for k, col := range map[string]string{"categories": "category", "statuses": "status", "tags": "tags"} {
			if m[k] == nil {
				continue
			}
			vals := array(m[k])
			if len(vals) == 0 {
				continue
			}
			batchLimit(len(vals))
			labels := []string{}
			for _, v := range vals {
				label, ok := v.(string)
				require(ok)
				labels = append(labels, label)
			}
			arg := q.bind(labels) + "::text[]"
			if col == "tags" {
				q.and("tags && " + arg)
			} else {
				q.and(col + "=ANY(" + arg + ")")
			}
		}
		ids := []string{}
		for _, k := range []string{"location", "location_id", "locations"} {
			if m[k] == nil {
				continue
			}
			refs, ok := m[k].([]any)
			if !ok {
				refs = []any{m[k]}
			}
			batchLimit(len(refs))
			for _, ref := range refs {
				loc, ok := ref.(string)
				require(ok && (k != "location_id" || validID(loc)))
				ids = append(ids, a.location(loc, false))
			}
		}
		if len(ids) > 0 {
			q.and(`location_id IN (WITH RECURSIVE tree(id) AS (
   SELECT unnest(` + q.bind(ids) + `::text[])::uuid UNION
   SELECT l.id FROM locations l JOIN tree p ON p.id=l.parent_id WHERE l.owner_id=$1 AND l.deleted_at IS NULL
  ) SELECT id FROM tree)`)
		}
	case "locations":
		if parent := str(m, "parent"); parent != "" {
			m["parent_id"] = a.location(parent, false)
		}
		q.equal(m, "parent_id")
	case "scenes":
		if fmt.Sprint(m["include_archived"]) != "true" {
			q.and("NOT archived")
		}
		q.equal(m, "type", "phase")
	case "boxes", "scene_items":
		q.and("scene_id=" + q.bind(sc["id"]))
		if table == "boxes" {
			break
		}
		if m["box_id"] != nil {
			if a.get("boxes", str(m, "box_id"))["scene_id"] != sc["id"] {
				fail(404, "not_found")
			}
			q.equal(m, "box_id")
		}
		status, pending := phaseSQL(sc)
		q.and(status + " IS NOT NULL")
		if m["view"] == "pending" {
			q.and(pending)
		}
		if m["phase_status"] != nil {
			q.and(status + "=" + q.bind(str(m, "phase_status")))
		}
	default:
		fail(404, "not_found")
	}
	return q
}

func phaseSQL(sc obj) (string, string) {
	switch sc["phase"] {
	case "sorting":
		return "decision", "decision='undecided'"
	case "packing":
		return "CASE WHEN decision='keep' THEN pack_status END", "pack_status='pending'"
	case "unpacking", "returning":
		return "CASE WHEN decision='keep' AND pack_status='packed' THEN unpack_status END", "unpack_status='pending'"
	case "active":
		return "CASE WHEN checked THEN 'checked' ELSE 'pending' END", "NOT checked"
	default:
		return "'done'::text", "false"
	}
}
func (a *service) page(route, table string, m, sc obj) obj {
	size := limit(m)
	q := a.filters(table, m, sc)
	if c := str(m, "cursor"); c != "" {
		id := a.position(route, c)
		require(validID(id))
		q.and("id>" + q.bind(id))
	}
	rows := a.queryRows(table, q.where, size+1, q.args...)
	out := obj{"items": rows[:min(size, len(rows))]}
	if len(rows) > size {
		out["cursor"] = a.cursor(route, rows[size-1]["id"])
	}
	return out
}
func (a *service) view(sc, m obj) obj {
	status, todo := phaseSQL(sc)
	var total, pending int
	must(a.QueryRowContext(a.ctx, `SELECT count(*),count(*) FILTER (WHERE `+todo+`) FROM scene_items WHERE owner_id=$1 AND scene_id=$2 AND deleted_at IS NULL AND `+status+` IS NOT NULL`, a.OwnerID, sc["id"]).Scan(&total, &pending))
	out := obj{"scene": sc, "total": total, "pending": pending}
	if m["view"] == "summary" {
		return out
	}
	page := a.page("scene_items/"+str(sc, "id"), "scene_items", m, sc)
	if page["cursor"] != nil {
		out["cursor"] = page["cursor"]
	}
	if m["view"] != "by_box" {
		out["items"] = page["items"]
		return out
	}
	groups := map[string][]obj{}
	ids := []string{}
	for _, e := range page["items"].([]obj) {
		key := str(e, "box_id")
		if key != "" && groups[key] == nil {
			ids = append(ids, key)
		}
		groups[key] = append(groups[key], e)
	}
	out["by_box"] = groups
	out["boxes"] = a.rows("boxes", `AND scene_id=$2 AND id IN (SELECT unnest($3::text[])::uuid)`, sc["id"], ids)
	return out
}
