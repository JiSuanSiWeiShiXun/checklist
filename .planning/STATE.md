---
gsd_state_version: "1.0"
milestone: v2.0
milestone_name: 物品资产清单
status: complete
last_updated: 2026-12-21
last_activity: 2026-12-21
last_activity_desc: P1 and P2 local integration verified
progress:
  total_phases: 2
  completed_phases: 2
---

# Project State

## Quick Tasks Completed

| # | Description | Date | Commit | Status | Directory |
|---|-------------|------|--------|--------|-----------|
| 261221-2o3 | Sanitize repository history and prepare public GitHub publication | 2026-12-21 | 3add077 | passed | [261221-2o3-sanitize-repository-history-and-prepare-](./quick/261221-2o3-sanitize-repository-history-and-prepare-/) |

261221-1xm — 方案与约束更新。

261221-2mh — 私有方案留在本地，核对本分支新增内容。

## Current Position

Phase: 8 (P2) — 2/2 完成；新基线上 P1、P2 回归和本机联调通过。微信开发者工具交互与真机未验收。

## Phase History

| Phase | Name | Plans | Status | Completed |
|-------|------|-------|--------|-----------|
| 1 | Setup + Auth | 2/2 | Complete | 2026-05-04 |
| 2 | Core Checklist | 3/3 | Complete | 2026-05-05 |
| 3 | Organization | 3/3 | Complete | 2026-05-07 |
| 4 | Data Portability | 2/2 | Complete | 2026-05-07 |
| 5 | UI Redesign | 5/5 | Complete | 2026-05-20 |
| 7 | Asset API and MCP | 1/1 | Complete | 2026-12-21 |
| 8 | Offline moving | 2/2 | Complete | 2026-12-21 |

## Accumulated Context

### Decisions

- [v2.0]: 本机 Go 服务支持 AI 和同步；小程序离线优先。PAT 仅驻内存，通用清单由用户选择是否备份上传。
- [Init]: Pure frontend, no backend — wx.setStorage + CSV export for backup
- [Init]: Custom categories (user-defined), not system presets
- [Init]: Default sort by modified time, support drag + multi-pin
- [Phase 1]: TDesign Miniprogram as UI component library
- [Phase 1]: Test AppID (测试号) for development
- [Phase 1]: chooseAvatar + nickname input for login (getUserProfile deprecated)
- [Phase 2]: Tree structure (items.children[]) for nested items
- [Phase 2]: Recursive component via self-referencing tree-item
- [Phase 2]: UUID via Math.random()
- [Phase 2]: Bottom fixed input for adding items
- [Phase 2]: Long-press delete with wx.showModal confirmation
- [Phase 2]: t-checkbox indeterminate for 3-state parent checkboxes
- [Phase 03-organization]: Used modal dialog for category creation (wx.showModal not available for editable input, used custom modal overlay)
- [Phase 03-organization]: Category picker uses overlay dialog pattern consistent with create/edit dialogs
- [Phase 03-organization]: Default category (id='default') is hard-blocked from deletion with hidden delete button
- [Phase 03-organization]: Search operates on full checklists array (all categories), not filtered by active category — matches 'search works across all categories' requirement
- [Phase 03-organization]: Used indexOf() instead of includes() for broader WeChat Mini Program JS compatibility in string matching
- [Phase 04-data-portability]: CSV export uses indent-based hierarchy encoding with depth-first traversal
- [Phase 04-data-portability]: Detail page export button wrapped in header-actions-group for proper flex layout
- [Phase 04-data-portability]: Export accessible from both detail page and homepage long-press menu
- [Phase 04-data-portability]: CSV import utility inlined generateUUID for self-containment (mine page uses separate import from utils/uuid.js)
- [Phase 04-data-portability]: Mine page import button placed above settings cells for visibility
- [Phase 05-ui-redesign]: Global design tokens injected into app.wxss (05-01) — all pages use var(--paper) background, var(--ink) text, var(--accent) CTAs
- [Phase 05-ui-redesign]: Home page index.wxss fully converted to design tokens; index.wxml emoji replaced with Lucide SVG icons (05-02)
- [Phase 05-ui-redesign]: All toast/modal messages use Qīngdān voice; emoji swept from chrome; TDesign npm dependency removed (05-05)
- [Phase 05-ui-redesign-verified]: Modal buttons fixed, search layout adjusted, category active state enhanced, duplicate category check added
- 261221-dqo — 数据流程回归：小程序与本机服务验证通过。
- 261221-eh3 — 搬家流程连续性本机验收通过。
- 261221-f0w — 搬家操作确认与离线队列本机验收通过。
- 261221-fna — 搬家选箱与房间写回本机验收通过。
- 261221-e2i — 独立本机运行与恢复演练通过。
