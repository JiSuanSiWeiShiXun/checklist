---
phase: 04-data-portability
reviewed: 2026-05-07T12:00:00Z
depth: standard
files_reviewed: 8
files_reviewed_list:
  - utils/csv.js
  - pages/detail/detail.js
  - pages/detail/detail.wxml
  - pages/detail/detail.wxss
  - pages/index/index.js
  - pages/mine/mine.js
  - pages/mine/mine.wxml
  - pages/mine/mine.wxss
findings:
  critical: 0
  warning: 0
  info: 3
  total: 3
status: fixed (critical + warnings resolved 2026-05-09)
---

# Phase 4: Code Review Report

**Reviewed:** 2026-05-07
**Depth:** standard
**Files Reviewed:** 8
**Status:** issues_found

## Summary

Reviewed 8 files implementing data portability (CSV export/import) and associated detail/mine page features. The CSV utility has good structural design with proper escaping, parsing, and safety guards. The detail and mine pages integrate the export/import features correctly at a high level. One critical issue (potential path traversal in file save) and several warnings around error handling consistency and potential null dereferences were identified.

## Critical Issues

### CR-01: Potential path traversal via crafted checklist title in CSV export

**File:** `pages/detail/detail.js:263-265` and `pages/index/index.js:467-469`

**Issue:** The CSV export constructs the temporary file path by concatenating `wx.env.USER_DATA_PATH` with the checklist title directly:

```js
const fileName = checklist.title + '.csv';
const tempPath = wx.env.USER_DATA_PATH + '/' + fileName;
fs.writeFileSync(tempPath, csvContent, 'utf8');
```

If a user creates a checklist with a title containing path separator characters (e.g., `../` or `..\` on certain platforms), the file could be written outside the intended directory. While WeChat's sandboxed `USER_DATA_PATH` limits the blast radius, this is still a path traversal pattern that should be sanitized.

**Fix:** Sanitize the file name by removing or replacing path separators and dot-dot sequences before constructing the path:

```js
function sanitizeFileName(name) {
  return name.replace(/[\/\\:*?"<>|]/g, '_').replace(/\.\./g, '_') + '.csv';
}

// Usage:
const fileName = sanitizeFileName(checklist.title);
const tempPath = wx.env.USER_DATA_PATH + '/' + fileName;
```

Apply this fix in both `detail.js:263` and `index.js:467`.

## Warnings

### WR-01: Empty catch blocks silently swallow errors during temp file cleanup

**File:** `pages/detail/detail.js:271,275` and `pages/index/index.js:475,479`

**Issue:** The cleanup after export uses `try { fs.unlinkSync(tempPath); } catch(e) {}` with empty catch blocks. If `unlinkSync` fails for an unexpected reason (e.g., filesystem corruption), the error is silently swallowed, making debugging difficult. Additionally, if the user denies the save-to-disk prompt, the temporary file may accumulate.

**Fix:** At minimum, log the error for debugging purposes:

```js
try {
  fs.unlinkSync(tempPath);
} catch(e) {
  console.warn('Failed to cleanup temp file:', tempPath, e);
}
```

### WR-02: `mine.js` — `res.tempFiles[0]` accessed without length check

**File:** `pages/mine/mine.js:46`

**Issue:** After `wx.chooseMessageFile` success callback, the code accesses `res.tempFiles[0]` directly. While the API typically returns at least one file when `count: 1` is set, the WeChat Mini Program API documentation does not guarantee `tempFiles` will be non-empty. If the array is empty, this will cause an uncaught TypeError.

**Fix:** Add a guard:

```js
var file = res.tempFiles[0];
if (!file) {
  wx.showToast({ title: '未选择文件', icon: 'none' });
  return;
}
```

### WR-03: `csv.js` — `parseCSVField` trims outer whitespace before checking quote boundaries

**File:** `utils/csv.js:61`

**Issue:** `parseCSVField` calls `raw.trim()` before checking if the string is quoted. This means a field like `" value "` (with spaces inside the quotes) will lose the outer spaces, and a field like `  "value"  ` (with spaces outside quotes) will correctly be treated as quoted. However, a legitimate field value that begins or ends with whitespace but is not quoted will have that whitespace silently removed. This may cause data fidelity loss on round-trip import/export for titles with intentional leading/trailing spaces.

**Fix:** Remove the `.trim()` call, or only trim if the field is not quoted:

```js
function parseCSVField(raw) {
  var str = raw;
  if (str.length >= 2 && str[0] === '"' && str[str.length - 1] === '"') {
    str = str.slice(1, -1).replace(/""/g, '"');
  }
  return str;
}
```

Note: `parseCSVLine` already strips quotes during parsing, so `parseCSVField` is applied to fields that may or may not still have quotes depending on whether they came through the line parser. The current `.trim()` is defensive but potentially data-lossy.

## Info

### IN-01: `generateUUID` duplicated between `utils/csv.js` and `utils/uuid.js`

**File:** `utils/csv.js:121-126`

**Issue:** The CSV module inlines a copy of `generateUUID` (identical algorithm to `utils/uuid.js`). The comment says "to keep the CSV utility self-contained" but this creates maintenance risk -- if the UUID algorithm ever needs changing, it must be updated in two places.

**Fix:** Either import from `utils/uuid.js` in `csv.js`, or keep the copy but add a test/assertion that both implementations produce identical output. Given WeChat Mini Program module loading is synchronous and reliable, importing is the cleaner approach.

### IN-02: `_moveToCategory` shows toast inside a `.map()` callback

**File:** `pages/index/index.js:451-454`

**Issue:** The `wx.showToast()` call is placed inside the `.map()` callback, meaning it will execute once for each element in the array as the map iterates, even though only one element matches. In practice the toast is shown only once (because the UI batches), but this is semantically incorrect and could cause multiple toast calls if the array is processed in an unexpected way.

**Fix:** Move the toast outside the `.map()` and show it after the save:

```js
_moveToCategory(id, targetCategoryId) {
  const checklists = this.data.checklists.map(c => {
    if (c.id === id) {
      return { ...c, categoryId: targetCategoryId, updatedAt: Date.now() };
    }
    return c;
  });
  const targetCat = this._getCategoryById(targetCategoryId);
  this._saveChecklists(checklists);
  wx.showToast({
    title: `已移到「${targetCat ? targetCat.name : '默认分类'}」`,
    icon: 'success'
  });
}
```

### IN-03: `csv.js` — `importCSVToChecklist` always returns `createdAt` and `updatedAt` as current time

**File:** `utils/csv.js:247-248`

**Issue:** When importing a CSV, the new checklist's `createdAt` and `updatedAt` are both set to `Date.now()`. The CSV format already stores `createdAt` and `updatedAt` per item row, but these values are not being parsed or restored for the checklist itself. This means the original creation/modification timestamps are lost on import.

**Fix:** Either parse and restore the checklist-level timestamps from the CSV (if exported as metadata rows), or accept the trade-off as documented. If preserving timestamps is desired, consider exporting a `checklist_createdAt` row alongside the existing `checklist_title` and `checklist_desc` rows.

---

_Reviewed: 2026-05-07_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
