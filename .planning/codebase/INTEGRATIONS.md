# External Integrations

**Analysis Date:** 2026-05-21

## WeChat Platform APIs Used

This project uses the WeChat Mini Program native API exclusively. There is no backend server — all data is local.

### Storage (Primary Data Layer)

**API:** `wx.getStorageSync`, `wx.setStorageSync`, `wx.removeStorageSync`

Used throughout all pages for local data persistence. No cloud storage or external database.

| Storage Key | Type | Location | Purpose |
|-------------|------|----------|---------|
| `userInfo` | Object | `app.js`, `pages/login/login.js`, `pages/mine/mine.js` | User profile (avatarUrl, nickName) |
| `checklists` | Array | `pages/index/index.js`, `pages/detail/detail.js`, `pages/mine/mine.js`, `pages/category-manage/category-manage.js` | All checklist data with hierarchical items |
| `categories` | Array | `pages/index/index.js`, `pages/category-manage/category-manage.js` | User-created category definitions |
| `showCompletedChecklists` | Boolean | `pages/index/index.js` | Toggle preference for showing/hiding completed checklists |
| `phase3_migrated` | Boolean | `pages/index/index.js` | Migration flag for checklist data schema upgrade |

### File System

**API:** `wx.getFileSystemManager()` -> `readFileSync()`, `writeFileSync()`, `unlinkSync()`

Used in three locations:
- `pages/index/index.js:472-485` — writes CSV export to temp file, saves to disk, cleans up
- `pages/detail/detail.js:267-281` — same pattern for individual checklist CSV export
- `pages/mine/mine.js:78` — reads imported CSV file from temp path

**API:** `wx.saveFileToDisk()` — triggers system save dialog for CSV export
**API:** `wx.chooseMessageFile()` — opens WeChat chat file picker for CSV import (restricted to `.csv` extension)

### Navigation

**APIs:** `wx.navigateTo`, `wx.navigateBack`, `wx.switchTab`, `wx.redirectTo`

| API | Usage |
|-----|-------|
| `wx.navigateTo` | `pages/index/index.js:239` -> detail page; `pages/index/index.js:373` -> category manage; `pages/index/index.js:644` -> detail from search |
| `wx.navigateBack` | `pages/detail/detail.js:229` -> back to index; `pages/category-manage/category-manage.js:97` -> back after delete |
| `wx.switchTab` | `pages/login/login.js:44` -> switch to home tab after login |
| `wx.redirectTo` | `pages/mine/mine.js:14` -> redirect to login if not authenticated |

### System Information

**API:** `wx.getSystemInfoSync()` — reads `statusBarHeight` for custom navigation bar positioning
- `pages/index/index.js:49`
- `pages/detail/detail.js:16`

### UI Dialogs

**API:** `wx.showToast()` — transient messages (success, error, none icon types)
**API:** `wx.showModal()` — confirm dialogs (delete checklist, delete category, clear login, delete item, rename category)
**API:** `wx.showActionSheet()` — long-press context menu on checklist cards (pin, export CSV, move to category, edit, delete)

### Login / Identity

**Approach:** Custom avatar + nickname login — **NOT** using `wx.login` or `wx.getUserProfile`

- `pages/login/login.wxml` uses `open-type="chooseAvatar"` button for WeChat-native avatar picker
- `type="nickname"` input for nickname entry
- User data stored locally via `wx.setStorageSync('userInfo', ...)`
- No server authentication, no OAuth tokens, no `wx.login` code exchange
- `app.js` initializes `loginReady` promise by reading `userInfo` from storage on launch

## Data Portability

### CSV Format

**Export:** `utils/csv.js` — `exportChecklistToCSV(checklist)`
- Columns: `type, indent, title, checked, createdAt, updatedAt, categoryId, pinned, collapsed, indeterminate`
- Hierarchical structure preserved via `indent` column (0-based depth)
- Proper CSV escaping for commas, quotes, and newlines (RFC 4180 compliant)
- UTF-8 encoding (no BOM)
- `type` field values: `checklist_title`, `checklist_desc`, `item`

**Import:** `utils/csv.js` — `importCSVToChecklist(csvString, existingNames)`
- Parses CSV with quote-aware field splitting
- Reconstructs tree structure from indent values using stack-based parent tracking
- Handles duplicate titles by appending `(N)` suffix
- File size guard: 1MB limit enforced in `pages/mine/mine.js:72`
- Source: WeChat chat message file picker (`wx.chooseMessageFile`)

**Data Flow:**
```
Export: checklist -> utils/csv.js -> temp file -> wx.saveFileToDisk -> user's phone
Import: WeChat chat -> wx.chooseMessageFile -> temp file -> utils/csv.js -> new checklist
```

## Third-Party SDKs

### TDesign Mini Program

- **Package:** `tdesign-miniprogram`
- **Status:** Available in `miniprogram_npm/` (built via npm pack process)
- **Available components:** ~80+ (action-sheet, button, dialog, drawer, popup, tabs, tree-select, etc.)
- **Currently used:** None of the TDesign components are imported in any page's `usingComponents`. The custom `tree-item` component (`components/tree-item/`) is used instead for the hierarchical checklist UI.

## Authentication & Identity

**Provider:** Local-only (no external auth provider)
- Login state stored in `wx.setStorageSync('userInfo')`
- `app.js` checks for valid `nickName` on launch to set `loginReady`
- `pages/mine/mine.js` redirects to `/pages/login/login` if `loginReady` resolves false
- No password, no email, no phone number collected
- Avatar stored as WeChat-local temporary URL (`chooseAvatar` returns a local path)

## External Services

**None.** This project has zero external API calls:
- No `wx.request` usage
- No `wx.downloadFile` / `wx.uploadFile`
- No cloud functions
- No analytics or tracking SDKs
- No crash reporting services

## Environment Configuration

**App Configuration (`app.json`):**
- TabBar: 2 tabs (首页 -> `pages/index/index`, 我的 -> `pages/mine/mine`)
- Window: navigation bar title "清单", white background, black text style
- Background color: `#F8F4EC` (warm cream matching design tokens)

**No `.env` files** — no environment variables needed for pure frontend app
**No API keys** — no external services to authenticate against

## Webhooks & Callbacks

**Incoming:** None
**Outgoing:** None

## WeChat Platform Constraints

| Constraint | Value | Notes |
|-----------|-------|-------|
| Storage limit | 10MB | `wx.setStorageSync` — shared across all storage keys |
| Package size | 2MB (main) / 4MB (subpackages) | No subpackages currently used |
| File system | `wx.env.USER_DATA_PATH` | Sandbox temp directory for CSV import/export |
| Offline support | Full | All data local, no network calls required |

---

*Integration audit: 2026-05-21*