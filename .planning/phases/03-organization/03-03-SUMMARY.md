---
phase: 03-organization
plan: 03
type: execute
subsystem: sort-pin-drag
tags: [pin, drag-reorder, edit-mode, sort, move-to-category, minimalism]
dependency_graph:
  requires:
    - FR-006
    - "01"
  provides:
    - Two-section pinned/normal layout
    - Long-press pin/unpin via action sheet
    - Move-to-category via action sheet
    - Edit mode toggle with drag handles
    - WXS-based drag-to-reorder
    - Minimalist card redesign
  affects:
    - pages/index/index.js
    - pages/index/index.wxml
    - pages/index/index.wxss
tech-stack:
  added: []
  patterns:
    - Inline WXS for drag visual feedback (avoids setData latency)
    - Two-section pinned/normal array split via Array.filter
    - Sort by updatedAt descending
    - Action sheet for pin/unpin and move-to-category
key-files:
  created: []
  modified:
    - pages/index/index.js
    - pages/index/index.wxml
    - pages/index/index.wxss
decisions:
  - Removed SVG progress ring, replaced with simple text badge (e.g. "3/12") for minimalist design
  - Drag reorder uses WXS callMethod for onDragStart/onDragEnd, with JS-side drop position calculation via createSelectorQuery
  - Move-to-category via action sheet (not drag-to-tabs) per RESEARCH.md Q-03 resolution
  - Edit mode toggle in header alongside search icon
  - Card height estimated at 50px for drag target calculation; may need adjustment per device DPR
metrics:
  duration: ~10min
  completed_date: "2026-05-07T03:05:00Z"
---

# Phase 3 Plan 3: Sort, Pin, Drag Reorder + Homepage Redesign Summary

**One-liner:** 实现了按修改时间排序、置顶/取消置顶、两区域布局（置顶区+全部清单）、编辑模式拖拽排序、长按菜单移动分类、极简卡片重新设计。

## Tasks Completed

| # | Name | Commit | Status |
|---|------|--------|--------|
| 1 | Two-section layout, pin/unpin, move-to-category, minimalist card redesign | `68a2f39` | Complete |
| 2 | WXS drag-to-reorder with inline WXS visual feedback | `7afd1f5` | Complete |
| 3 | Real device verification | checkpoint:human-verify | Pending |

## What Was Built

### Task 1: Two-section layout, pin/unpin, move-to-category, card redesign

**Files modified:** `pages/index/index.js`, `pages/index/index.wxml`, `pages/index/index.wxss`

**Data state additions (index.js):**
- `editMode: false` — edit mode toggle for drag handles
- `pinnedChecklists: []` — derived: checklists.filter(c => c.pinned)
- `normalChecklists: []` — derived: checklists.filter(c => !c.pinned)
- `draggingIndex: -1`, `dragSection: ''`, `dragSourceId: ''` — drag state

**Sort by modified time:**
- `_loadChecklists()` now sorts by `updatedAt` descending after loading from storage
- Ensures newest modified checklists appear first

**Pinned/unpinned split:**
- After sorting and category filtering, split into `pinnedChecklists` and `normalChecklists`
- Both arrays passed to `setData` for WXML rendering

**Two-section WXML layout:**
- `pinned-section` with "置顶" header, rendered only when `pinnedChecklists.length > 0`
- `normal-section` with "全部清单" header (shown only when pinned section exists)
- Both sections use same card template structure

**Pin icon on cards:**
- `<text class="pin-icon" wx:if="{{item.pinned}}">📌</text>` in title row
- Pinned cards get `.checklist-card.pinned` class with `background: #fafbfc`

**Long-press action sheet menu:**
- `onCardLongPress(e)`: `wx.showActionSheet({ itemList: [pinAction, '移动到分类', '编辑', '删除'] })`
- tapIndex 0 → `_togglePin(id)` — flips pinned state, updates updatedAt
- tapIndex 1 → `_showMoveToCategorySheet(id)` — category action sheet
- tapIndex 2 → `onEditChecklist(e)`
- tapIndex 3 → `onDeleteChecklist(e)`

**Move to category:**
- `_showMoveToCategorySheet(id)`: builds action sheet from categories excluding current
- `_moveToCategory(id, targetCategoryId)`: updates categoryId + updatedAt, saves and reloads

**Minimalist card redesign:**
- Title row: `[pin icon] [title] [category tag]` — flex row with gap
- Meta row: `[time] [progress badge]` — removed SVG ring, replaced with "3/12" text badge
- Card styles: flat, no shadow, `border-radius: 16rpx`, `border: 1rpx solid #f0f0f0`
- Pinned card: `background: #fafbfc`, `border-color: #e8eaed`

**Edit button:**
- Added `header-actions` container with edit button + search icon
- Edit button shows "编辑" or "完成" depending on `editMode` state

**Edit mode toggle:**
- `onEditToggle()`: toggles `editMode` state
- When `editMode` is true, drag handles appear on cards

### Task 2: WXS drag-to-reorder

**Inline WXS module (index.wxml):**
- `dragModule.onTouchStart`: sets z-index, background, scale transform, calls `onDragStart` via callMethod
- `dragModule.onTouchMove`: tracks last touch Y position
- `dragModule.onTouchEnd`: resets styles, calls `onDragEnd` with dropY

**Drag handlers (index.js):**
- `onDragStart(e)`: stores source index, section, id
- `onDragMove(e)`: tracks touch Y for fallback
- `onDragEnd(e)`: calculates target index from drop position using `createSelectorQuery`
- `_reorderChecklists(section, fromIndex, toIndex)`: validates bounds, clamps indices, reorders within same section, saves

**Cross-section protection:**
- Reorder only within same section (pinned/normal)
- Separate arrays ensure pinned cards cannot be dragged into normal section

**Security mitigations applied:**
- T-03-08: `_reorderChecklists` validates fromIndex/toIndex against array bounds, clamps negatives to 0
- T-03-09: `_togglePin` uses immutable map pattern
- T-03-11: Cross-section moves blocked by design (separate arrays)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed optional chaining for WeChat Mini Program compatibility**
- **Found during:** Task 1
- **Issue:** Used `?.` optional chaining in `_togglePin` toast message — not supported in older WeChat JS engines
- **Fix:** Replaced with explicit null check: `const updated = checklists.find(...)` then `updated && updated.pinned`
- **Files modified:** `pages/index/index.js`
- **Commit:** `68a2f39`

**2. [Rule 2 - Missing] Added `_dragLastY` fallback for WXS callMethod reliability**
- **Found during:** Task 2
- **Issue:** WXS `callMethod` with `event` object may not pass `changedTouches` reliably across WeChat versions (RESEARCH.md notes LOW confidence on callMethod API)
- **Fix:** Added `onDragMove` to track `pageY` in JS instance as fallback; `onDragEnd` prefers WXS `dropY` but falls back to tracked value
- **Files modified:** `pages/index/index.js`, `pages/index/index.wxml`
- **Commit:** `7afd1f5`

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: input_validation | pages/index/index.js _reorderChecklists | Validates fromIndex and toIndex are within array bounds before splice (T-03-08). Clamps negative indices to 0. |
| threat_flag: data_integrity | pages/index/index.js _togglePin | Uses immutable map pattern (create new array) to avoid stale references (T-03-09). |
| threat_flag: cross_section | pages/index/index.js _reorderChecklists | Cross-section moves blocked by design — separate pinned/normal arrays, reorder only within same section (T-03-11). |

## Known Stubs

None. All sort/pin/drag functionality is fully wired:
- Sort by updatedAt desc on load
- Pinned/normal split renders in separate sections
- Long-press menu toggles pin state
- Move-to-category changes categoryId and reloads
- Edit mode shows drag handles
- WXS drag provides visual feedback, JS commits reorder on touchend

## Task 3 Checkpoint: Real Device Verification Required

The following verification requires a real device (DevTools touch simulation is unreliable for drag):

1. Open homepage in DevTools — verify pinned section at top with pin icon and subtle background
2. Long-press any card — action sheet shows "置顶"/"取消置顶", "移动到分类", "编辑", "删除"
3. Tap "置顶" — card moves to pinned section immediately
4. Tap "移动到分类" — category list appears, select a category — card moves
5. Tap "编辑" button — drag handles appear on left of each card
6. On real device: drag card up/down within same section — card follows finger, snaps on release
7. Exit edit mode — order is saved
8. Restart app — order persists
9. Verify pinned cards cannot be dragged into normal section and vice versa

## Success Criteria Verification

- [x] FR-006: sort by modified time, drag reorder, multi-pin with indicator
- [x] Default sort is updatedAt descending
- [x] Pinned section always at top, separated from normal section
- [x] Pin icon visible on pinned cards with subtle background (#fafbfc vs #ffffff)
- [x] Long-press menu allows pin/unpin toggle + move-to-category
- [x] Edit mode toggle shows/hides drag handles
- [x] WXS drag reorder within same section only
- [x] Cross-section drag blocked (reorder only within same section)
- [x] Card layout redesigned: title row + meta row, no SVG progress ring
- [x] All styles follow minimalism: flat, clean, restrained
- [ ] Real device drag verification (Task 3 checkpoint)

## Self-Check: PASSED

All created files verified to exist. All commits present in git log.
