package main

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"net/http"
	"strings"
)

type toolSpec struct {
	name, description, required, optional string
	read, destructive                     bool
}

var tools = []toolSpec{
	{"whoami", "确认当前账号", "", "", true, false},
	{"list_locations", "列出位置，可用 parent 路径筛选子位置", "", "parent limit cursor", true, false},
	{"upsert_location", "逐层建立位置路径（如 新家/主卧）；地址只写根节点", "path", "address", false, false},
	{"search_items", "搜索物品，location 是路径或 ID", "", "query location category status tags limit cursor", true, false},
	{"get_item", "查看单件物品详情", "item", "", true, false},
	{"create_items", "批量录入物品；name 必填，location 用路径，price 单位元。遇到 possible_duplicates 时整批未写入，须先问用户，确认另建后才传 duplicate_review 并补充区别", "items", "duplicate_review", false, false},
	{"update_item", "修改指定物品字段", "item patch", "expected_version", false, false},
	{"delete_item", "软删除物品", "item", "expected_version", false, true},
	{"list_scenes", "列出场景", "", "type phase include_archived limit cursor", true, false},
	{"create_scene", "新建 move / travel / general 场景，位置可用路径", "title type", "planned_date from_location to_location description", false, false},
	{"copy_items_to_scene", "按 ID 或 filter 复制物品快照；不提供条件时复制全部", "scene", "filter item_ids exclude", false, false},
	{"add_scene_entries", "添加条目；搬家条目需关联 item", "scene entries", "", false, false},
	{"get_scene", "查看场景进度或条目，view: summary / pending / by_box", "scene", "view phase_status limit cursor", true, false},
	{"set_decisions", "批量取舍：undecided/keep/sell/discard/donate/give_away；expected_price 单位元", "scene updates", "", false, false},
	{"set_pack_status", "设置 packed/skipped/pending，选择已有箱用 existing_box；明确输入新箱号用 box，可建箱", "scene updates", "", false, false},
	{"set_unpack_status", "设置 pending/ok/damaged/missing/found_later；或 box + all_ok 核对箱内待核项", "scene", "updates box all_ok", false, false},
	{"manage_boxes", "action: list/create/update；fields.code 为新建箱号，建好后不可改号或复用", "scene action", "box fields limit cursor", false, false},
	{"advance_scene_phase", "顺序推进 sorting → packing → unpacking → done，force 允许跳过未完成项", "scene to_phase", "force expected_version", false, true},
	{"get_scene_report", "列出丢失、损坏、未处理物品", "scene", "", true, false},
	{"finalize_scene", "写回搬家结果。先列出 skipped 及原因，逐件询问 damaged 的去向，按 entry_id 和 choice（repair/stay/later）传 damage_choices，变更后重新预览", "scene", "expected_version damage_choices", false, true},
	{"undo_last", "撤销最近的 MCP 操作，scope: scene/item，最多 20 步", "", "scope steps", false, true},
}

func (t toolSpec) fields() string {
	f := t.required + " " + t.optional
	if t.destructive {
		f += " confirm dry_run preview_token"
	}
	return f
}

func schema(name, fields, required string) obj {
	props := obj{}
	for _, k := range strings.Fields(fields) {
		p := obj{"type": "string"}
		switch k {
		case "force", "confirm", "dry_run", "include_archived", "fragile", "valuable", "disposed", "all_ok":
			p["type"] = "boolean"
		case "quantity", "steps", "expected_version", "limit", "purchase_price_cents":
			p["type"] = "integer"
		case "price", "expected_price":
			p["type"] = "number"
		case "tags", "locations", "categories", "statuses", "item_ids", "exclude":
			p = obj{"type": "array", "items": obj{"type": "string"}}
		case "filter":
			p = schema(name, "locations categories tags statuses", "")
		case "fields":
			p = schema(name, boxFields, "")
		case "patch":
			p = schema(name, itemFields+" location price", "")
		case "damage_choices":
			p = obj{"type": "array", "items": schema(name, "entry_id choice", "entry_id choice")}
		case "entries":
			p = obj{"type": "array", "items": schema(name, "title quantity item", "title")}
		case "items":
			p = obj{"type": "array", "items": schema(name, itemFields+" location price", "name")}
		case "updates":
			sub := map[string]string{"set_decisions": "decision note expected_price disposed", "set_pack_status": "status box existing_box", "set_unpack_status": "status note"}[name]
			p = obj{"type": "array", "items": schema(name, "entry expected_version "+sub, "entry "+strings.Fields(sub)[0])}
		}
		props[k] = p
	}
	s := obj{"type": "object", "properties": props, "additionalProperties": false}
	if required != "" {
		s["required"] = strings.Fields(required)
	}
	return s
}

func (s server) mcp() http.Handler {
	srv := mcp.NewServer(&mcp.Implementation{Name: "qingdan-api", Version: "1.0.0"}, nil)
	for _, t := range tools {
		desc := t.description + "。对象引用可用 ID 或名称，歧义时请用户选择。"
		if t.destructive {
			desc += "先 dry_run:true 预览，用户明确同意后用相同参数传 confirm:true 和预览返回的 preview_token。"
		}
		srv.AddTool(&mcp.Tool{Name: t.name, Description: desc, InputSchema: schema(t.name, t.fields(), t.required), Annotations: &mcp.ToolAnnotations{ReadOnlyHint: t.read, DestructiveHint: &t.destructive}}, func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
			args := obj{}
			if len(req.Params.Arguments) > 0 {
				if err := json.Unmarshal(req.Params.Arguments, &args); err != nil || args == nil {
					return nil, fmt.Errorf("invalid arguments")
				}
			}
			out, p := s.run(ctx, "mcp", args, func(a *service) obj {
				a.authorize(t.read || (t.name == "manage_boxes" && args["action"] == "list"), t.destructive)
				check(args, t.fields())
				for _, k := range strings.Fields(t.required) {
					require(args[k] != nil)
				}
				if t.destructive {
					return a.guarded(t.name, args, func() obj { return a.tool(t.name, args) })
				}
				return a.tool(t.name, args)
			})
			summary := t.description + "：已完成。"
			if p != nil {
				out = p.data
				summary = "操作未执行：" + str(out, "message")
			} else if out["possible_duplicates"] != nil {
				summary = str(out, "message")
			} else if out["dry_run"] == true {
				summary = "预览完成，未写入。"
			}
			return &mcp.CallToolResult{IsError: p != nil, StructuredContent: out, Content: []mcp.Content{&mcp.TextContent{Text: summary + "\n" + string(encode(out))}}}, nil
		})
	}
	srv.AddPrompt(&mcp.Prompt{Name: "moving_assistant", Description: "搬家三阶段助手"}, func(context.Context, *mcp.GetPromptRequest) (*mcp.GetPromptResult, error) {
		return &mcp.GetPromptResult{Messages: []*mcp.PromptMessage{{Role: "user", Content: &mcp.TextContent{Text: "先用 whoami 核对账号，再依次取舍、按箱打包、按箱核对。遇到重名先问我。删除、推进、写回、撤销前先预览，获得明确确认再执行。"}}}}, nil
	})
	srv.AddResourceTemplate(&mcp.ResourceTemplate{Name: "scene-report", URITemplate: "qingdan://scenes/{id}/report", MIMEType: "application/json"}, func(ctx context.Context, req *mcp.ReadResourceRequest) (*mcp.ReadResourceResult, error) {
		uri := req.Params.URI
		id := strings.TrimSuffix(strings.TrimPrefix(uri, "qingdan://scenes/"), "/report")
		out, p := s.run(ctx, "mcp", obj{}, func(a *service) obj { return a.report(a.get("scenes", id)) })
		if p != nil {
			return nil, fmt.Errorf("report not found")
		}
		return &mcp.ReadResourceResult{Contents: []*mcp.ResourceContents{{URI: uri, MIMEType: "application/json", Text: string(encode(out))}}}, nil
	})
	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return srv }, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true})
}

func (a *service) tool(name string, m obj) obj {
	switch name {
	case "whoami":
		return a.me()
	case "list_locations", "list_scenes", "search_items":
		table := strings.Split(name, "_")[1]
		return a.page(table, table, m, nil)
	case "upsert_location":
		return a.path(str(m, "path"), str(m, "address"), true)
	case "get_item", "update_item", "delete_item":
		it := a.resolve("items", str(m, "item"), "")
		expect(it, m)
		delete(m, "item")
		if name == "get_item" {
			return it
		}
		if name == "update_item" {
			return a.edit("items", it, object(m["patch"]))
		}
		return a.remove("items", it, m)
	case "create_items":
		return a.reviewItems(array(m["items"]), str(m, "duplicate_review"))
	case "create_scene":
		return a.edit("scenes", nil, m)
	case "undo_last":
		return a.undo(m)
	}
	sc := a.resolve("scenes", str(m, "scene"), "")
	delete(m, "scene")
	switch name {
	case "copy_items_to_scene":
		return a.copyItems(sc, m)
	case "add_scene_entries":
		return a.batch(sc, array(m["entries"]), "add")
	case "get_scene":
		return a.view(sc, m)
	case "get_scene_report":
		return a.report(sc)
	case "set_decisions", "set_pack_status", "set_unpack_status":
		if flag(m, "all_ok") {
			require(m["updates"] == nil)
			return a.checkAll(a.box(sc, str(m, "box"), false), obj{})
		}
		return a.batch(sc, array(m["updates"]), name)
	case "manage_boxes":
		switch m["action"] {
		case "list":
			out := a.page("boxes/"+str(sc, "id"), "boxes", m, sc)
			rename(out, "items", "boxes")
			return out
		case "create":
			f := object(m["fields"])
			f["scene_id"] = sc["id"]
			return a.edit("boxes", nil, f)
		case "update":
			return a.edit("boxes", a.box(sc, str(m, "box"), false), object(m["fields"]))
		}
	case "advance_scene_phase":
		return a.advance(sc, m)
	case "finalize_scene":
		return a.finalize(sc, m)
	}
	fail(400, "invalid_tool_action")
	return nil
}

// Check the whole proposal before any writes (including location creation).
// The per-owner transaction lock also covers checking a prior review against
// the current candidate IDs and versions. Permit the AI to add specifications.
func (a *service) reviewItems(items []any, reviewed string) obj {
	names := make([]string, len(items))
	positions := map[string][]int{}
	for i, v := range items {
		name := strings.TrimSpace(str(object(v), "name"))
		require(name != "")
		names[i] = name
		positions[name] = append(positions[name], i+1)
	}
	candidates := map[string][]obj{}
	for _, row := range a.rows("items", "AND name = ANY($2::text[])", names) {
		name := str(row, "name")
		candidate := obj{}
		for _, field := range []string{"id", "version", "brand", "model", "size_hint", "tags", "quantity", "status"} {
			candidate[field] = row[field]
		}
		candidates[name] = append(candidates[name], candidate)
	}
	duplicates := []obj{}
	for i, name := range names {
		numbers := positions[name]
		if numbers[0] == i+1 && (len(numbers) > 1 || len(candidates[name]) > 0) {
			duplicates = append(duplicates, obj{"name": name, "input_numbers": numbers, "existing": candidates[name]})
		}
	}
	if len(duplicates) > 0 || reviewed != "" {
		review := fmt.Sprintf("%x", digest(string(encode([]any{a.OwnerID, names, duplicates}))))
		if review != reviewed {
			return obj{"count": 0, "possible_duplicates": duplicates, "duplicate_review": review,
				"message": "未写入。请先问用户：是同一件（不新增）、数量加一（用 ID 和 expected_version 更新 quantity），还是另一件（补充品牌、型号或颜色、用途标签，确认后携带 duplicate_review 另建）？候选变化时请重新核对。"}
		}
	}
	return a.createItems(items)
}
