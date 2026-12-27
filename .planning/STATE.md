---
gsd_state_version: "1.0"
milestone: v2.0
milestone_name: 物品资产清单
status: complete
last_updated: 2026-12-23
last_activity: 2026-12-23
last_activity_desc: "261223-uje：连续上传确认不再触发单机误分叉，固定时序和同步回归通过"
state_head: 84ca41322e3c30e2c6bb1dc0c50d08042539eb9a
progress:
  total_phases: 2
  completed_phases: 2
  total_plans: 3
  completed_plans: 3
  percent: 100
---

# Project State

## Project Reference

[项目](PROJECT.md) · [路线图](ROADMAP.md) · [v1.2 归档](MILESTONES.md)

**Core value:** 让用户快速创建和管理分层清单，在需要时逐一确认，防止遗漏。

## Quick Tasks Completed

| # | Description | Date | Commit | Status | Directory |
|---|-------------|------|--------|--------|-----------|
| 261221-lgk | 搬家装箱、筛选、离线阶段与同名核对 | 2026-12-21 | 3af9cb5 | 自动验证通过，待模拟器复核 | [261221-lgk-moving-flow](./quick/261221-lgk-moving-flow/) |
| 261221-msx | 可靠规格与计量单位合并核对 | 2026-12-21 | f2f95d1 | 回归通过 | [261221-msx-merge-identity](./quick/261221-msx-merge-identity/) |
| 261221-mqy | 搬家核对、写回与同步冲突 | 2026-12-21 | 524de00 | 回归通过 | [261221-mqy-moving-followup](./quick/261221-mqy-moving-followup/) |
| 261221-o0i | 搬家写回与冲突复核 | 2026-12-21 | 7c9063d | 自动验证通过，待评审 | [261221-o0i-moving-writeback-review](./quick/261221-o0i-moving-writeback-review/) |
| 261221-2o3 | Sanitize repository history and prepare public GitHub publication | 2026-12-21 | 01afcbe | passed | [261221-2o3-sanitize-repository-history-and-prepare-](./quick/261221-2o3-sanitize-repository-history-and-prepare-/) |
| 261222-10q | 原清单内搬家与批量编辑 | 2026-12-22 | 2f00318 | 自动测试及模拟器通过 | [261222-10q-inline-move](./quick/261222-10q-inline-move/) |
| 261222-dbm | 黄色清单与原位连续输入 | 2026-12-22 | 84d20ca | 自动测试和模拟器流程通过，软键盘待真机验证 | [261222-dbm-yellow-skin](./quick/261222-dbm-yellow-skin/) |
| 261223-2cj | 离线版预检和兼容性修复 | 2026-12-23 | 038807d | 回归通过，待真机复核 | [261223-2cj-qingdan-release](./quick/261223-2cj-qingdan-release/) |
| 261223-32w | 离线版 1.1.0 | 2026-12-23 | 本提交 | 版本统一与回归通过 | [261223-32w-qingdan-110](./quick/261223-32w-qingdan-110/) |
| 261223-36b | 1.1.1 勾选时轻震 | 2026-12-23 | 本提交 | 回归通过，触感待真机验证 | [261223-36b-qingdan-check-haptics](./quick/261223-36b-qingdan-check-haptics/) |
| 261223-lo3 | 1.1.2 推荐小程序与朋友圈单页 | 2026-12-23 | 本提交 | 回归与开发者工具编译通过，待真机验证 | [261223-lo3-recommend-qingdan](./quick/261223-lo3-recommend-qingdan/) |
| 261223-nus | 可选登录、清单同步与好友副本 | 2026-12-23 | ab0cc96 | 回归、恢复和开发者工具模拟通过，待联调 | [261223-nus-qingdan-hubu-sync](./quick/261223-nus-qingdan-hubu-sync/) |
| 261223-p5o | 版本同步重写和分享复核 | 2026-12-23 | 3521008 | 回归、恢复和开发者工具模拟通过，待复审 | [261223-p5o-qingdan-sync-review](./quick/261223-p5o-qingdan-sync-review/) |
| 261223-q07 | 绑定所见原稿、账号代次与回退兼容 | 2026-12-23 | 2c34e41 | 两组随机测试和开发者工具模拟通过，待复审 | [261223-q07-qingdan-seen-revision](./quick/261223-q07-qingdan-seen-revision/) |
| 261223-uje | 连续上传确认沿用本地原稿标记 | 2026-12-23 | 52d6a93 | Node 9 套和同步 55 项通过，待复审 | [261223-uje-local-draft-identity](./quick/261223-uje-local-draft-identity/) |
| 261227-ppu | 清单发给好友后的返回反馈 | 2026-12-27 | 本提交 | 回归和模拟器显示通过，原生选人待验证 | [261227-ppu-checklist-friend-share-return-feedback](./quick/261227-ppu-checklist-friend-share-return-feedback/) |

261221-1xm — 方案与约束更新。

261221-2mh — 私有方案留在本地，核对本分支新增内容。

261221-hhx — 整合 v1.2 归档与 v2.0 已合并的本机验收记录。

## Current Position

v1.2 已归档（7 阶段、17 份计划）。当前进度统计为 v2.0（2 阶段、3 份计划）：P1、P2 已通过本机联调，2026-12-21 随 PR #1 合入 master（84ca413），未部署。

### Pending Todos / Operator Next Steps

v1.2 的待办已归档。下一步核实小程序权限和测试环境，验收微信开发者工具交互及真机离线同步。独立运行配置另行评审。

## Phase History

| Phase | Name | Plans | Status | Completed |
|-------|------|-------|--------|-----------|
| 1 | Setup + Auth | 2/2 | Complete | 2026-05-04 |
| 2 | Core Checklist | 3/3 | Complete | 2026-05-05 |
| 3 | Organization | 3/3 | Complete | 2026-05-07 |
| 4 | Data Portability | 2/2 | Complete | 2026-05-07 |
| 5 | 纸与像素 UI Redesign | 5/5 | Complete | 2026-05-11 |
| 5.1 | iOS CSV Export Fix | 1/1 | Complete | 2026-05-21 |
| 6 | Visibility + Bulk Actions | 1/1 | Complete | 2026-05-21 |
| 7 | Asset API and MCP | 1/1 | Complete | 2026-12-21 |
| 8 | Offline moving | 2/2 | Complete | 2026-12-21 |

## Accumulated Context

### Decisions

- [v2.0]: 本机 Go 服务支持 AI 和同步；小程序离线优先。PAT 仅驻内存，通用清单由用户选择是否备份上传。
- [Init, v1.2 only]: Pure frontend, no backend — wx.setStorage + CSV export for backup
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

### 本机验收记录

- 261221-dqo — 数据流程回归：小程序与本机服务验证通过。
- 261221-eh3 — 搬家流程连续性本机验收通过。
- 261221-f0w — 搬家操作确认与离线队列本机验收通过。
- 261221-fna — 搬家选箱与房间写回本机验收通过。
- 261221-e2i — 独立本机运行与恢复演练通过。
