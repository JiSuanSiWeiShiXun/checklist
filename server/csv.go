package main

import (
	"database/sql"
	"encoding/csv"
	"fmt"
	"io"
	"qingdan/db"
	"slices"
	"strconv"
	"strings"
)

var inventoryHeader = strings.Split("name,category,brand,model,quantity,price,purchase_date,location_path,tags,notes", ",")
var legacyHeader = strings.Split("type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate", ",")

// Only fields that actually become general-scene data define a revision.
func legacyTree(items any, depth int) []obj {
	out := []obj{}
	if items == nil {
		return out
	}
	require(depth < 128)
	for _, x := range array(items) {
		it := object(x)
		out = append(out, obj{"title": str(it, "title"), "checked": flag(it, "checked"), "collapsed": flag(it, "collapsed"), "indeterminate": flag(it, "indeterminate"), "children": legacyTree(it["children"], depth+1)})
	}
	return out
}

func (a *service) importData(m obj) obj {
	if m["csv"] != nil {
		key := fmt.Sprintf("import:%x", digest(string(encode(m))))
		return a.once(key, m, func() obj { return a.fromCSV(str(m, "csv")) })
	}
	check(m, "categories checklists confirm dry_run preview_token")
	cats := map[string]string{}
	if m["categories"] != nil {
		for _, v := range array(m["categories"]) {
			c := object(v)
			cats[str(c, "id")] = str(c, "name")
		}
	}
	run := func() obj {
		out := []obj{}
		changed := []string{}
		deleted := []string{}
		batch := []string{}
		seen := map[string]bool{}
		for _, v := range array(m["checklists"]) {
			c := object(v)
			cat := str(c, "categoryId")
			if cat == "" {
				cat = "default"
			}
			fields := obj{"type": "general", "title": str(c, "title"), "description": str(c, "description"), "pinned": flag(c, "pinned"), "category_id": cat, "category_name": cats[cat]}
			tree := legacyTree(c["items"], 0)
			revision := fmt.Sprintf("%x", digest(string(encode([]any{fields, tree}))))
			source := str(c, "id")
			if source == "" {
				source = "anonymous:" + revision
			}
			key := fmt.Sprintf("legacy:%x", digest(source))
			require(!seen[key])
			seen[key] = true
			batch = append(batch, key+revision)
			prior, err := a.GetRequest(a.ctx, db.GetRequestParams{OwnerID: a.OwnerID, Key: key})
			if err == nil {
				target := decode(prior.Result)
				active := a.rows("scenes", "AND id=$2", target["id"])
				if len(active) == 0 {
					deleted = append(deleted, str(c, "title"))
					if !flag(m, "dry_run") && !flag(m, "confirm") {
						fail(409, "migration_deleted")
					}
				} else if prior.Fingerprint == revision {
					out = append(out, active[0])
					continue
				} else {
					changed = append(changed, str(c, "title"))
				}
				if !flag(m, "dry_run") && !flag(m, "confirm") {
					fail(409, "migration_changed")
				}
			} else if err != sql.ErrNoRows {
				must(err)
			}
			// A changed source gets a separate version only after explicit approval;
			// never overwrite an existing scene or its subsequent server-side edits.
			sc := a.edit("scenes", nil, fields)
			var walk func([]obj, any)
			walk = func(items []obj, parent any) {
				for i, it := range items {
					children := it["children"].([]obj)
					delete(it, "children")
					it["parent_id"] = parent
					it["sort"] = i
					e := a.addEntry(sc, it)
					walk(children, e["id"])
				}
			}
			walk(tree, nil)
			_, err = a.ExecContext(a.ctx, `INSERT INTO requests(owner_id,key,fingerprint,result) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id,key) DO UPDATE SET fingerprint=excluded.fingerprint,result=excluded.result`, a.OwnerID, key, revision, encode(sc))
			must(err)
			out = append(out, sc)
		}
		return obj{"scenes": out, "changed": changed, "deleted": deleted, "import_batch_id": fmt.Sprintf("%x", digest(string(encode(batch))))}
	}
	if m["dry_run"] != nil || m["confirm"] != nil || m["preview_token"] != nil {
		return a.guarded("import/local", m, run)
	}
	return run()
}

func (a *service) fromCSV(data string) obj {
	reader := csv.NewReader(strings.NewReader(strings.TrimPrefix(data, "\ufeff")))
	reader.FieldsPerRecord = -1
	rows := [][]string{}
	for {
		row, e := reader.Read()
		if e == io.EOF {
			break
		}
		require(e == nil)
		batchLimit(len(rows))
		rows = append(rows, row)
	}
	require(len(rows) > 1)
	if slices.Equal(rows[0], inventoryHeader) {
		items := []any{}
		for _, row := range rows[1:] {
			require(len(row) == len(inventoryHeader))
			m := obj{}
			for i, v := range row {
				if v == "" {
					continue
				}
				k := inventoryHeader[i]
				switch k {
				case "quantity":
					m[k] = number(v)
				case "price":
					n, e := strconv.ParseFloat(v, 64)
					require(e == nil)
					m[k] = n
				case "tags":
					tags := []any{}
					for _, tag := range strings.Split(v, "|") {
						tags = append(tags, tag)
					}
					m[k] = tags
				case "location_path":
					m["location"] = v
				default:
					m[k] = v
				}
			}
			items = append(items, m)
		}
		return a.createItems(items)
	}
	require(slices.Equal(rows[0], legacyHeader))
	lists := []any{}
	var stack []obj
	for _, r := range rows[1:] {
		require(len(r) >= 4)
		switch r[0] {
		case "checklist_title":
			c := obj{"title": r[2]}
			lists = append(lists, c)
			stack = []obj{c}
			if len(r) > 7 {
				c["categoryId"] = r[6]
				c["pinned"] = r[7] == "true"
			}
		case "checklist_desc":
			require(len(stack) > 0)
			stack[0]["description"] = r[2]
		case "item":
			depth := number(r[1])
			require(depth >= 0 && depth < len(stack) && depth < 128)
			item := obj{"title": r[2], "checked": r[3] == "true"}
			if len(r) > 9 {
				item["collapsed"] = r[8] == "true"
				item["indeterminate"] = r[9] == "true"
			}
			parent := stack[depth]
			key := "children"
			if depth == 0 {
				key = "items"
			}
			children, _ := parent[key].([]any)
			parent[key] = append(children, item)
			stack = append(stack[:depth+1], item)
		default:
			fail(400, "invalid_csv")
		}
	}
	return a.importData(obj{"checklists": lists})
}

func (a *service) export(sc obj) obj {
	var b strings.Builder
	w := csv.NewWriter(&b)
	write := func(row ...string) { must(w.Write(row)) }
	if sc == nil {
		write(inventoryHeader...)
		locs := map[any]obj{}
		for _, l := range a.rows("locations", "") {
			locs[l["id"]] = l
		}
		for _, it := range a.rows("items", "") {
			tags := []string{}
			for _, v := range array(it["tags"]) {
				tags = append(tags, fmt.Sprint(v))
			}
			path := []string{}
			for l := locs[it["location_id"]]; l != nil; l = locs[l["parent_id"]] {
				path = append(path, str(l, "name"))
			}
			slices.Reverse(path)
			price := ""
			if v := it["purchase_price_cents"]; v != nil {
				price = fmt.Sprintf("%.2f", v.(float64)/100)
			}
			write(str(it, "name"), str(it, "category"), str(it, "brand"), str(it, "model"), fmt.Sprint(it["quantity"]), price, str(it, "purchase_date"), strings.Join(path, "/"), strings.Join(tags, "|"), str(it, "notes"))
		}
	} else {
		write(legacyHeader...)
		write("checklist_title", "0", str(sc, "title"), "", "", "", str(sc, "category_id"), fmt.Sprint(sc["pinned"]), "", "")
		write("checklist_desc", "0", str(sc, "description"), "", "", "", "", "", "", "")
		children := map[any][]obj{}
		for _, r := range a.entries(sc) {
			children[r["parent_id"]] = append(children[r["parent_id"]], r)
		}
		var walk func(any, int)
		walk = func(id any, depth int) {
			rs := children[id]
			slices.SortStableFunc(rs, func(x, y obj) int { return number(x["sort"]) - number(y["sort"]) })
			for _, e := range rs {
				write("item", strconv.Itoa(depth), str(e, "title"), fmt.Sprint(e["checked"]), "", "", "", "", fmt.Sprint(e["collapsed"]), fmt.Sprint(e["indeterminate"]))
				walk(e["id"], depth+1)
			}
		}
		walk(nil, 0)
	}
	w.Flush()
	must(w.Error())
	return obj{"csv": b.String()}
}
