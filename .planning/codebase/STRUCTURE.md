# Codebase Structure

**Analysis Date:** 2026-05-21

## Directory Layout

```
todo/
├── app.js                  # App entry, globalData (userInfo, loginReady Promise)
├── app.json                # Page routes, tabBar config, window settings
├── app.wxss                # Qingdan Design tokens (CSS custom properties), global page styles
├── pages/                  # Page modules (5 pages, each with .js .wxml .wxss .json)
│   ├── index/              # Home tab: checklist list, category tabs, search, FAB
│   │   ├── index.js        # ~783 lines: CRUD, search, pin, drag reorder, completed toggle
│   │   ├── index.wxml      # ~281 lines: header, tabs, cards, dialogs, search overlay, WXS module
│   │   ├── index.wxss      # ~548 lines: card layout, FAB, overlays, progress rings
│   │   └── index.json      # navigationStyle: custom, usingComponents: {}
│   ├── detail/             # Checklist detail: tree view, item management, CSV export
│   │   ├── detail.js       # ~432 lines: toggle/collapse/delete, parent state, export
│   │   ├── detail.wxml     # ~87 lines: header, tree, bottom input, edit dialog
│   │   ├── detail.wxss     # ~262 lines: tree layout, modal, bottom input bar
│   │   └── detail.json     # navigationStyle: custom, using tree-item component
│   ├── login/              # Avatar + nickname collection login flow
│   │   ├── login.js        # ~47 lines: avatar choose, nickname input, login
│   │   ├── login.wxml      # ~29 lines: branding, avatar button, nickname input
│   │   ├── login.wxss      # Login page styles
│   │   └── login.json      # navigationBarTitleText: "登录"
│   ├── mine/               # Profile tab: settings, CSV import, clear login
│   │   ├── mine.js         # ~129 lines: CSV import, clear login, avatar color
│   │   ├── mine.wxml       # ~35 lines: profile header, settings list
│   │   ├── mine.wxss       # Mine page styles
│   │   └── mine.json       # navigationBarTitleText: "我的"
│   └── category-manage/    # Category management: rename, delete, cascade
│       ├── category-manage.js  # ~100 lines: load/rename/delete categories
│       ├── category-manage.wxml # ~25 lines: category list with actions
│       ├── category-manage.wxss # Category management styles
│       └── category-manage.json # navigationBarTitleText: "管理分类"
├── components/             # Custom components
│   └── tree-item/          # Recursive tree node component
│       ├── tree-item.js    # ~54 lines: toggle/collapse/delete, event bubbling
│       ├── tree-item.wxml  # ~28 lines: checkbox, label, recursive child
│       ├── tree-item.wxss  # Tree item styles
│       └── tree-item.json  # component: true, usingComponents: {tree-item-child: "./tree-item"}
├── utils/                  # Pure utility functions
│   ├── uuid.js             # UUID v4 generation (8 lines)
│   ├── search.js           # Recursive checklist search (41 lines)
│   └── csv.js              # CSV export/import with hierarchy preservation (255 lines)
├── static/                 # Static assets
│   ├── icons/              # SVG icons (24 files: plus, search, check, pin, chevron, etc.)
│   ├── default-avatar.png  # Default avatar image
│   ├── logo-mark.svg       # App logo mark
│   ├── tab-home.png        # TabBar home icon
│   ├── tab-home-active.png # TabBar home active icon
│   ├── tab-mine.png        # TabBar mine icon
│   └── tab-mine-active.png # TabBar mine active icon
├── miniprogram_npm/        # Third-party npm packages (TDesign UI)
│   └── tdesign-miniprogram/ # TDesign Mini Program component library
├── .planning/              # GSD planning artifacts
│   ├── config.json         # GSD workflow configuration
│   ├── PROJECT.md          # Project overview
│   ├── REQUIREMENTS.md     # Requirements document
│   ├── ROADMAP.md          # Roadmap
│   ├── STATE.md            # Current state
│   ├── codebase/           # Codebase analysis documents (this directory)
│   ├── notes/              # Planning notes (e.g., storage-decision.md)
│   ├── phases/             # Phase-by-phase planning
│   │   ├── 01-setup-auth/  # Phase 1: Setup + Authentication
│   │   ├── 02-core-checklist/ # Phase 2: Core Checklist
│   │   ├── 03-organization/   # Phase 3: Organization (categories, pin)
│   │   ├── 04-data-portability/ # Phase 4: Data Portability (CSV)
│   │   └── 05-ui-redesign/    # Phase 5: UI Redesign (Qingdan Design System)
│   ├── research/           # Research documents
│   ├── seeds/              # Seed data templates
│   └── todos/              # Pending/future work
├── docs/                   # Documentation
│   ├── architecture/       # Architecture docs
│   └── design-system/      # Qingdan Design System handoff files
├── specs/                  # Feature specifications
│   └── 001-hierarchical-todo/
├── test/                   # Test directory (currently minimal)
├── qingdan-design-system/  # Design system project files
│   └── project/            # Project configuration
├── .claude/                # Claude AI configuration
│   ├── commands/           # GSD command definitions
│   └── worktrees/          # Worktree configurations
├── .specify/               # Specify configuration
│   ├── memory/             # Memory files
│   ├── scripts/            # Scripts
│   └── templates/          # Templates
└── .worktrees/             # Git worktrees for feature branches
```

## Directory Purposes

**`pages/`:**
- Purpose: All page-level code (each page is a directory with 4 files)
- Contains: `.js` (logic), `.wxml` (template), `.wxss` (styles), `.json` (config)
- Key files: `pages/index/index.js` (main checklist list), `pages/detail/detail.js` (tree view), `pages/mine/mine.js` (profile)
- Note: Each page follows WeChat Mini Program standard 4-file structure

**`components/`:**
- Purpose: Custom reusable components
- Contains: `tree-item/` — recursive component for rendering hierarchical tree nodes
- Key files: `components/tree-item/tree-item.wxml` (self-referential via `tree-item-child` alias)
- Self-reference pattern: `tree-item.json` declares `tree-item-child` pointing to `./tree-item`

**`utils/`:**
- Purpose: Pure utility functions with no side effects
- Contains: `uuid.js` (ID generation), `search.js` (recursive search), `csv.js` (import/export)
- Key files: `utils/csv.js` (both export and import, handles indent-based hierarchy, 255 lines)
- Export pattern: `module.exports = { functionName }`

**`static/`:**
- Purpose: Static assets (images, icons)
- Contains: TabBar icons (PNG), SVG icons (24 files), default avatar, logo
- Key files: `static/icons/` (24 SVG icons: plus, search, check, pin, chevron-left, chevron-right, grip-vertical, file-text, x)
- Usage: `<image src="/static/icons/icon-name.svg" class="icon-svg" />`

**`app.wxss`:**
- Purpose: Qingdan Design System CSS custom properties (design tokens)
- Contains: Color palette, typography scale, spacing scale, shadows, motion
- Key sections: `--paper` (cream background), `--accent` (terracotta CTA), `--done` (sage completion), `--fs-*` (font sizes)
- Usage: Pages import via WeChat runtime, use `var(--token-name)` in their `.wxss` files

**`.planning/`:**
- Purpose: GSD workflow planning artifacts
- Contains: Phase plans, research notes, requirements, state tracking
- Structure: Sequential phases (01-05), each with PLAN, SUMMARY, CONTEXT files
- Key files: `.planning/codebase/` (this directory — 8 analysis documents)

**`miniprogram_npm/`:**
- Purpose: Third-party npm dependencies (WeChat Mini Program compatible)
- Contains: TDesign Mini Program component library (full component set)
- Note: Currently installed but not actively used — app uses custom components

**`docs/`:**
- Purpose: Project documentation
- Contains: Architecture docs, Qingdan Design System handoff files from Figma

## Key File Locations

**Entry Points:**
- `app.js`: Application bootstrap, sets up `loginReady` Promise, globalData
- `app.json`: Page route registration (5 pages), tabBar config (index + mine)
- `app.wxss`: Qingdan Design token definitions (CSS custom properties)

**Configuration:**
- `app.json`: WeChat Mini Program config — pages, window, tabBar, style version
- `pages/*/page.json`: Per-page navigation and component registration
- `components/tree-item/tree-item.json`: Component declaration + self-reference alias

**Core Logic:**
- `pages/index/index.js`: Main page logic — CRUD, categories, search, pin, drag reorder, completed toggle (~783 lines)
- `pages/detail/detail.js`: Detail page — tree operations, CSV export, check all/reset (~432 lines)
- `components/tree-item/tree-item.js`: Recursive tree component — event bubbling (~54 lines)
- `pages/mine/mine.js`: Profile page — CSV import, clear login (~129 lines)

**Data Utilities:**
- `utils/uuid.js`: UUID v4 generation
- `utils/search.js`: Recursive checklist and item search (`searchChecklists`, `matchItems`)
- `utils/csv.js`: CSV export/import with indent-based hierarchy preservation

**WXS Module (Embedded):**
- `pages/index/index.wxml:3-45`: Drag-and-drop visual feedback (onTouchStart, onTouchMove, onTouchEnd)
- Note: Currently embedded inline, recommend extracting to `utils/drag.wxs`

**Testing:**
- `test/`: Directory exists but appears minimal
- No test configuration files detected (no jest.config, vitest.config, etc.)

## Naming Conventions

**Files:**
- Page files: `page-name/page-name.{js,wxml,wxss,json}` (kebab-case directory + basename)
- Component files: `component-name/component-name.{js,wxml,wxss,json}` (kebab-case)
- Utility files: `utility-name.js` (kebab-case)
- Static assets: `icon-name.svg`, `tab-name.png` (kebab-case)

**Functions:**
- Event handlers: `onActionName` (camelCase, `on` prefix) — bound to UI events
- Private methods: `_methodName` (camelCase, `_` prefix) — internal helpers
- Examples: `onChecklistTap`, `_saveChecklists`, `_computeProgress`, `_loadChecklists`

**Variables:**
- Page data: camelCase (`newChecklistTitle`, `filteredChecklists`, `activeCategoryId`)
- Computed/enriched fields: underscore prefix (`_percent`, `_checked`, `_total`, `_formattedTime`)
- Storage keys: camelCase strings (`'checklists'`, `'categories'`, `'userInfo'`, `'showCompletedChecklists'`)

**CSS Classes:**
- BEM-inspired: `checklist-card`, `card-title`, `card-meta-row`
- Design system prefix: `qd-` (e.g., `qd-body`, `qd-title`, `qd-done` — defined but usage varies)
- Component classes: `tree-item`, `tree-row`, `tree-children`
- Section classes: `pinned-section`, `normal-section`

**Data Model:**
- IDs: UUID v4 format (`xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`)
- Timestamps: Unix milliseconds (`Date.now()`)
- Boolean flags: camelCase (`checked`, `collapsed`, `pinned`, `indeterminate`)
- Category ID: string (`'default'` or UUID)

## Where to Add New Code

**New Page:**
- Create directory: `pages/page-name/` with 4 files: `page-name.js`, `page-name.wxml`, `page-name.wxss`, `page-name.json`
- Register route in `app.json` → `pages` array
- Navigation: use `wx.navigateTo()` (push) or `wx.switchTab()` (tab switch)

**New Component:**
- Create directory: `components/component-name/` with 4 files
- In `.json` file: set `"component": true`
- Register in consuming page's `.json` → `usingComponents`

**New Utility:**
- Add to `utils/utility-name.js`
- Export via `module.exports = { functionName }`
- Import via `const { functionName } = require('../../utils/utility-name')`

**New WXS Module:**
- Create file: `utils/module-name.wxs`
- Import in WXML: `<wxs src="../../utils/module-name.wxs" module="moduleName" />`

**New Icon:**
- Add SVG to `static/icons/icon-name.svg`
- Reference in WXML: `<image src="/static/icons/icon-name.svg" class="icon-svg" />`

**New CSS Variable/Token:**
- Add to `app.wxss` under appropriate section (color, type, spacing, etc.)
- Use via `var(--token-name)` in page/component `.wxss` files

**New Storage Key:**
- Use camelCase key name
- Read via `wx.getStorageSync('keyName')`
- Write via `wx.setStorageSync('keyName', value)`

**Planning Artifacts:**
- Phase plans: `.planning/phases/XX-slug/XX-NN-PLAN.md`
- Research: `.planning/research/`
- Notes: `.planning/notes/`
- Pending work: `.planning/todos/pending/`

## Special Directories

**`.planning/`:**
- Purpose: GSD (Generate, Structure, Deliver) workflow artifacts
- Generated: Partially (auto-generated by GSD commands)
- Committed: Yes — part of the repository
- Phases follow naming: `01-setup-auth`, `02-core-checklist`, etc.
- Each phase contains: PLAN, SUMMARY, CONTEXT, QUESTIONS, RESEARCH files

**`miniprogram_npm/tdesign-miniprogram/`:**
- Purpose: TDesign Mini Program UI component library
- Generated: Yes — via `npm install` + WeChat DevTools build
- Committed: Yes (vendor directory)
- Status: Installed but not actively used — app uses custom components

**`docs/design-system/qingdan-design-system/`:**
- Purpose: Qingdan Design System handoff files from Figma
- Contains: UI kits, icons, preview data for WeChat Mini Program
- Status: Design system defined in `app.wxss`

**`.worktrees/`:**
- Purpose: Git worktrees for parallel feature development
- Contains: Separate working directories for feature branches
- Example: `.worktrees/feature-ui-refactor/`

**`qingdan-design-system/`:**
- Purpose: Design system project configuration
- Contains: Project files, exports
- Status: Design tokens implemented in `app.wxss`

---

*Structure analysis: 2026-05-21*