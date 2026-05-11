# Codebase Concerns

**Analysis Date:** 2026-05-11

## Storage & Scalability

### Storage Capacity Risk — 10MB wx Storage Limit

**Problem:** The app uses `wx.setStorageSync` for all data persistence with no capacity monitoring or eviction strategy. The WeChat Mini Program storage limit is 10MB total across all keys.

**Files:**
- `pages/index/index.js:289` — `wx.setStorageSync('checklists', checklists)`
- `pages/index/index.js:69` — `wx.setStorageSync('categories', categories)`
- `pages/mine/mine.js:100` — `wx.setStorageSync('checklists', checklists)` (CSV import path)

**Impact:** If the user accumulates many checklists with deep item trees, the combined JSON serialization can exceed the 10MB limit. When this happens, `wx.setStorageSync` will throw and data will be silently lost (no catch at the storage call site).

**Current guards:** None. No pre-write size estimation, no warning when approaching limit, no automatic cleanup of old data.

**Fix approach:** Add a storage budget monitor in `app.js` that computes serialized size of all storage keys on load. Before every `wx.setStorageSync` call, estimate serialized size and show a user warning at >80% capacity. Consider lazy-loading or pagination for very old checklists.

### Storage Quota Violation on CSV Import

**Problem:** `pages/mine/mine.js:100` pushes the entire imported checklist into `wx.setStorageSync('checklists', ...)` without checking if the resulting data fits within the remaining storage quota. A 1MB CSV file (the import size limit) could serialize to a much larger in-memory structure.

**File:** `pages/mine/mine.js:100`

**Fix approach:** Estimate serialized size before `setStorageSync`. If it would exceed available capacity, show "存储空间不足" toast and reject the import.

### No Async Storage Fallback

**Problem:** All storage operations use the synchronous `wx.getStorageSync`/`wx.setStorageSync` API. This blocks the UI thread for large datasets.

**Files:** 27 sync storage calls across the codebase.

**Fix approach:** For the 10MB constraint, sync APIs are acceptable at small data volumes. Add a migration path to async `wx.setStorage`/`wx.getStorage` when data volume justifies it.

## Recursive Patterns — Stack Overflow Risk

### Recursive Tree Traversals in Page Code (detail.js)

**Problem:** `pages/detail/detail.js` contains multiple recursive functions that traverse the tree without any depth guard:

- `toggleNode` (line 33) — recursive `map` on tree nodes
- `collapseNode` (line 53) — recursive `map` on tree nodes
- `removeFromTree` (line 114) — recursive `filter`/`map` on tree nodes
- `_checkAllComplete` (line 140) — recursive `check` function using `for...of`
- `_computeParentState` / `compute` / `countLeaves` (line 161-196) — triple-nested recursive pattern

**File:** `pages/detail/detail.js:33-196`

**Impact:** JavaScript engines have a call stack limit (~10,000 frames in V8). While a typical checklist won't reach this depth, a maliciously crafted CSV import or extreme user nesting could trigger a stack overflow crash with no recovery.

**Fix approach:** Convert recursive traversals to iterative (stack-based) equivalents. `utils/csv.js:213-240` already demonstrates the correct iterative pattern for CSV import using `parentStack`. Apply the same approach to tree operations in `detail.js`.

### Recursive CSV Export

**Problem:** `utils/csv.js:18-37` uses recursive `traverseItems` for depth-first CSV export without depth limit.

**File:** `utils/csv.js:18-37`

**Impact:** Same stack overflow risk as detail.js traversals, though less likely since export reads existing data.

**Fix approach:** Convert to iterative traversal with explicit stack.

## Error Handling Gaps

### Missing try/catch on Storage Writes

**Problem:** Most `wx.setStorageSync` calls are not wrapped in try/catch. The login page (`pages/login/login.js:36-41`) is the only page-level storage write that has a try/catch wrapper. All other storage writes in `index.js`, `detail.js`, `category-manage.js`, and `mine.js` are unprotected.

**Files:**
- `pages/detail/detail.js:203` — `_saveChecklist` — no try/catch
- `pages/index/index.js:289` — `_saveChecklists` — no try/catch
- `pages/index/index.js:359` — category creation — no try/catch
- `pages/category-manage/category-manage.js:51` — `_updateCategoryName` — no try/catch
- `pages/category-manage/category-manage.js:89` — `_deleteCategory` — no try/catch
- `pages/mine/mine.js:100` — CSV import save — no try/catch

**Impact:** If storage quota is exceeded or corrupted, these calls will throw uncaught exceptions and crash the page.

**Fix approach:** Wrap all `wx.setStorageSync` calls in try/catch with appropriate user feedback ("保存失败，存储空间可能已满").

### No Error Handling for `wx.getSystemInfoSync`

**Problem:** `pages/index/index.js:44` and `pages/detail/detail.js:16` call `wx.getSystemInfoSync()` without try/catch. This API can fail on older WeChat client versions.

**Fix approach:** Wrap in try/catch with a fallback value for `statusBarHeight`.

### Silent Navigation Back on Missing Checklist

**Problem:** `pages/detail/detail.js:21-24` handles a missing checklist by showing "清单不存在" toast and calling `wx.navigateBack()` after 1.5s. However, if there's no page history (e.g., deep link or shared URL), `navigateBack()` fails silently.

**File:** `pages/detail/detail.js:21-24`

**Fix approach:** Check if navigation is possible; fall back to `wx.redirectTo` to the index page if history is empty.

### No Validation on Checklist ID Parameter

**Problem:** `pages/detail/detail.js:18` reads the `id` parameter from URL options and uses it directly in `find()`. There is no validation that `id` is a valid UUID format or that it's not empty.

**File:** `pages/detail/detail.js:18`

**Fix approach:** Add format validation before the storage lookup.

## Input Validation

### Missing Title Length Limit (Checklist Creation)

**Problem:** `pages/index/index.js:133-155` creates a new checklist with only a trim-and-empty check. No maximum length is enforced for checklist titles. Category creation has a 20-character limit (line 349) but checklist titles are unlimited.

**File:** `pages/index/index.js:133-155`

**Impact:** Very long titles can overflow the UI layout and inflate storage size.

**Fix approach:** Add a 50-100 character limit for checklist titles.

### Missing Item Title Length Limit

**Problem:** `pages/detail/detail.js:79-87` adds items with only an empty-title check. No maximum length on item titles.

**File:** `pages/detail/detail.js:79-87`

**Fix approach:** Add a reasonable character limit (e.g., 200 characters).

### Duplicate UUID Collision Risk

**Problem:** `utils/uuid.js:2` uses `Math.random()` for UUID generation. This is not cryptographically secure and has a non-zero collision probability, especially with large numbers of items.

**File:** `utils/uuid.js:1-8`

**Impact:** UUID collisions would cause data corruption — two items with the same ID would be treated as one, and operations on one would affect the other.

**Fix approach:** Use `crypto.randomUUID()` when available (WeChat Mini Program 2.17.0+ supports it) and fall back to the current implementation. Add a uniqueness guard at insertion time.

### CSV Import — No Duplicate ID Check

**Problem:** `utils/csv.js:132-254` generates new UUIDs for imported items but does not check whether any of those IDs already exist in the user's storage. The `getUniqueTitle` function handles title collisions but not ID collisions.

**File:** `utils/csv.js:132-254`

**Fix approach:** After generating the imported checklist, verify all generated IDs against existing storage. Regenerate any collisions.

### CSV Export — Filename Collision

**Problem:** `pages/detail/detail.js:266` and `pages/index/index.js:471` both sanitize filenames with regex replacement but do not handle the case where the file already exists at `tempPath`. `fs.writeFileSync` will silently overwrite.

**Files:**
- `pages/detail/detail.js:266`
- `pages/index/index.js:471`

**Impact:** If the user exports two different checklists with the same title, the second export overwrites the first temp file before save.

**Fix approach:** Append a timestamp or UUID to the filename.

## Login State & Persistence

### Login State is In-Memory Only

**Problem:** `app.js:3-4` stores `userInfo` in `globalData` (in-memory). Login state is read from `wx.getStorageSync('userInfo')` only once at `onLaunch`. If storage is cleared while the app is running, `globalData` and storage can become inconsistent.

**File:** `app.js:3-21`

**Impact:** The `loginReady` promise resolves based on initial load state. If storage is corrupted or cleared mid-session, subsequent page checks may behave inconsistently.

**Fix approach:** The current approach is acceptable for the app's scope. Add a storage integrity check in `onShow` of protected pages.

### Developer Bypass Creates Inconsistent State

**Problem:** `pages/index/index.js:48-53` creates a developer-mode bypass that sets `userInfo` to `{ avatarUrl: '', nickName: '开发者' }` directly in storage, but this does not go through the normal login flow.

**File:** `pages/index/index.js:48-53`

**Impact:** The bypass sets `userInfo` but skips `app.globalData.userInfo` assignment, so `globalData` remains `null`. Pages that check `app.globalData.userInfo` will see null even though storage has a value.

**Fix approach:** Also set `app.globalData.userInfo` when the developer bypass is triggered.

### No Login Token Expiration

**Problem:** Login is based purely on presence of `userInfo` in storage. There is no token, session, or expiration concept.

**Impact:** For a pure local app this is acceptable, but note that if WeChat's `wx.login` code-based flow is ever adopted (for cloud sync), a session management system will be needed.

## Data Migration & Integrity

### Migration Flag Never Resets

**Problem:** `pages/index/index.js:83-106` uses `phase3_migrated` as a one-way flag. Once set, the migration logic never runs again. If a user downgrades and re-upgrades, or if the migration logic changes, old data may not be re-migrated.

**File:** `pages/index/index.js:83-106`

**Fix approach:** Version the migration flag (e.g., `migration_v3`) and check against the current migration version number.

### No Data Integrity Validation on Load

**Problem:** `pages/index/index.js:243` reads `checklists` from storage and assumes the structure is valid (every checklist has `id`, `title`, `items`, `createdAt`, `updatedAt`). If storage was corrupted or an older version's data is loaded, missing fields will cause `undefined` errors at access time.

**File:** `pages/index/index.js:243-273`

**Specifically:**
- `c.title.toLowerCase()` will crash if `title` is undefined
- `c.items` will crash if `items` is null (not just empty)
- `b.updatedAt - a.updatedAt` will produce NaN if `updatedAt` is missing

**Fix approach:** Add a validation/sanitization pass after loading from storage. Provide default values for missing fields and skip/flag corrupted entries.

### Category Deletion — Race Condition

**Problem:** `pages/category-manage/category-manage.js:80-98` deletes a category and cascades its checklists to the default category in one step. If the app crashes between the two `setStorageSync` calls (lines 89 and 93), the data is in an inconsistent state: checklists reference a deleted category ID.

**File:** `pages/category-manage/category-manage.js:80-98`

**Fix approach:** Use a transactional pattern: write both values in a single pass, or use a rollback mechanism.

## CSV Import/Export Edge Cases

### CSV Parser Does Not Handle Embedded Newlines in Quoted Fields

**Problem:** `utils/csv.js:71-101` parses CSV by splitting on `\r?\n` (line 149) BEFORE parsing individual lines. If a field contains a newline character within quotes (valid CSV per RFC 4180), the line split will break the field across multiple lines, causing parse errors.

**File:** `utils/csv.js:149`

**Impact:** Checklist titles or descriptions containing literal newlines will cause import to fail silently (returns null).

**Fix approach:** Rewrite the CSV parser to handle quoted multi-line fields. Parse character-by-character while tracking quote state, only splitting at commas/newlines that are outside of quoted regions.

### CSV Export Uses `\n` Not Platform-Specific Line Ending

**Problem:** `utils/csv.js:54` joins rows with `\n`. When exported to Windows, the file may display incorrectly in Excel (which expects `\r\n`).

**File:** `utils/csv.js:54`

**Fix approach:** Use `\r\n` as the line separator for maximum compatibility.

### No CSV Import Preview

**Problem:** CSV import is all-or-nothing. The user cannot preview what will be imported before committing.

**File:** `pages/mine/mine.js:57-108`

**Impact:** If the CSV contains unexpected data, the user may accidentally import unwanted checklists with no undo.

**Fix approach:** Show a preview screen with the parsed checklist title, item count, and hierarchy before confirming import.

## Performance Hotspots

### Full Reload on Every Data Change

**Problem:** `_saveChecklists` in `pages/index/index.js:288-291` calls `_loadChecklists` which re-reads all data from storage, re-sorts, re-computes progress for every checklist, re-filters, and re-sets the entire data object. This is O(n * tree_depth) work for every single item toggle on the detail page.

**Files:**
- `pages/index/index.js:288-291`
- `pages/detail/detail.js:200-205` — `_saveChecklist` triggers `setData` which re-renders the full tree

**Impact:** With many checklists and deep item trees, every user action triggers a full re-render. This causes visible lag on lower-end devices.

**Fix approach:** Use incremental updates — only `setData` the changed node in the tree rather than re-setting the entire checklist object.

### `_computeParentState` Recreates Inner Functions

**Problem:** `pages/detail/detail.js:161-198` defines the `compute` and `countLeaves` functions inside the `_computeParentState` function, which itself is called on every toggle. These inner functions are recreated on every invocation, adding GC pressure.

**File:** `pages/detail/detail.js:161-198`

**Fix approach:** Hoist the inner functions outside or define them once at module scope.

### Drag-and-Drop Uses Hardcoded Card Height

**Problem:** `pages/index/index.js:578` uses a hardcoded `cardHeightPx = 50` for drop-target calculation. This breaks on different screen sizes and font settings.

**File:** `pages/index/index.js:578`

**Fix approach:** Measure actual card height using `boundingClientRect` on a sample card element.

## Maintainability Issues

### index.js is a God Object (656 lines)

**Problem:** `pages/index/index.js` is 656 lines and handles: checklist CRUD, search, category management, category creation, drag-and-drop, pin/unpin, move-to-category, CSV export, sorting, progress computation, time formatting, and dialog management.

**File:** `pages/index/index.js` (656 lines)

**Fix approach:** Extract concerns into separate modules:
- `utils/progress.js` — `_computeProgress`
- `utils/time.js` — `_formatTime`
- `utils/category.js` — category picker and move logic
- `utils/drag.js` — drag-and-drop handlers

### No Unit Tests

**Problem:** The `package.json` test script outputs "no test specified". The `test/` directory contains two Node.js audit scripts (`test-toast-microcopy.js`, `test-modal-microcopy.js`) that check string patterns in source files — these are lint-like checks, not unit tests.

**Impact:** Core logic (CSV import/export, tree traversal, search, progress computation) has zero unit test coverage. Regressions in these utilities will only be caught manually.

**Fix approach:** Add a test framework (e.g., Jest or Miniprogram Simulate). Write unit tests for:
- `utils/csv.js` — import/export round-trip, edge cases
- `utils/search.js` — recursive search matching
- `pages/index/index.js` — `_computeProgress`, `_formatTime`

### Duplicated UUID Function

**Problem:** The same UUID algorithm appears in three places:
- `utils/uuid.js:1-6` — canonical location
- `utils/csv.js:121-126` — inlined copy (with JSDoc comment acknowledging the duplication)
- Referenced via require in `index.js`, `detail.js`, `mine.js`

**Files:**
- `utils/uuid.js:1-6`
- `utils/csv.js:121-126`

**Fix approach:** Remove the inlined version in `csv.js` and import from `utils/uuid.js`. This reduces the change surface when the UUID algorithm is improved.

### Duplicated CSV Export Logic

**Problem:** CSV export code appears verbatim in both `pages/detail/detail.js:262-281` and `pages/index/index.js:466-486`.

**Files:**
- `pages/detail/detail.js:262-281`
- `pages/index/index.js:466-486`

**Fix approach:** Extract to a shared utility function in `utils/export.js`.

### No Linting or Formatting Configuration

**Problem:** No `.eslintrc`, `.prettierrc`, or similar configuration files exist. Code style is inconsistent (e.g., some files use `const/let`, others use `var`; arrow functions mixed with `function` expressions).

**Impact:** New contributors have no style guide to follow.

**Fix approach:** Add ESLint + Prettier configuration matching the observed predominant style (use `var` for WeChat compatibility, single quotes, 2-space indent).

## Security Considerations

### No Content Sanitization

**Problem:** User input (checklist titles, item titles, descriptions) is stored and rendered directly in WXML without sanitization. While WeChat Mini Program's WXML rendering is inherently safer than `innerHTML`, there is no validation against control characters or excessive length.

**Impact:** A crafted CSV import could inject control characters that affect rendering.

**Fix approach:** Strip control characters (except newlines/tabs) from imported text.

### `urlCheck` Disabled

**Problem:** `project.config.json:5` has `"urlCheck": false`. This disables WeChat's domain whitelist for network requests.

**File:** `project.config.json:5`

**Impact:** Since this is a pure local app with no network requests, the current setting is functionally harmless. If any network feature is added in the future, this should be enabled and proper domain whitelists configured.

## Fragile Areas

### Search Results — Auto-Navigate on Single Result

**Problem:** `pages/index/index.js:641-645` automatically navigates to a detail page when search returns exactly one result. This is a "clever" behavior that may confuse users who are still typing.

**File:** `pages/index/index.js:641-645`

**Impact:** If the user types a keyword that narrows to one result mid-keystroke, they get navigated away unexpectedly.

**Fix approach:** Only auto-navigate on search confirm (Enter key), not on intermediate results.

### Category Picker — `require` Inside Function

**Problem:** `pages/index/index.js:353` calls `require('../../utils/uuid')` inside `onConfirmCreateCategory` rather than at the module top. This is the only `require` not at the top of the file.

**File:** `pages/index/index.js:353`

**Fix approach:** Move the require to the top of the file alongside the others.

## Test Coverage Gaps

**CSV Import/Export:**
- What's not tested: Multi-level nested tree import, malformed CSV, empty fields, duplicate titles, BOM-encoded files, large files
- Risk: CSV import is the primary data portability mechanism. Import failures mean users cannot migrate data between devices.
- Priority: High

**Tree State Computation:**
- What's not tested: `_computeParentState` edge cases (all checked, none checked, partial, single leaf, deeply nested)
- Risk: Incorrect parent state causes checkboxes to show wrong visual state.
- Priority: High

**Search:**
- What's not tested: Case-insensitive matching, deep nested search, empty keyword, keyword matching only children
- Risk: Search is the primary navigation for large checklist collections.
- Priority: Medium

**Drag-and-Drop Reorder:**
- What's not tested: `_reorderChecklists` index boundaries, cross-section drag, single-item list
- Risk: Data corruption or UI desync during reorder.
- Priority: Medium

**Login Flow:**
- What's not tested: Login state persistence across app restart, cleared storage behavior, developer bypass
- Risk: Users may get stuck in login loops or see inconsistent state.
- Priority: Medium

---

*Concerns audit: 2026-05-11*
