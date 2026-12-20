<!-- refreshed: 2026-05-21 -->
# Architecture

**Analysis Date:** 2026-05-21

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
│   checklists[]  categories[]  userInfo  showCompletedChecklists          │
│   phase3_migrated                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| App | Global state, login promise, user info initialization | `app.js` |
| Index Page | Checklist CRUD, category tabs, search, pin/drag reorder, FAB create, completed toggle | `pages/index/index.js` |
| Detail Page | Tree view, item toggle/collapse/delete, CSV export, checklist edit dialog | `pages/detail/detail.js` |
| Login Page | WeChat avatar/nickname collection, login flow | `pages/login/login.js` |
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
- WXS module embedded in WXML for drag-and-drop visual feedback (`pages/index/index.wxml:3-45`)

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
- Depends on: Self-reference via `tree-item-child` alias in JSON config
- Used by: `pages/detail/detail.wxml`

**Utility Layer:**
- Purpose: Pure functions for ID generation, search, CSV import/export
- Location: `utils/` directory
- Contains: `generateUUID()`, `searchChecklists()`, `exportChecklistToCSV()`, `importCSVToChecklist()`
- Depends on: None (pure functions)
- Used by: `pages/index/`, `pages/detail/`, `pages/mine/`

## Data Flow

### Primary Request Path — Create and View Checklist

1. User taps FAB on index page (`pages/index/index.wxml:153`)
2. Create dialog opens, user enters title/description/category
3. `onConfirmCreate()` generates UUID via `utils/uuid.js`, creates checklist object (`pages/index/index.js:173-181`)
4. `_saveChecklists()` persists to `wx.setStorageSync('checklists', ...)` (`pages/index/index.js:347-349`)
5. User taps checklist card → `wx.navigateTo({ url: '/pages/detail/detail?id=...' })` (`pages/index/index.js:280`)
6. Detail page `onLoad()` reads `wx.getStorageSync('checklists')` and finds checklist by id (`pages/detail/detail.js:24-38`)
7. Tree items rendered via `<tree-item>` recursive component (`pages/detail/detail.wxml:43-52`)

### Item Toggle Flow

1. User taps checkbox in tree-item (`components/tree-item/tree-item.wxml:8`)
2. `onToggle()` fires `triggerEvent('toggle', { id })` to detail page (`components/tree-item/tree-item.js:14-18`)
3. `onToggleItem()` in detail page toggles `checked` state recursively (`pages/detail/detail.js:43-60`)
4. `_computeParentState()` recalculates parent indeterminate/checked states (`pages/detail/detail.js:173-211`)
5. `_saveChecklist()` persists to storage and re-renders (`pages/detail/detail.js:213-244`)

### Category Filter Flow

1. User taps category tab on index page (`pages/index/index.wxml:68`)
2. `onTabTap()` sets `activeCategoryId` (`pages/index/index.js:386-388`)
3. `_loadChecklists()` filters checklists by category, computes progress, splits pinned/normal (`pages/index/index.js:283-331`)

### Search Flow

1. User taps search icon, search overlay opens (`pages/index/index.wxml:237-279`)
2. `onSearchInput()` calls `searchChecklists(this.data.checklists, keyword)` (`pages/index/index.js:761-764`)
3. Results displayed in scroll-view (`pages/index/index.wxml:247-270`)
4. Tap result → navigate to detail page

### Auth Gating Flow

1. `App.onLaunch()` creates `loginReady` Promise checking `wx.getStorageSync('userInfo')` (`app.js:8-19`)
2. Mine page `onLoad()` checks login status, redirects to login page if not logged in (`pages/mine/mine.js:12-19`)
3. Login page collects avatar/nickname, stores to `wx.setStorageSync('userInfo')` and `app.globalData.userInfo` (`pages/login/login.js:31-37`)
4. Redirects to index page via `wx.redirectTo` (`pages/login/login.js:44`)

**State Management:**
- All persistent state stored via `wx.getStorageSync`/`wx.setStorageSync`
- No external state management — each page owns its data
- Keys used: `checklists`, `categories`, `userInfo`, `phase3_migrated`, `showCompletedChecklists`
- Checklists are enriched at load time with computed fields: `_percent`, `_checked`, `_total`, `_formattedTime`, `_categoryName`, `pinned`

## Key Abstractions

**Checklist:**
- Purpose: Core data model representing a named checklist with hierarchical items
- Shape: `{ id: string, title: string, description: string, items: TreeNode[], createdAt: number, updatedAt: number, categoryId: string, pinned: boolean }`
- Location: Stored in `wx.Storage` under `'checklists'` key
- Examples: Created in `pages/index/index.js:173-181`, loaded in `pages/index/index.js:284`

**TreeNode:**
- Purpose: Recursive tree node for hierarchical checklist items
- Shape: `{ id: string, title: string, checked: boolean, indeterminate: boolean, children: TreeNode[], collapsed: boolean }`
- Examples: `components/tree-item/tree-item.js` properties, `utils/csv.js` import/export, `pages/detail/detail.js:107-114`

**Category:**
- Purpose: Grouping mechanism for checklists
- Shape: `{ id: string, name: string, createdAt: number }`
- Special: `'default'` category always exists, cannot be deleted
- Examples: `pages/index/index.js:100-113`, `pages/category-manage/category-manage.js`

**UserInfo:**
- Purpose: User login state
- Shape: `{ avatarUrl: string, nickName: string }`
- Location: Stored in `wx.Storage` under `'userInfo'` key and `app.globalData.userInfo`

## Entry Points

**App Bootstrap:**
- Location: `app.js`
- Triggers: WeChat runtime launch
- Responsibilities: Initialize `loginReady` Promise from stored userInfo

**Index Page (Home Tab):**
- Location: `pages/index/index.js`
- Triggers: TabBar tap or login redirect
- Responsibilities: Checklist list, category tabs, search, create/edit/delete, pin/drag reorder, completed toggle

**Detail Page:**
- Location: `pages/detail/detail.js`
- Triggers: `wx.navigateTo` from index page with `?id=...`
- Responsibilities: Tree display, item toggle/collapse/delete, CSV export, checklist rename, check all/reset all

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
- **Circular imports:** None detected. Component self-references via `tree-item-child` alias in JSON config, not JS imports.
- **Offline-only:** No network requests. All data persisted locally via `wx.Storage` (10MB limit).
- **No backend:** Pure frontend application, zero server dependencies.
- **Storage limit:** 10MB total storage. Pure text checklists sufficient.
- **Platform differences:** iOS uses `wx.shareFileMessage` for CSV export; Android uses `wx.saveFileToDisk` (`pages/detail/detail.js:369-428`, `pages/index/index.js:551-611`).

## Anti-Patterns

### Duplicated CSV Export File Handling Logic

**What happens:** The same CSV export file handling code (write temp file → platform-specific save → temp cleanup) appears in both `pages/index/index.js:539-611` and `pages/detail/detail.js:358-428` with near-identical implementation.
**Why it's wrong:** Changes to the export flow must be made in two places. The `exportChecklistToCSV` function from `utils/csv.js` is reused, but the file system handling is duplicated.
**Do this instead:** Extract a shared `saveCSVToFile(csvContent, fileName)` utility into `utils/csv.js` or a new `utils/file.js` that handles platform differences centrally.

### In-Place Mutation of Storage Data

**What happens:** Detail page reads checklist from storage array, mutates it in place, then saves the entire array back (`pages/detail/detail.js:44-59`, `pages/detail/detail.js:213-243`).
**Why it's wrong:** If another page has a stale reference, race conditions can occur during concurrent navigation. The `_saveChecklist` method does `setData` after writing to storage, but the original checklist object is mutated directly.
**Do this instead:** Create a deep copy before mutation, or use immutable update patterns consistently. Replace direct mutation with spread operator updates.

### WXS Module Embedded in WXML

**What happens:** A 43-line WXS module for drag-and-drop handling is embedded directly in `pages/index/index.wxml:3-45` instead of in a separate `.wxs` file.
**Why it's wrong:** Makes the WXML template harder to read. WXS logic is not easily testable or reusable. Changes require modifying the template file.
**Do this instead:** Extract WXS module to `utils/drag.wxs` and import via `<wxs src="../../utils/drag.wxs" module="dragModule" />`.

## Error Handling

**Strategy:** Toast-based user notification with modal confirmation for destructive actions.

**Patterns:**
- Validation failures: `wx.showToast({ title: '...', icon: 'none' })`
- Destructive actions: `wx.showModal` with confirm/cancel (`pages/index/index.js:262-271`, `pages/detail/detail.js:29-37`)
- Import failures: Toast with `icon: 'error'` (`pages/mine/mine.js:113`)
- Storage errors: try/catch around `setStorageSync`, toast on failure (`pages/detail/detail.js:214-231`)
- CSV export fallback: Clipboard copy when platform save fails (`pages/detail/detail.js:380-395`)

## Cross-Cutting Concerns

**Logging:** Minimal. Uses `console.error` for storage/file failures, `console.warn` for temp file cleanup. No structured logging.
**Validation:** Input trimming and empty checks before create/edit. File size guard (1MB) for CSV import (`utils/csv.js:144`, `pages/mine/mine.js:91`). Character limit (20) for category names.
**Authentication:** Avatar/nickname based login. Gated by `app.loginReady` Promise. User info stored in `wx.Storage` and `app.globalData`. Guest mode supported on index page (`pages/index/index.js:53-60`).
**Design Tokens:** All colors, typography, spacing defined as CSS custom properties in `app.wxss:13-100`. Pages and components use `var(--token-name)` for consistent styling.

## Data Model Schemas

### Checklist Schema
```javascript
{
  id: string,           // UUID v4
  title: string,        // Display name
  description: string,  // Optional description
  items: TreeNode[],    // Hierarchical item tree
  createdAt: number,    // Unix milliseconds
  updatedAt: number,    // Unix milliseconds
  categoryId: string,   // Reference to category
  pinned: boolean       // Pin state for ordering
}
```

### TreeNode Schema
```javascript
{
  id: string,              // UUID v4
  title: string,           // Item text
  checked: boolean,        // Completion state
  indeterminate: boolean,  // Partial completion (parent nodes)
  children: TreeNode[],    // Nested child items
  collapsed: boolean       // Expand/collapse state
}
```

### Category Schema
```javascript
{
  id: string,        // 'default' or UUID v4
  name: string,      // Display name (max 20 chars)
  createdAt: number  // Unix milliseconds
}
```

---

*Architecture analysis: 2026-05-21*