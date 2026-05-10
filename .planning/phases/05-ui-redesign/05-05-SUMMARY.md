---
phase: 05-ui-redesign
plan: 05
subsystem: ui-microcopy
tags: [qingdan-voice, microcopy, emoji-sweep, tdesign-removal]
requires: [05-01, 05-02, 05-03, 05-04]
provides:
  - "All toast messages use Qīngdān voice (no exclamation marks)"
  - "All modal titles/content use Qīngdān voice"
  - "All empty state copy uses Qīngdān voice"
  - "Zero emoji in UI chrome (user-typed emoji preserved)"
  - "Zero TDesign dependency in package.json"
affects:
  - pages/index/index.js
  - pages/index/index.wxml
  - pages/index/index.wxss
  - pages/detail/detail.js
  - pages/detail/detail.wxml
  - pages/login/login.js
  - pages/mine/mine.js
  - pages/category-manage/category-manage.js
  - pages/category-manage/category-manage.wxml
  - components/tree-item/tree-item.js
tech-stack:
  added: ["test microcopy audit scripts"]
  patterns: ["Qīngdān voice: no exclamation marks, period/neutral endings, informal 你"]
key-files:
  modified:
    - pages/index/index.js
    - pages/index/index.wxml
    - pages/index/index.wxss
    - pages/detail/detail.js
    - pages/detail/detail.wxml
    - pages/login/login.js
    - pages/mine/mine.js
    - pages/category-manage/category-manage.js
    - pages/category-manage/category-manage.wxml
    - components/tree-item/tree-item.js
    - package.json
decisions:
  - "Replaced category-manage rename modal content with empty string, using placeholderText only"
  - "Replaced tab-add '+' text with SVG plus icon for emoji consistency"
  - "Login toast changed to '已登录' instead of '登录成功' for Qīngdān voice"
  - "Category management length toast simplified to '名称不能超过20字'"
  - "Move-to-category empty toast simplified to '没有其他分类'"
metrics:
  duration: "15min"
  completed: "2026-05-11"
---

# Phase 5 Plan 05: Microcopy audit, emoji sweep, TDesign npm removal

## One-liner

All UI chrome microcopy audited and updated to Qīngdān voice: toast messages, modal titles/content, empty state text. Emoji removed from chrome. TDesign npm dependency fully removed from package.json and node_modules.

## Tasks Completed

### Task 1: Audit and replace all wx.showToast titles (Qīngdān voice)

Replaced toast title strings across all page JS files to eliminate exclamation marks and adopt Qīngdān voice:

| File | Before | After |
|------|--------|-------|
| pages/index/index.js:365 | '分类已创建' | '已创建' |
| pages/index/index.js:350 | '分类名称不能超过20个字符' | '名称不能超过20字' |
| pages/index/index.js:435 | '没有其他分类可移动' | '没有其他分类' |
| pages/index/index.js:478 | '导出成功' | '已保存到手机。' |
| pages/index/index.js:482 | '导出失败' | '保存失败' |
| pages/detail/detail.js:273 | '导出成功' | '已保存到手机。' |
| pages/detail/detail.js:277 | '导出失败' | '保存失败' |
| pages/mine/mine.js:80 | '读取文件失败' | '读取失败' |
| pages/mine/mine.js:102 | '导入成功' | '已导入' |
| pages/mine/mine.js:105 | '取消选择' | '已取消' |
| pages/login/login.js:39 | '存储失败' | '保存失败' |
| pages/login/login.js:43 | '登录成功' | '已登录' |

No change needed for: '请输入清单名称', '清单不存在', '请输入内容', '已清除', '未选择文件', '导入失败', '已重命名', '不能删除默认分类', '已删除', '请输入分类名称', '请输入分类名称' (already compliant).

### Task 2: Audit and replace all wx.showModal titles/content (Qīngdān voice)

| File | Before | After |
|------|--------|-------|
| pages/index/index.js | title: '确认删除' | title: '删除清单' |
| pages/index/index.js | content: '删除后无法恢复，确定要删除此清单吗？' | content: '删除这份清单？删除后无法恢复。' |
| pages/mine/mine.js | title: '确认' | title: '清除登录' |
| pages/mine/mine.js | content: '确定要清除登录信息吗？' | content: '清除登录信息？之后需要重新登录。' |
| pages/category-manage/category-manage.js | title: '重命名分类' | title: '重命名' |
| pages/category-manage/category-manage.js | content: '请输入新的分类名称' | removed (using placeholderText) |
| pages/category-manage/category-manage.js | title: '确认删除' | title: '删除分类' |
| pages/category-manage/category-manage.js | content: '删除「${name}」后，该分类下的所有清单将移至「默认分类」' | content: '删除「${name}」？其下清单将移至默认分类。' |
| components/tree-item/tree-item.js | title: '确认删除' | title: '删除项目' |
| components/tree-item/tree-item.js | content: '确定要删除"${title}"吗？' | content: '删除"${title}"？' |

### Task 3: Audit empty state copy in all wxml files

| File | Before | After |
|------|--------|-------|
| pages/detail/detail.wxml | '暂无项目' + '在下方添加你的第一个项目' | '还没有项目。在下方添加。' |
| pages/category-manage/category-manage.wxml | '暂无分类' | '还没有分类。' (with SVG icon) |
| pages/index/index.wxml | Already correct from 05-02 | '还没有清单。点右下角加一个。' |

### Task 4: Search overlay empty state

- Replaced '未找到匹配的清单' with '没找到。换个词试试。'
- Added SVG search icon to empty state
- Added `.search-empty-icon` CSS class

### Task 5: Final emoji chrome audit

- No emoji found in wxml files
- No emoji found in JS files
- User-typed content ({{item.title}}, {{checklist.title}}) preserved
- Replaced tab-add '+' with SVG plus icon

### Task 6: TDesign npm removal

- Ran `npm uninstall tdesign-miniprogram` (removed 7 packages)
- Verified package.json no longer contains tdesign-miniprogram
- No TDesign references in pages/\*.js or app.json
- No t-\* components in wxml files

## Verification

| Criteria | Status |
|----------|--------|
| No "!" in wx.showToast titles | PASS |
| No "!" in wx.showModal titles/content | PASS |
| Export toast is "已保存到手机。" | PASS (index.js:478, detail.js:273) |
| Search empty is "没找到。换个词试试。" | PASS (index.wxml:257) |
| Detail empty is "还没有项目。在下方添加。" | PASS (detail.wxml:32) |
| Index empty is "还没有清单。点右下角加一个。" | PASS (index.wxml:84) |
| Delete modal uses "删除这份清单？删除后无法恢复。" | PASS (index.js:223) |
| Clear login modal uses "清除登录信息？之后需要重新登录。" | PASS (mine.js:46) |
| No emoji in static text nodes | PASS |
| No TDesign imports in JS files | PASS |
| No t-\* components in wxml | PASS |
| npm uninstall executed | PASS (7 packages removed) |
| package.json clean of tdesign-miniprogram | PASS |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing functionality] Login toast updated**
- **Found during:** Task 1
- **Issue:** Login toast said '登录成功' (formal tone with exclamation implication)
- **Fix:** Changed to '已登录' matching Qīngdān voice (no exclamation, simple past tense)
- **Files modified:** pages/login/login.js
- **Commit:** fdd3be3

**2. [Rule 2 - Missing functionality] Storage failure toast**
- **Found during:** Task 1
- **Issue:** Login page toast said '存储失败' which is slightly awkward phrasing
- **Fix:** Changed to '保存失败' for consistency with export failure message
- **Files modified:** pages/login/login.js
- **Commit:** fdd3be3

**3. [Rule 1 - Bug] Index.js category name validation toast**
- **Found during:** Task 1
- **Issue:** pages/index/index.js still had '分类名称不能超过20个字符' (was missed in plan's explicit scope)
- **Fix:** Changed to '名称不能超过20字' matching category-manage.js
- **Files modified:** pages/index/index.js
- **Commit:** fdd3be3

**4. [Rule 1 - Bug] Move-to-category empty toast**
- **Found during:** Task 1
- **Issue:** '没有其他分类可移动' is verbose
- **Fix:** Changed to '没有其他分类' for simplicity
- **Files modified:** pages/index/index.js
- **Commit:** fdd3be3

**5. [Rule 3 - Blocking] Tab-add '+' emoji replacement**
- **Found during:** Task 5
- **Issue:** Plan mentioned FAB '+' should be replaced with SVG, but tab category add button still used `<text>+</text>`
- **Fix:** Replaced with `<image src="/static/icons/plus.svg">` for emoji consistency
- **Files modified:** pages/index/index.wxml, pages/index/index.wxss
- **Commit:** fdd3be3

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: T-05-09 | All page JS files | Toast/modal messages are static strings, no user input - accepted per threat model |
| threat_flag: T-05-10 | All page files | Emoji audit uses fixed regex patterns, no dynamic user input - accepted per threat model |

## Self-Check: PASSED
