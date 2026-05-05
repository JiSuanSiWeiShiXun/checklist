---
phase: 02
phase-slug: core-checklist
date: 2026-05-05
type: validation
---

# Phase 02: Core Checklist - Validation Strategy

**Generated:** 2026-05-05
**Test Framework:** Manual preview in WeChat DevTools (no automated test framework for Mini Programs)

## Verification Commands

### FR-002: 清单管理 (Checklist CRUD)

| Behavior | Verification Command | Expected |
|----------|---------------------|----------|
| Create checklist via dialog | `grep -q 't-dialog' pages/index/index.wxml && grep -q 'onCreateChecklist' pages/index/index.js && grep -q 't-input' pages/index/index.wxml` | dialog + input + handler present |
| Edit checklist title | `grep -q 'onEditChecklist' pages/detail/detail.js` | edit handler exists |
| Delete checklist with confirm | `grep -q 'onDeleteChecklist' pages/index/index.js && grep -q 'wx.showModal' pages/index/index.js` | delete handler + modal confirm |
| Checklist cards on home | `grep -q 'checklist-card' pages/index/index.wxml || grep -q 'checklist-item' pages/index/index.wxml` | card/item container present |
| Card shows progress bar | `grep -q 't-progress' pages/index/index.wxml` | progress bar component rendered |
| Card shows modified time | `grep -q 'updatedAt\|modifiedTime\|lastModified' pages/index/index.wxml` | time field in card |
| Card shows category label | `grep -q 'category\|分类' pages/index/index.wxml` | category text in card |

### FR-003: 分层结构 (Nested Items)

| Behavior | Verification Command | Expected |
|----------|---------------------|----------|
| Add item via bottom input | `grep -q 'onAddItem' pages/detail/detail.js && grep -q 'fixed.*bottom\|bottom-input\|add-bar' pages/detail/detail.wxml` | add handler + fixed input |
| Check/uncheck leaf items | `grep -q 't-checkbox' pages/detail/detail.wxml || grep -q 'checkbox' pages/detail/detail.wxml` | checkbox component present |
| Nested groups 3+ levels | `grep -q 'tree-item' components/tree-item/tree-item.json` | recursive tree component exists |
| Collapse/expand groups | `grep -q 'onToggle\|onExpand\|onCollapse' pages/detail/detail.js || grep -q 'onToggle' components/tree-item/tree-item.js` | toggle handler exists |
| Parent 3-state checkbox | `grep -q 'indeterminate' components/tree-item/tree-item.wxml || grep -q 'indeterminate' components/tree-item/tree-item.js` | indeterminate prop used |
| Empty state guidance | `grep -q 'empty\|空\|还没有' pages/detail/detail.wxml` | empty state text present |
| All complete banner | `grep -q '全部完成\|allComplete\|all-complete' pages/detail/detail.wxml` | complete banner text |

## Validation Gates

### Wave 0 (Setup)
- [ ] `pages/detail/` directory exists with all 4 files (wxml, wxss, js, json)
- [ ] `components/tree-item/` directory exists with all 4 files
- [ ] `utils/uuid.js` utility file exists
- [ ] `pages/detail/detail` registered in `app.json` pages array
- [ ] TDesign components registered: `t-dialog`, `t-checkbox`, `t-progress`, `t-input` in relevant page JSON files

### Wave 1 (Data Model + Home CRUD)
- [ ] `wx.setStorageSync('checklists', ...)` called in at least one page JS file
- [ ] `wx.getStorageSync('checklists')` called in index.js onLoad or onShow
- [ ] `generateUUID()` or equivalent function exists in utils/uuid.js
- [ ] Home page renders checklist cards (not empty state alone)
- [ ] Delete confirmation uses `wx.showModal`

### Wave 2 (Tree Component + Rendering)
- [ ] `components/tree-item/tree-item.json` has `"tree-item": "./tree-item"` (self-reference for recursion)
- [ ] Tree item accepts `node` prop with `{id, text, checked, children}` structure
- [ ] `t-checkbox` used with `indeterminate` prop for parent nodes
- [ ] Event bubbling via `triggerEvent` in tree-item.js

### Wave 3 (Add/Delete/Complete)
- [ ] Bottom fixed input container present in detail.wxml
- [ ] `bind:longpress` handler on item rows
- [ ] "全部完成" text appears when all items checked
- [ ] Progress bar reaches 100% on complete

## Sampling Rate
- **Per task commit:** Manual preview in WeChat DevTools
- **Per wave merge:** Manual verification of all success criteria for that wave
- **Phase gate:** All 3 waves verified in DevTools preview before marking phase complete
