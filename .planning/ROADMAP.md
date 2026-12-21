# Roadmap: 微信小程序清单工具

## Overview

v2.0：为 AI 录入与跨端同步引入本机后端，保留离线优先。阶段 5.1/6 旧待办不阻塞本里程碑。

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Setup + Auth** - App scaffold and WeChat login
- [x] **Phase 2: Core Checklist** - Create, edit, nested items, check off
- [x] **Phase 3: Organization** - Categories, search, sort, pin (completed 2026-05-07)
- [x] **Phase 4: Data Portability** - CSV export/import for backup (completed 2026-05-07)
- [x] **Phase 5: 纸与像素 UI Redesign** — Replace TDesign/web style with Qingdan Design System
- [ ] **Phase 5.1: iOS CSV Export Fix** — Fix CSV export on iOS using openDocument as fallback (INSERTED)
- [ ] **Phase 6: Checklist Visibility + Bulk Actions** — Show/hide completed checklists, check-all and reset actions (INSERTED)

- [x] **Phase 7: Asset API and MCP (P1)** — 本机后端
- [x] **Phase 8: Offline moving (P2)** — 小程序

## Phase Details

### Phase 7: Asset API and MCP (P1)
**Goal:** 独立 Go、PG17、sqlc、goose、PAT、REST、Streamable HTTP MCP，除照片和身份平台外覆盖资产、场景、REST 和 AI 工具（见私有方案文档）。
**Success Criteria:** Compose 实跑；真实 PG 两账号隔离反例、审计、确认预览和三阶段端到端通过。

### Phase 8: Offline moving (P2)
**Depends on:** Phase 7
**Goal:** 本地仓储、保留 general、迁移、三阶段按箱勾选与离线重放。
**Success Criteria:** Node 回归及离线重放测试、与 P1 联调通过。

### Phase 1: Setup + Auth
**Goal**: User can open the mini program and log in with their WeChat identity
**Depends on**: Nothing (first phase)
**Requirements**: FR-001
**Success Criteria** (what must be TRUE):
  1. User opens mini program and sees a login screen with app branding
  2. User can authorize via WeChat native login and see their nickname + avatar displayed in the app
  3. User stays logged in across sessions (login state persists via wx.setStorage)
**Plans**: 2 plans

Plans:
- [x] 01-01: Initialize WeChat Mini Program project structure and login page UI
- [x] 01-02: Implement WeChat native authorization flow and persist user profile (nickname, avatar)

### Phase 2: Core Checklist
**Goal**: User can create checklists with nested items and check them off
**Depends on**: Phase 1
**Requirements**: FR-002, FR-003
**Success Criteria** (what must be TRUE):
  1. User can create, edit, and delete a checklist with title and optional description
  2. User can add items to a checklist and check/uncheck each item
  3. User can create nested groups within a checklist at arbitrary depth (e.g., living room > appliances > TV)
  4. User can collapse and expand nested groups to manage complexity
  5. User can see a list of all their checklists on the home screen
**Plans**: 3 plans

Plans:
- [x] 02-01: Checklist data model, UUID utility, home screen CRUD (create via dialog, card list, delete with confirmation), storage layer
- [x] 02-02: Recursive tree-item component, detail page scaffold, tree rendering with check/uncheck and 3-state parent checkboxes
- [x] 02-03: Bottom fixed input for adding items, long-press delete, all-complete banner
**UI hint**: yes

### Phase 3: Organization
**Goal**: User can find, sort, and prioritize their checklists efficiently
**Depends on**: Phase 2
**Requirements**: FR-004, FR-005, FR-006
**Success Criteria** (what must be TRUE):
  1. User can create custom categories and assign/move checklists between them
  2. New checklists automatically appear in "Default Category"
  3. User can search across checklist titles and item content and see matching results highlighted
  4. Checklists display sorted by most recently modified by default
  5. User can drag to reorder checklists and pin multiple checklists to the top with a visible pin indicator
**Plans**: 3 plans

Plans:
- [x] 03-01-PLAN.md — Custom category system with tabs, management page, and category picker in dialogs
- [x] 03-02-PLAN.md — Full-screen search overlay with recursive title/item matching
- [x] 03-03-PLAN.md — Sort by modified time, two-section pin layout, edit mode drag reorder, minimalist card redesign
**UI hint**: yes

### Phase 4: Data Portability
**Goal**: User can back up and restore their checklists via CSV files
**Depends on**: Phase 2
**Requirements**: FR-007, FR-008
**Success Criteria** (what must be TRUE):
  1. User can export a single checklist as a CSV file to their phone's file system via wx.saveFileToDisk
  2. User can import a previously exported CSV file and see the checklist restored with its structure intact
**Plans**: 2 plans

Plans:
- [x] 04-01: Implement CSV export with hierarchical structure encoding and wx.saveFileToDisk
- [x] 04-02: Implement CSV import parser that reconstructs checklist with nested items

### Phase 6: Checklist Visibility + Bulk Actions (INSERTED)
**Goal**: Add toggle to show/hide completed checklists and bulk actions to check-all and reset-all checklists
**Depends on**: Phase 3
**Requirements**: FR-009, FR-010
**Success Criteria** (what must be TRUE):
  1. Home page has a show/hide completed toggle placed alongside section headers (pinned/normal groups)
  2. Toggle state persists across sessions (via wx.setStorage)
  3. Detail page has "全部勾选" button to mark all items complete
  4. Detail page has "重置" button to reset all items to incomplete
  5. Search continues to find all checklists regardless of toggle state
**Mode**: mvp
**Plans**: 1 plan

Plans:
- [x] 06-01: Implement toggle, bulk actions, and persistence

### Phase 5.1: iOS CSV Export Fix (INSERTED)
**Goal**: Fix CSV export functionality on iOS devices where wx.saveFileToDisk is not supported
**Depends on**: Phase 4
**Requirements**: FR-007-iOS
**Success Criteria** (what must be TRUE):
  1. iOS users can export CSV via wx.openDocument fallback
  2. Android users continue using wx.saveFileToDisk as before
  3. Both platforms show appropriate success/error messages
**Mode**: mvp
**Plans**: 1 plan

Plans:
- [x] 05-01-01: Implement platform-specific CSV export with iOS fallback to openDocument

### Phase 5: 纸与像素 UI Redesign
**Goal**: Replace all page visuals with the Qingdan Design System — cream paper, terracotta accent, Lucide icons, Qīngdān voice
**Depends on**: Phase 2 (uses existing data model, tree structure, categories, CSV)
**Requirements**: TOKEN-01 to COPY-05 (37 requirements)
**Success Criteria** (what must be TRUE):
  1. All pages render on cream `#F8F4EC` background with PingFang SC font stack
  2. All emoji replaced with Lucide monoline SVG icons (1.5px stroke)
  3. FAB, buttons, checkboxes use terracotta `#D6492A` accent color
  4. Cards use white background + `--hairline` border + `--shadow-1` on cream paper
  5. Empty states show SVG icons (not emoji) with Qīngdān voice microcopy
  6. All UI chrome contains zero emoji (user-typed content emoji preserved)
  7. Checkbox component uses terracotta fill, 6px radius, inset shadow on checked state
  8. Login page shows brand mark "清单" + "把要做的事，列清楚。"
  9. Search overlay uses pill-shaped input on paper-deep background
  10. All transitions use 220ms standard easing
**Plans**: 5 plans

Plans:
- [x] 05-01: Global design tokens, font stack, color system, app.json config, SVG icon assets
- [x] 05-02: Home page — cream background, terracotta FAB, pill category chips, SVG card icons, section headers
- [x] 05-03: Detail page — MPHeader nav, custom checkbox, group cards, progress hairline, pill input
 - [x] 05-04: Login page + Mine page — brand mark, avatar letter fallback, settings rows, danger button
- [x] 05-05: Microcopy audit — replace all wxml/toast/empty-state copy with Qīngdān voice, remove emoji from chrome

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5 -> 5.1 -> 6 -> 7 -> 8

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Setup + Auth | 2/2 | Complete | 2026-05-04 |
| 2. Core Checklist | 3/3 | Complete | 2026-05-05 |
| 3. Organization | 3/3 | Complete    | 2026-05-07 |
| 4. Data Portability | 2/2 | Complete | 2026-05-07 |
| 6. Visibility + Bulk Actions | 1/1 | Complete | 2026-05-21 |
| 5.1. iOS CSV Export Fix | 1/1 | Complete | 2026-05-21 |
| 5. 纸与像素 UI Redesign | 5/5 | Complete    | 2026-05-11 |
| 7. Asset API and MCP | 1/1 | Complete | 2026-12-21 |
| 8. Offline moving | 2/2 | Complete | 2026-12-21 |
