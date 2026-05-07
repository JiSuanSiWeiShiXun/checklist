---
phase: 04-data-portability
plan: 01
subsystem: data-export
tags: [csv, export, data-portability, FR-007]
dependency:
  requires: []
  provides: [CSV export capability, export entry points]
  affects: [utils/csv.js, pages/detail/detail.js, pages/detail/detail.wxml, pages/detail/detail.wxss, pages/index/index.js]
tech-stack:
  added: [utils/csv.js]
  patterns: [CommonJS module, CSV escaping, depth-first tree traversal]
key-files:
  created: [utils/csv.js]
  modified: [pages/detail/detail.js, pages/detail/detail.wxml, pages/detail/detail.wxss, pages/index/index.js]
decisions:
  - "Wrapped detail page export button in header-actions-group for proper layout spacing"
  - "Used escapeCSV function to handle commas, double-quotes, and newlines in CSV values"
metrics:
  completed: "2026-05-07T10:06:12Z"
---

# Phase 4 Plan 01: CSV Export Utility and Entry Points Summary

## One-liner

CSV export utility with indent-based hierarchy encoding, accessible from detail page and homepage long-press menu, producing valid UTF-8 (no BOM) CSV files.

## Tasks Completed

### Task 1: CSV export utility (utils/csv.js)

Created `utils/csv.js` with `exportChecklistToCSV(checklist)` function.

**Implementation details:**
- `escapeCSV(value)` — wraps values containing commas, double-quotes, or newlines in double quotes, escaping internal quotes by doubling
- `traverseItems(items, depth, rows)` — recursive depth-first traversal of nested item tree, building CSV rows with indent column
- `exportChecklistToCSV(checklist)` — assembles header row, checklist_title row, checklist_desc row, and all item rows

**CSV format:**
- Columns: `type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate`
- `checklist_title` and `checklist_desc` metadata rows precede item rows
- Item rows use indent (0, 1, 2...) for hierarchy encoding
- Full metadata exported (timestamps, category ID, pinned status, collapsed/indeterminate states)
- Pure UTF-8, no BOM

**Verification:** Tested with node CLI — confirmed correct header, checklist_title/desc rows, nested item rows with indent, and CSV escaping for special characters.

### Task 2: Export entry points (detail page + homepage long-press)

**Detail page (pages/detail/detail.wxml + detail.js + detail.wxss):**
- Added export button in header area, wrapped in `header-actions-group` alongside existing edit button
- Added `onExportCSV()` method: generates CSV, writes to temp file, calls `wx.saveFileToDisk`, cleans up temp file
- Styled `.export-btn` with minimalist design: `padding: 8rpx 16rpx; font-size: 24rpx;` with `#0052d9` text color

**Homepage long-press (pages/index/index.js):**
- Added `'导出 CSV'` option to `wx.showActionSheet` itemList (between pin action and move-to-category)
- Updated tapIndex mapping: 0=pin, 1=export CSV, 2=move to category, 3=edit, 4=delete
- Added `_exportChecklistCSV(id)` helper: reads checklist from storage, exports CSV via `wx.saveFileToDisk`

## Deviations from Plan

### Auto-fixed (Rule 1 - Layout)

**1. Detail page header layout**
- **Found during:** Task 2 (WXML modification)
- **Issue:** Adding export button as a sibling to `.header-action` without grouping would produce incorrect flex layout (both buttons competing for the same flex space as `.header-title`)
- **Fix:** Wrapped both action buttons in `.header-actions-group` with flex layout and gap spacing
- **Files modified:** pages/detail/detail.wxml, pages/detail/detail.wxss

## How to verify

1. **CSV utility:** Run `node -e "const csv = require('./utils/csv'); const c = {id:'1',title:'test',description:'desc',items:[{id:'i1',title:'root',checked:false,children:[{id:'i2',title:'child',checked:true,children:[]}],collapsed:false,indeterminate:false}],createdAt:123,updatedAt:456,categoryId:'default',pinned:false}; console.log(csv.exportChecklistToCSV(c));"` — verify output contains correct header, checklist_title row, and item rows with indent values

2. **Detail page:** Open a checklist detail page, verify export button appears next to edit button in header, tap triggers wx.saveFileToDisk dialog

3. **Homepage:** Long-press any checklist card, verify "导出 CSV" appears in action sheet, select triggers wx.saveFileToDisk dialog

4. **CSV format:** Exported file should be valid CSV with columns: type, indent, title, checked, createdAt, updatedAt, categoryId, pinned, collapsed, indeterminate

## Files Modified

- `utils/csv.js` (created) — CSV export utility
- `pages/detail/detail.js` — added require and onExportCSV method
- `pages/detail/detail.wxml` — added export button in header
- `pages/detail/detail.wxss` — added export button styles
- `pages/index/index.js` — added require, export option, and _exportChecklistCSV method

## Known Stubs

None — all functionality is fully implemented.

## Commit

- `0922e9b` feat(04-01): implement CSV export utility and entry points

## Self-Check: PASSED
