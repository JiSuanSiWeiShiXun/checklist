package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
)

func writeError(w http.ResponseWriter, p problem) {
	p.data["request_id"] = newID()
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(p.status)
	json.NewEncoder(w).Encode(p.data)
}

func (s server) rest(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/qingdan/api/v1/")
	m := obj{}
	via := "app"
	key := ""
	if r.Method == "GET" {
		for k := range r.URL.Query() {
			m[k] = r.URL.Query().Get(k)
		}
	} else {
		raw, e := io.ReadAll(r.Body)
		if e != nil {
			fail(413, "body_too_large")
		}
		if strings.HasPrefix(path, "import/") {
			via = "import"
		}
		if path == "import/csv" {
			m["csv"] = string(raw)
		} else if len(raw) > 0 {
			m = decode(raw)
		}
		if h := r.Header.Get("If-Match"); h != "" {
			m["expected_version"] = strings.Trim(h, `"`)
		}
		if k := r.Header.Get("Idempotency-Key"); k != "" {
			key = "http:" + k
		}
	}
	out, p := s.run(r.Context(), via, m, func(a *service) obj {
		replay := true
		result := a.once(key, []any{r.Method, path, m}, func() obj {
			replay = false
			return a.route(r.Method, path, m)
		})
		// A saved receipt is not proof that the copies still exist.
		if replay && path == "import/local" && !flag(m, "dry_run") {
			for _, entry := range array(result["scenes"]) {
				if len(a.rows("scenes", "AND id=$2", object(entry)["id"])) == 0 {
					fail(409, "migration_deleted")
				}
			}
		}
		return result
	})
	if p != nil {
		writeError(w, *p)
		return
	}
	if text, ok := out["csv"].(string); ok {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		io.WriteString(w, text)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(out)
}

func (a *service) route(method, path string, m obj) obj {
	switch method + " " + path {
	case "GET me":
		return a.me()
	case "GET sync/changes":
		return a.changes(m)
	case "POST sync/push":
		return a.push(m)
	case "POST import/local", "POST import/csv":
		return a.importData(m)
	case "GET items/export.csv":
		return a.export(nil)
	case "GET locations", "GET items", "GET scenes":
		return a.page(path, m, a.list(path, m))
	case "POST items":
		if m["items"] != nil {
			check(m, "items")
			return a.createItems(array(m["items"]))
		}
		return a.edit("items", nil, m)
	case "POST locations", "POST scenes":
		return a.edit(path, nil, m)
	}
	parts := strings.Split(path, "/")
	if len(parts) < 2 || len(parts) > 3 {
		fail(404, "not_found")
	}
	t, id := parts[0], parts[1]
	switch t {
	case "locations", "items", "scenes", "boxes":
	case "scene-items":
		t = "scene_items"
	default:
		fail(404, "not_found")
	}
	row := a.get(t, id)
	if len(parts) == 2 {
		switch method {
		case "GET":
			return row
		case "PATCH":
			if t == "scene_items" {
				return a.patchEntry(a.get("scenes", str(row, "scene_id")), row, m, "update")
			}
			return a.edit(t, row, m)
		case "DELETE":
			if t != "scene_items" {
				return a.guarded(method+" "+path, m, func() obj { return a.remove(t, row, m) })
			}
		}
	} else if t == "boxes" && parts[2] == "check-all" && method == "POST" {
		return a.checkAll(row, m)
	} else if t == "scenes" {
		switch method + " " + parts[2] {
		case "POST copy-from-items":
			return a.copyItems(row, m)
		case "POST advance":
			return a.guarded(method+" "+path, m, func() obj { return a.advance(row, m) })
		case "POST finalize":
			return a.guarded(method+" "+path, m, func() obj { return a.finalize(row, m) })
		case "GET report":
			return a.report(row)
		case "GET items":
			delete(m, "view")
			return a.page(path, m, a.view(row, m)["items"].([]obj))
		case "POST items":
			if m["entries"] != nil {
				check(m, "entries")
				return a.batch(row, array(m["entries"]), "add")
			}
			return a.addEntry(row, m)
		case "POST items:batch":
			check(m, "updates")
			return a.batch(row, array(m["updates"]), "patch")
		case "GET boxes":
			return a.page(path, m, a.rows("boxes", "AND scene_id=$2", id))
		case "POST boxes":
			m["scene_id"] = id
			return a.edit("boxes", nil, m)
		case "GET export.csv":
			return a.export(row)
		}
	}
	fail(404, "not_found")
	return nil
}
