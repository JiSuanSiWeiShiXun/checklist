<!-- refreshed: 2026-05-11 -->
# Architecture

**Analysis Date:** 2026-05-11

## System Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                         WeChat Mini Program Shell                        │
│                         app.js / app.json / app.wxss                      │
├───────────────────────┬───────────────────────┬─────────────────────────┤
│   TabBar Pages         │   Non-Tab Pages        │   Custom Component      │
│                       │                        │                         │
│  pages/index/index    │  pages/detail/detail   │  components/tree-item   │
│  pages/mine/mine      │  pages/login/login     │    /tree-item.js        │
│                       │  pages/category-manage │    /tree-item.wxml      │
│                       │    /category-manage    │    /tree-item.json      │
├───────────────────────┴───────────────────────┴─────────────────────────┤
│                          Utility Layer                                   │
│            utils/uuid.js  utils/search.js  utils/csv.js                  │
├─────────────────────────────────────────────────────────────────────────┤
│                          Storage Layer (wx.Storage)                      │
│       checklists[]  │  categories[]  │  userInfo  │  phase3_migrated     │
└─────────────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| App | Global state, login promise, user info initialization | `app.js` |
| Index Page | Checklist CRUD, category tabs, search, pin/drag reorder, FAB create | `pages/index/index.js` |
| Detail Page | Tree view, item toggle/collapse/delete, CSV export, checklist edit dialog | `pages/detail/detail.js` |
| Login Page | WeChat avatar/nickname collection, OAuth flow | `pages/login/login.js` |
| Mine Page | Profile display, CSV import, clear login, about info | `pages/mine/mine.js` |
| Category Manage | Category rename/delete, cascade delete to default | `pages/category-manage/category-manage.js` |
| Tree Item | Recursive tree node rendering, checkbox, collapse, delete confirmation | `components/tree-item/tree-item.js` |

## Pattern Overview

**Overall:** Page-per-feature with wx.Storage persistence, custom recursive component for tree data.

**Key Characteristics:**
- No global state management library — relies on `wx.getStorageSync`/`wx.setStorageSync`
- Page-level data ownership — each page loads its own data from storage
- Event bubbling via `triggerEvent` for component-to-page communication
- `app.globalData.userInfo` + `app.loginReady` Promise for auth gating
- Design tokens defined in `app.wxss` as CSS custom properties (`--paper`, `--accent`, etc.)

## Layers

**App Layer:**
- Purpose: Application bootstrap, global login state, design tokens
- Location: `app.js`, `app.json`, `app.wxss`
- Contains: `globalData` (userInfo, loginReady Promise), `onLaunch` lifecycle
- Depends on: `wx.getStorageSync('userInfo')`
- Used by: All pages via `getApp()`

**Page Layer:**
- Purpose: Feature screens with local state and UI logic
- Location: `pages/` directory (5 pages)
- Contains: Page lifecycle handlers, event handlers, private `_` prefixed methods
- Depends on: `utils/`, `wx.*` APIs, `app.globalData`
- Used by: WeChat runtime

**Component Layer:**
- Purpose: Reusable tree node rendering with recursive children
- Location: `components/tree-item/`
- Contains: `properties` (node, depth), `methods` (onToggle, onCollapse, onDelete)
- Depends on: Self-reference via `tree-item-child`
- Used by: `pages/detail/detail.wxml`

**Utility Layer:**
- Purpose: Pure functions for ID generation, search, CSV import/export
- Location: `utils/` directory
- Contains: `generateUUID()`, `searchChecklists()`, `exportChecklistToCSV()`, `importCSVToChecklist()`
- Depends on: None (pure functions)
- Used by: `pages/index/`, `pages/detail/`, `pages/mine/`

## Data Flow

### Primary Request Path — Create and View Checklist

1. User taps FAB on index page (`pages/index/index.wxml:139`)
2. Create dialog opens, user enters title/description/category
3. `onConfirmCreate()` generates UUID via `utils/uuid.js`, creates checklist object
4. `_saveChecklists()` persists to `wx.setStorageSync('checklists', ...)` and reloads
5. User taps checklist card → `wx.navigateTo({ url: '/pages/detail/detail?id=...' })`
6. Detail page `onLoad()` reads `wx.getStorageSync('checklists')` and finds checklist by id
7. Tree items rendered via `<tree-item>` recursive component

### Item Toggle Flow

1. User taps checkbox in tree-item (`components/tree-item/tree-item.wxml:8`)
2. `onToggle()` fires `triggerEvent('toggle', { id })` to detail page
3. `onToggleItem()` in detail page toggles `checked` state recursively
4. `_computeParentState()` recalculates parent indeterminate/checked states
5. `_saveChecklist()` persists to storage and re-renders

### Category Filter Flow

1. User taps category tab on index page
2. `onTabTap()` sets `activeCategoryId`
3. `_loadChecklists()` filters checklists by category, computes progress, splits pinned/normal

### Auth Gating Flow

1. `App.onLaunch()` creates `loginReady` Promise checking `wx.getStorageSync('userInfo')`
2. Index page `onLoad()` awaits `app.loginReady`
3. If not logged in, redirects to login page (handled in mine page `onLoad()`)
4. Login page collects avatar/nickname, stores to `wx.setStorageSync('userInfo')` and `app.globalData.userInfo`
5. Redirects to index page via `wx.switchTab`

**State Management:**
- All persistent state stored via `wx.getStorageSync`/`wx.setStorageSync`
- No external state management — each page owns its data
- Keys used: `checklists`, `categories`, `userInfo`, `phase3_migrated`
- Checklists are enriched at load time with computed fields: `_percent`, `_checked`, `_total`, `_formattedTime`, `_categoryName`, `pinned`

## Key Abstractions

**Checklist:**
- Purpose: Core data model representing a named checklist with hierarchical items
- Shape: `{ id, title, description, items: [TreeNode], createdAt, updatedAt, categoryId, pinned }`
- Location: Stored in `wx.Storage` under `'checklists'` key

**TreeNode:**
- Purpose: Recursive tree node for hierarchical checklist items
- Shape: `{ id, title, checked, indeterminate, children: [TreeNode], collapsed }`
- Examples: `components/tree-item/tree-item.js` properties, `utils/csv.js` import/export

**Category:**
- Purpose: Grouping mechanism for checklists
- Shape: `{ id, name, createdAt }`
- Special: `'default'` category always exists, cannot be deleted

## Entry Points

**App Bootstrap:**
- Location: `app.js`
- Triggers: WeChat runtime launch
- Responsibilities: Initialize `loginReady` Promise from stored userInfo

**Index Page (Home Tab):**
- Location: `pages/index/index.js`
- Triggers: TabBar tap or login redirect
- Responsibilities: Checklist list, category tabs, search, create/edit/delete, pin/drag reorder

**Detail Page:**
- Location: `pages/detail/detail.js`
- Triggers: `wx.navigateTo` from index page with `?id=...`
- Responsibilities: Tree display, item toggle/collapse/delete, CSV export, checklist rename

**Login Page:**
- Location: `pages/login/login.js`
- Triggers: Auth guard redirect from mine page
- Responsibilities: Avatar/nickname collection, WeChat OAuth

**Mine Page (Profile Tab):**
- Location: `pages/mine/mine.js`
- Triggers: TabBar tap
- Responsibilities: Profile display, CSV import, clear login, settings

**Category Management:**
- Location: `pages/category-manage/category-manage.js`
- Triggers: "管理" button on index page tabs
- Responsibilities: Category rename/delete with cascade

## Architectural Constraints

- **Threading:** Single-threaded WeChat Mini Program JavaScript runtime. No Web Workers.
- **Global state:** `app.globalData` holds only `userInfo` and `loginReady` Promise. No other global mutable state. All other data loaded per-page from `wx.Storage`.
- **Circular imports:** None detected. Component self-references via `tree-item-child` in JSON config, not JS imports.
- **Offline-only:** No network requests. All data persisted locally via `wx.Storage` (10MB limit).
- **No backend:** Pure frontend application, zero server dependencies.

## Anti-Patterns

### Duplicated CSV Export Logic

**What happens:** The same CSV export code (file system write → `wx.saveFileToDisk` → temp cleanup) appears in both `pages/index/index.js:262-281` and `pages/detail/detail.js:466-486` with near-identical implementation.
**Why it's wrong:** Changes to the export flow must be made in two places. The `exportChecklistToCSV` function from `utils/csv.js` is reused, but the file system handling is duplicated.
**Do this instead:** Extract a shared `saveCSVToFile(csvContent, fileName)` utility into `utils/csv.js` or a new `utils/file.js`.

### In-Place Mutation of Storage Data

**What happens:** Detail page reads checklist from storage array, mutates it in place, then saves the entire array back (`pages/detail/detail.js:44`, `pages/detail/detail.js:104`).
**Why it's wrong:** If another page has a stale reference, race conditions can occur. The `_saveChecklist` method does `setData` after writing to storage, but the original checklist object is mutated directly.
**Do this instead:** Create a deep copy before mutation, or use immutable update patterns consistently.

### Category Name Resolution in WXML

**What happens:** `index.wxml:155` calls `_getCategoryName()` directly from the template: `{{_getCategoryName(newChecklistCategoryId)}}`.
**Why it's wrong:** WeChat Mini Programs do not support calling page methods from WXML templates. This will evaluate as undefined at runtime.
**Do this instead:** Compute the category name in JS and store it as a data property, or use a WXS module.

## Error Handling

**Strategy:** Toast-based user notification with modal confirmation for destructive actions.

**Patterns:**
- Validation failures: `wx.showToast({ title: '...', icon: 'none' })`
- Destructive actions: `wx.showModal` with confirm/cancel
- Import failures: Toast with `icon: 'error'`
- Storage errors: try/catch around `setStorageSync`, toast on failure

## Cross-Cutting Concerns

**Logging:** Minimal. Uses `console.warn` for temp file cleanup failures in CSV export. No structured logging.
**Validation:** Input trimming and empty checks before create/edit. File size guard (1MB) for CSV import. Character limit (20) for category names.
**Authentication:** WeChat OAuth via avatar/nickname collection. Gated by `app.loginReady` Promise. User info stored in `wx.Storage` and `app.globalData`.

---

*Architecture analysis: 2026-05-11*
