---
phase: 04-data-portability
plan: 02
subsystem: data-import
tags: [csv, import, data-portability, FR-008]
dependency:
  requires: [CSV export capability from 04-01]
  provides: [CSV import capability, mine page entry point]
  affects: [utils/csv.js, pages/mine/mine.js, pages/mine/mine.wxml, pages/mine/mine.wxss]
tech-stack:
  added: []
  patterns: [CSV parsing with quoted fields, stack-based tree reconstruction, duplicate name resolution]
key-files:
  created: []
  modified: [utils/csv.js, pages/mine/mine.js, pages/mine/mine.wxml, pages/mine/mine.wxss]
decisions:
  - "Inlined generateUUID in csv.js to keep the CSV utility self-contained (mine page uses its own import from utils/uuid.js)"
  - "Placed import button above settings cells in mine page for visibility"
metrics:
  completed: "2026-05-07T18:15:00Z"
  duration: "29454s"
---

# Phase 4 Plan 02: CSV Import Utility and Mine Page Entry Point Summary

## One-liner

CSV import utility that reconstructs nested tree from indent-based hierarchy, with duplicate name suffix resolution and entry point on mine page via wx.chooseMessageFile.

## Tasks Completed

### Task 1: CSV import utility (utils/csv.js — extend)

Extended `utils/csv.js` with `importCSVToChecklist(csvString, existingNames)` function.

**Implementation details:**
- `parseCSVField(raw)` — reverses CSV escaping (strips surrounding quotes, un-doubles internal quotes)
- `parseCSVLine(line)` — character-by-character CSV line parser respecting quoted fields
- `getUniqueTitle(title, existingNames)` — appends " (N)" suffix incrementally until title is unique
- `generateUUID()` — inlined UUID generator for self-contained utility
- `importCSVToChecklist(csvString, existingNames)` — main import function:
  - Guards: empty/null input, non-string type, >1MB size, missing required columns
  - Parses CSV header row to build column index map
  - Extracts checklist_title and checklist_desc metadata rows
  - Parses item rows with indent, title, and checked columns
  - Rebuilds tree using stack-based parent tracking: maintains `[{indent, item}]` stack, pops until finding correct parent level, adds as child or root
  - Returns null on malformed CSV (missing title, non-integer indent, missing required columns)
  - Returns checklist object with `categoryId: 'default'`, fresh UUIDs, and current timestamps

**Round-trip verified:** Export a checklist to CSV, then import it back — tree structure, titles, and checked states all preserved.

### Task 2: Import entry point (mine page)

**Mine page (pages/mine/mine.js):**
- Added `require('../../utils/csv')` for `importCSVToChecklist`
- Added `require('../../utils/uuid')` for `generateUUID`
- Added `onImportCSV()` handler:
  - Calls `wx.chooseMessageFile({ count: 1, type: 'file', extension: ['csv'] })`
  - Guards file size >1MB with error toast
  - Reads file via `wx.getFileSystemManager().readFileSync(filePath, 'utf8')`
  - Gets existing checklist names from `wx.getStorageSync('checklists')`
  - Calls `importCSVToChecklist(csvContent, existingNames)`
  - On success: pushes to checklists array, saves with `wx.setStorageSync('checklists', checklists)`, shows success toast
  - On failure: shows error toast, does not modify storage

**Mine page UI (pages/mine/mine.wxml):**
- Added `<view class="import-btn" bindtap="onImportCSV">导入 CSV</view>` in settings section

**Mine page CSS (pages/mine/mine.wxss):**
- `.import-btn`: styled with TDesign blue `#0052d9` background, white text, rounded corners, matching minimalist design

## Deviations from Plan

None - plan executed exactly as written.

## How to verify

1. **CSV utility:** Run `node -e "const csv = require('./utils/csv'); const result = csv.importCSVToChecklist('', []); console.log(result === null ? 'PASS' : 'FAIL');"` — empty input returns null

2. **Round-trip:** Export a checklist, then import the CSV back — verify nested structure is preserved with correct indent-based hierarchy

3. **Duplicate names:** Import a CSV with title matching an existing checklist — verify " (1)" suffix is appended

4. **Mine page:** Open mine page, tap "导入 CSV" button — should open file picker restricted to .csv files

5. **Invalid CSV:** Import a malformed CSV — should show "导入失败" toast without modifying storage

## Threat Surface Scan

| Flag | File | Description |
|------|------|-------------|
| threat_file_import | utils/csv.js | CSV import parses untrusted external file input — mitigated with size guard (1MB), column validation, parse-then-write (storage untouched until parse succeeds) |

## Files Modified

- `utils/csv.js` — extended with importCSVToChecklist and helper functions
- `pages/mine/mine.js` — added onImportCSV handler
- `pages/mine/mine.wxml` — added import CSV button
- `pages/mine/mine.wxss` — added import button styles

## Known Stubs

None — all functionality is fully implemented.

## Commits

- `9d5426d` feat(04-02): add importCSVToChecklist to utils/csv.js
- `b2a0b00` feat(04-02): add import CSV button to mine page

## Self-Check: PASSED
