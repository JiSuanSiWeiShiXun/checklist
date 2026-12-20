# Codebase Concerns

**Analysis Date:** 2026-05-21

## Storage & Scalability

### Storage Capacity Risk - 10MB wx Storage Limit

**Issue:** The app uses `wx.setStorageSync` for all data persistence with no capacity monitoring or eviction strategy. The WeChat Mini Program storage limit is 10MB total across all keys.

**Files:**
- `pages/index/index.js:348` - `wx.setStorageSync('checklists', checklists)`
- `pages/index/index.js:103` - `wx.setStorageSync('categories', categories)`
- `pages/mine/mine.js:119` - `wx.setStorageSync('checklists', checklists)` (CSV import path)

**Impact:** If the user accumulates many checklists with deep item trees, the combined JSON serialization can exceed the 10MB limit. When this happens, `wx.setStorageSync` will throw and data will be silently lost.

**Current guards:** None. No pre-write size estimation, no warning when approaching limit.

**Fix approach:** Add a storage budget monitor in `app.js` that computes serialized size of all storage keys on load. Before every `wx.setStorageSync` call, estimate serialized size and show a user warning at >80% capacity.

### Storage Quota Violation on CSV Import

**Issue:** `pages/mine/mine.js:119` pushes the entire imported checklist into `wx.setStorageSync('checklists', ...)` without checking if the resulting data fits within the remaining storage quota.

**File:** `pages/mine/mine.js:119`

**Fix approach:** Estimate serialized size before `setStorageSync`. If it would exceed available capacity, show "存储空间不足" toast and reject the import.

### No Async Storage Fallback

**Issue:** All storage operations use the synchronous `wx.getStorageSync`/`wx.setStorageSync` API. This blocks the UI thread for large datasets.

**Files:** Sync storage calls throughout the codebase.

**Fix approach:** For the 10MB constraint, sync APIs are acceptable at small data volumes. Add a migration path to async `wx.setStorage`/`wx.getStorage` when data volume justifies it.

## Error Handling Gaps

### Missing try/catch on Storage Writes (index.js)

**Issue:** Most `wx.setStorageSync` calls in `pages/index/index.js` are not wrapped in try/catch. The detail page now has proper error handling (lines 214-232), but index.js remains unprotected.

**Files:**
- `pages/index/index.js:103` - `_ensureDefaultCategory` - no try/catch
- `pages/index/index.js:137` - migration save - no try/catch
- `pages/index/index.js:348` - `_saveChecklists` - no try/catch
- `pages/index/index.js:424` - category creation - no try/catch
- `pages/index/index.js:51` - category creation in `_ensureDefaultCategory`

**Impact:** If storage quota is exceeded or corrupted, these calls will throw uncaught exceptions and crash the page.

**Fix approach:** Wrap all `wx.setStorageSync` calls in try/catch with appropriate user feedback ("保存失败，存储空间可能已满").

### No Error Handling for `wx.getSystemInfoSync`

**Issue:** `pages/index/index.js:49` and `pages/detail/detail.js:16` call `wx.getSystemInfoSync()` without try/catch. This API can fail on older WeChat client versions.

**Files:**
- `pages/index/index.js:49`
- `pages/detail/detail.js:16`

**Fix approach:** Wrap in try/catch with a fallback value for `statusBarHeight` (e.g., 20).

### Silent Navigation Back on Missing Checklist

**Issue:** `pages/detail/detail.js:21-37` handles missing checklist scenarios by showing toast and calling `wx.navigateBack()`. If there's no page history (e.g., deep link), `navigateBack()` fails silently.

**File:** `pages/detail/detail.js:21-37`

**Fix approach:** Check if navigation is possible using `getCurrentPages().length`; fall back to `wx.switchTab` to the index page if history is empty.

### No Validation on Checklist ID Parameter

**Issue:** `pages/detail/detail.js:18` reads the `id` parameter from URL options and uses it directly in `find()`. No validation that `id` is a valid UUID format or non-empty.

**File:** `pages/detail/detail.js:18`

**Fix approach:** Add UUID format validation before the storage lookup.

## Input Validation

### Missing Title Length Limit (Checklist Creation)

**Issue:** `pages/index/index.js:167-189` creates a new checklist with only a trim-and-empty check. No maximum length enforced for checklist titles. Category creation has a 20-character limit (line 408) but checklist titles are unlimited.

**File:** `pages/index/index.js:167-189`

**Impact:** Very long titles can overflow UI layout and inflate storage size.

**Fix approach:** Add a 50-100 character limit for checklist titles.

### Missing Item Title Length Limit

**Issue:** `pages/detail/detail.js:92-99` adds items with only an empty-title check. No maximum length on item titles.

**File:** `pages/detail/detail.js:92-99`

**Fix approach:** Add a reasonable character limit (e.g., 200 characters).

### Duplicate UUID Collision Risk

**Issue:** `utils/uuid.js` uses `Math.random()` for UUID generation. Not cryptographically secure with non-zero collision probability.

**File:** `utils/uuid.js`

**Impact:** UUID collisions cause data corruption - two items with same ID treated as one.

**Fix approach:** Use `crypto.randomUUID()` when available (WeChat Mini Program 2.17.0+ supports it). Add a uniqueness guard at insertion time.

### CSV Import - No Duplicate ID Check

**Issue:** `utils/csv.js:217-240` generates new UUIDs for imported items but does not check whether those IDs already exist in storage.

**File:** `utils/csv.js:217-240`

**Fix approach:** After generating imported checklist, verify all IDs against existing storage. Regenerate any collisions.

## Recursive Patterns - Stack Overflow Risk

### Recursive Tree Traversals (detail.js)

**Issue:** `pages/detail/detail.js` contains multiple recursive functions traversing the tree without depth guards:

- `toggleNode` (lines 46-56) - recursive `map` on tree nodes
- `collapseNode` (lines 66-76) - recursive `map` on tree nodes
- `removeFromTree` (lines 127-139) - recursive `filter`/`map`
- `_checkAllComplete` (lines 150-165) - recursive `check` using `for...of`
- `_computeParentState` (lines 173-211) - nested recursive pattern

**File:** `pages/detail/detail.js:46-211`

**Impact:** JavaScript call stack limit (~10,000 frames). Maliciously crafted CSV import could trigger stack overflow crash.

**Fix approach:** Convert recursive traversals to iterative (stack-based) equivalents. `utils/csv.js:213-240` demonstrates correct iterative pattern using `parentStack`.

### Recursive CSV Export

**Issue:** `utils/csv.js:18-37` uses recursive `traverseItems` for depth-first CSV export without depth limit.

**File:** `utils/csv.js:18-37`

**Fix approach:** Convert to iterative traversal with explicit stack.

### Recursive Search

**Issue:** `utils/search.js:24-38` uses recursive `matchItems` function without depth guard.

**File:** `utils/search.js:24-38`

**Fix approach:** Convert to iterative traversal or add maximum depth parameter.

## Data Integrity

### Migration Flag Never Resets

**Issue:** `pages/index/index.js:116-140` uses `phase3_migrated` as a one-way flag. Once set, migration logic never runs again. If migration logic changes, old data may not be re-migrated.

**File:** `pages/index/index.js:116-140`

**Fix approach:** Version the migration flag (e.g., `migration_v3`) and check against current migration version number.

### No Data Integrity Validation on Load

**Issue:** `pages/index/index.js:284-299` reads `checklists` from storage and assumes valid structure. If storage corrupted or older version data loaded, missing fields cause `undefined` errors.

**File:** `pages/index/index.js:284-299`

**Specific risks:**
- `c.title.toLowerCase()` crashes if `title` undefined
- `c.items` crashes if `items` null
- `b.updatedAt - a.updatedAt` produces NaN if `updatedAt` missing

**Fix approach:** Add validation/sanitization pass after loading from storage. Provide default values for missing fields.

### Category Deletion Race Condition

**Issue:** `pages/category-manage/category-manage.js:80-98` deletes a category and cascades checklists to default category in two separate `setStorageSync` calls. If app crashes between lines 89 and 93, data is inconsistent: checklists reference deleted category ID.

**File:** `pages/category-manage/category-manage.js:80-98`

**Fix approach:** Write both values atomically in single operation, or use rollback mechanism.

## CSV Import/Export Edge Cases

### CSV Parser Does Not Handle Embedded Newlines in Quoted Fields

**Issue:** `utils/csv.js:149` parses CSV by splitting on `\r?\n` BEFORE parsing individual lines. If a field contains newline within quotes (valid per RFC 4180), line split breaks field across multiple lines causing parse errors.

**File:** `utils/csv.js:149`

**Impact:** Checklist titles/descriptions containing literal newlines cause import failure (returns null).

**Fix approach:** Rewrite CSV parser to handle quoted multi-line fields. Parse character-by-character tracking quote state.

### CSV Export Uses `\n` Not Platform-Specific Line Ending

**Issue:** `utils/csv.js:54` joins rows with `\n`. On Windows, file may display incorrectly in Excel (expects `\r\n`).

**File:** `utils/csv.js:54`

**Fix approach:** Use `\r\n` as line separator for maximum compatibility.

### No CSV Import Preview

**Issue:** CSV import is all-or-nothing. User cannot preview what will be imported before committing.

**File:** `pages/mine/mine.js:76-127`

**Impact:** If CSV contains unexpected data, user may accidentally import unwanted checklists with no undo.

**Fix approach:** Show preview screen with parsed checklist title, item count, hierarchy before confirming import.

## Performance Hotspots

### Full Reload on Every Data Change

**Issue:** `_saveChecklists` in `pages/index/index.js:347-350` calls `_loadChecklists` which re-reads all data from storage, re-sorts, re-computes progress for every checklist, re-filters, re-sets entire data object. This is O(n * tree_depth) work for every single item toggle.

**Files:**
- `pages/index/index.js:347-350`
- `pages/detail/detail.js:213-244` - `_saveChecklist` triggers `setData` re-rendering full tree

**Impact:** With many checklists and deep item trees, every user action triggers full re-render. Visible lag on lower-end devices.

**Fix approach:** Use incremental updates - only `setData` the changed node rather than re-setting entire checklist object.

### `_computeParentState` Recreates Inner Functions

**Issue:** `pages/detail/detail.js:173-211` defines inner functions `compute` inside `_computeParentState`, which is called on every toggle. Inner functions recreated on every invocation, adding GC pressure.

**File:** `pages/detail/detail.js:173-211`

**Fix approach:** Hoist inner functions outside or define once at module scope.

### Drag-and-Drop Uses Hardcoded Card Height

**Issue:** `pages/index/index.js:704` uses hardcoded `cardHeightPx = 50` for drop-target calculation. Breaks on different screen sizes and font settings.

**File:** `pages/index/index.js:704`

**Fix approach:** Measure actual card height using `boundingClientRect` on a sample card element.

## Maintainability Issues

### index.js is a God Object (782 lines)

**Issue:** `pages/index/index.js` is now 782 lines and handles: checklist CRUD, search, category management, category creation, drag-and-drop, pin/unpin, move-to-category, CSV export, sorting, progress computation, time formatting, dialog management.

**File:** `pages/index/index.js` (782 lines)

**Impact:** Single file contains too many responsibilities. Hard to navigate, test, and modify safely.

**Fix approach:** Extract concerns into separate modules:
- `utils/progress.js` - `_computeProgress`
- `utils/time.js` - `_formatTime`
- `utils/category.js` - category picker and move logic
- `utils/drag.js` - drag-and-drop handlers
- `utils/export.js` - CSV export file handling

### Duplicated UUID Function

**Issue:** Same UUID algorithm appears in two places:
- `utils/uuid.js` - canonical location
- `utils/csv.js:121-126` - inlined copy (with JSDoc comment acknowledging duplication)

**Files:**
- `utils/uuid.js`
- `utils/csv.js:121-126`

**Fix approach:** Remove inlined version in `csv.js` and import from `utils/uuid.js`. Reduces change surface when UUID algorithm improved.

### Duplicated CSV Export Logic

**Issue:** CSV export code (file system write, platform-specific save handling, clipboard fallback) appears verbatim in both `pages/detail/detail.js:351-430` and `pages/index/index.js:531-612`. Approximately 80 lines of identical code.

**Files:**
- `pages/detail/detail.js:351-430`
- `pages/index/index.js:531-612`

**Impact:** Changes to export flow must be made in two places. Bug fixes may be applied inconsistently.

**Fix approach:** Extract shared `saveCSVToFile(csvContent, fileName)` utility into `utils/export.js`.

### Require Inside Function

**Issue:** `pages/index/index.js:418` calls `require('../../utils/uuid')` inside `onConfirmCreateCategory` rather than at module top. Only `require` not at top of file.

**File:** `pages/index/index.js:418`

**Fix approach:** Move require to top of file alongside other imports (line 1-4).

### No Linting or Formatting Configuration

**Issue:** No `.eslintrc`, `.prettierrc`, or similar configuration files. Code style is inconsistent (some files use `const/let`, others use `var`; arrow functions mixed with `function` expressions).

**Impact:** New contributors have no style guide to follow.

**Fix approach:** Add ESLint + Prettier configuration matching predominant style (use `var` for WeChat compatibility, single quotes, 2-space indent).

## Security Considerations

### No Content Sanitization

**Issue:** User input (checklist titles, item titles, descriptions) stored and rendered directly in WXML without sanitization. No validation against control characters or excessive length.

**Impact:** Crafted CSV import could inject control characters affecting rendering.

**Fix approach:** Strip control characters (except newlines/tabs) from imported text.

### `urlCheck` Disabled

**Issue:** `project.config.json` has `"urlCheck": false`. Disables WeChat's domain whitelist for network requests.

**Impact:** Since this is pure local app with no network requests, currently harmless. If network feature added, should be enabled and proper domain whitelists configured.

## Fragile Areas

### Search Results Auto-Navigate

**Issue:** `pages/index/index.js:767-772` automatically navigates to detail page when search returns exactly one result on confirm. "Clever" behavior may confuse users still typing.

**File:** `pages/index/index.js:767-772`

**Impact:** User typing keyword that narrows to one result mid-keystroke may get navigated unexpectedly if they press enter.

**Current mitigation:** Only triggers on `onSearchConfirm` (Enter key), not on intermediate results. Acceptable behavior.

### Login State Synchronization

**Issue:** `app.js:7-21` stores `userInfo` in `globalData` (in-memory). Login state read from storage only once at `onLaunch`. If storage cleared while app running, `globalData` and storage can become inconsistent.

**File:** `app.js:7-21`

**Impact:** Pages checking `app.globalData.userInfo` may see stale value.

**Current mitigation:** `pages/index/index.js:67-77` re-checks storage on every `onShow`, mitigating inconsistency for index page. Other pages should adopt same pattern.

## Test Coverage Status

**Tests Present:** Unit tests now exist for core utilities:
- `test/test-csv.js` - CSV export/import, escaping, round-trip, hierarchy, size limits
- `test/test-search.js` - Search matching
- `test/test-uuid.js` - UUID generation
- `test/test-progress.js` - Progress computation
- `test/test-storage.js` - Storage CRUD operations
- `test/test-toast-microcopy.js` - Toast message audit
- `test/test-modal-microcopy.js` - Modal message audit

**Test Coverage Gaps:**
- Tree state computation (`_computeParentState` edge cases)
- Drag-and-drop reorder index boundaries
- Login flow state persistence
- Platform-specific CSV export (iOS share vs Android saveFileToDisk)
- Category cascade deletion edge cases
- Recursive traversal depth limits

---

*Concerns audit: 2026-05-21*