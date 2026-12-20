# Coding Conventions

**Analysis Date:** 2026-05-21

## Naming Patterns

**Files:**
- kebab-case for directories: `pages/index/`, `pages/detail/`, `components/tree-item/`
- Matching name for page files: `index.js`, `index.wxml`, `index.wxss`, `index.json`
- Test files: `test-<feature>.js` in `test/` directory

**Functions:**
- CamelCase for methods. Public/entry handlers use `on` prefix: `onLoad`, `onShow`, `onTabTap`, `onCardLongPress`, `onToggleItem`, `onCollapseItem`, `onDeleteItem`, `onNewItemInput`, `onAddItem`, `onSearchInput`, `onSearchConfirm`, `onSearchCancel`
- Private/internal helpers use underscore prefix: `_loadChecklists`, `_saveChecklists`, `_deleteChecklist`, `_computeProgress`, `_formatTime`, `_checkAllComplete`, `_updateAllComplete`, `_computeParentState`, `_ensureDefaultCategory`, `_migrateChecklists`, `_togglePin`, `_reorderChecklists`, `_showMoveToCategorySheet`, `_moveToCategory`, `_exportChecklistCSV`, `_addItem`, `_deleteItem`

**Variables:**
- CamelCase for local variables and data properties: `checklists`, `newChecklistTitle`, `activeCategoryId`, `draggingIndex`
- Underscore-prefixed for computed/enriched properties in data: `_percent`, `_checked`, `_total`, `_formattedTime`, `_categoryName`
- Private instance properties on `this` use underscore: `this._dragSource`, `this._dragLastY`

**Types:**
- No TypeScript used. Plain JavaScript (ES5/ES6 mix).

## Code Style

**Formatting:**
- No linter or formatter configuration detected (no `.eslintrc`, `.prettierrc`, `biome.json`, etc.)
- 2-space indentation throughout
- Semicolons used consistently at end of statements
- `var` used in utility files (`utils/csv.js`, `utils/search.js`), `const`/`let` used in page files

**Function style:**
- Pages use `function` declarations for callbacks: `this._loadChecklists = function() {}` or `method() { ... }`
- Arrow functions used inline for callbacks: `.map((c) => ...)`, `.filter(c => c.pinned)`
- Utility files consistently use `var` and traditional `function` syntax (ES5-compatible)

**String quotes:**
- Single quotes used throughout for strings in JS
- Template literals used for interpolation: `` `${mm}-${dd}` ``, `` `删除「${category.name}」？` ``

## Import Organization

**Order:**
1. `const app = getApp()` — always first when present
2. Destructured `require()` calls for utilities
3. No other import groups

**Pattern:**
```js
const app = getApp();
const { generateUUID } = require('../../utils/uuid');
const { exportChecklistToCSV } = require('../../utils/csv');
const { searchChecklists } = require('../../utils/search');
```

**Path Aliases:** None used. All imports are relative paths (`../../utils/...`).

**Module exports:** CommonJS style — `module.exports = { name: name }`

## Data Binding Patterns

**Page data initialization:**
All page data is declared in `Page({ data: { ... } })` at the top of the file. State is grouped by feature with comments as separators (e.g., `// category state`, `// sort/pin/edit state`, `// drag state`).

**State updates:** Always via `this.setData({ ... })`. Never mutate `this.data` directly except for private scratch variables (`this._dragSource`).

**Computed/enriched data:** Private properties (prefixed with `_`) are computed during `_loadChecklists()` and stored alongside the raw data. Example in `pages/index/index.js`:
```js
return {
  ...c,
  _percent: progress.percent,
  _checked: progress.checked,
  _total: progress.total,
  _formattedTime: this._formatTime(c.updatedAt),
  _categoryName: cat ? cat.name : '默认分类',
  pinned: c.pinned || false,
};
```

## Conditional Rendering Approach

**Primary pattern:** `wx:if` for toggleable elements. Used consistently across all WXML files.

- `wx:if` / `wx:elif` / `wx:else` for mutually exclusive branches:
  ```xml
  <view wx:if="{{filteredChecklists.length === 0}}" class="empty-state">...</view>
  ```
- Inline `wx:if` for conditional sub-elements:
  ```xml
  <image src="/static/icons/pin.svg" class="icon-pin" wx:if="{{item.pinned}}" />
  ```
- Compound conditions: `wx:if="{{node.children && node.children.length > 0 && !node.collapsed}}"`

**Event binding:**
- `bind:tap="handler"` or `bindtap="handler"` — both forms used interchangeably
- `catch:tap="handler"` — used for event propagation blocking (checkbox tap in tree-item, overlay tap-close)
- `bind:longpress` / `bindlongpress` — both forms used for long-press actions
- `catch:touchmove="stopPropagation"` — used on overlay modals to prevent background scroll

## List Rendering

**Pattern:** `wx:for="{{array}}" wx:key="id"` used consistently. The `id` field is always the unique key.

- Index page cards: `wx:for="{{pinnedChecklists}}" wx:key="id"`
- Detail page tree items: `wx:for="{{checklist.items}}" wx:key="id" wx:for-item="node"`
- Tree-item component recursive: `wx:for="{{node.children}}" wx:key="id" wx:for-item="child"`

## Event Handler Naming

**Convention:** `on` + verb + target pattern for user-facing handlers:
- `onTabTap`, `onChecklistTap`, `onCardLongPress`, `onSearchInput`, `onSearchConfirm`, `onSearchCancel`, `onSearchIconTap`, `onCreateChecklist`, `onConfirmCreate`, `onEditChecklist`, `onDeleteChecklist`, `onToggleItem`, `onCollapseItem`, `onNewItemInput`, `onAddItem`, `onShowCategoryPicker`, `onCategorySelect`, `onDragStart`, `onDragMove`, `onDragEnd`

**Private helpers:** `_` + verb + noun:
- `_loadChecklists`, `_saveChecklists`, `_deleteChecklist`, `_computeProgress`, `_formatTime`, `_checkAllComplete`, `_updateAllComplete`, `_computeParentState`, `_ensureDefaultCategory`, `_migrateChecklists`, `_togglePin`, `_reorderChecklists`, `_addItem`, `_deleteItem`

**Dialog handlers:** `onClose` + dialog name / `onCancel` + action name:
- `onCloseCreateDialog`, `onCloseEditDialog`, `onCancelCreateCategory`

## Component API Contracts

**tree-item component** (`components/tree-item/tree-item.js`):

**Properties (inputs):**
| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `node` | Object | `null` | Tree node with `id`, `title`, `checked`, `indeterminate`, `children`, `collapsed` |
| `depth` | Number | `0` | Nesting depth for indentation |

**Events (outputs):**
| Event | Detail | Triggered by |
|-------|--------|--------------|
| `toggle` | `{ id: string }` | Leaf node checkbox tap |
| `collapse` | `{ id: string }` | Parent chevron tap |
| `delete` | `{ id: string }` | Confirm delete modal |

**Recursive usage:** The component references itself via `"tree-item-child": "./tree-item"` in `tree-item.json`. Child events are forwarded:
```js
onChildToggle(e) {
  this.triggerEvent('toggle', e.detail);
}
```

**Indentation:** Applied via inline style in WXML: `style="padding-left: {{depth * 40}}rpx;"`

## CSS Variable Usage

**Design tokens** are defined in `app.wxss` under `:root`. All CSS uses design tokens exclusively — no hardcoded color values in most stylesheets.

**Color variables (always used via `var()`):**
- `--paper` (`#F8F4EC`) — app background
- `--paper-deep` (`#F0EADC`) — nested/pressed background
- `--surface` (`#FFFFFF`) — cards, sheets, modals
- `--surface-alt` (`#FAF7F1`) — striped row, pinned cards
- `--ink`, `--ink-2`, `--ink-3`, `--ink-4` — warm-neutral text hierarchy
- `--hairline`, `--hairline-2` — row separators
- `--accent` (`#D6492A`) — primary CTA, terracotta
- `--accent-soft` (`#FBE8E0`) — tinted backgrounds
- `--accent-ink` (`#FFFFFF`) — text on accent
- `--done` (`#7A8B6E`) — sage for "done" state
- `--warn`, `--danger`, `--info` — semantic colors

**Spacing variables:** `--s-0` through `--s-10` (4px base). Used in some styles but most styles use hardcoded `rpx` values.

**Radius variables:** `--radius-1` (4px) through `--radius-4` (16px), `--radius-pill` (999px). Used for cards (`var(--radius-3)`), modals (`var(--radius-4)`), tabs (`var(--radius-pill)`).

**Font variables:** `--font-sans`, `--font-cn`, `--font-mono`. Type classes (`.qd-body`, `.qd-title`, `.qd-small`, etc.) apply font size + weight + line-height together.

**Shadow variables:** `--shadow-1` through `--shadow-pop`, `--shadow-inset`. Used on cards and FAB.

**Motion variables:** `--ease-standard`, `--dur-fast`, `--dur-base`. Used in some transitions.

**Consistency note:** `app.wxss` and `pages/index/index.wxss` consistently use CSS variables. `pages/detail/detail.wxss` uses variables for most properties but has minor inconsistencies (hardcoded `border-radius: 24rpx`, `font-weight: 600` in some places).

**SVG icon sizing:** Icons use `width`/`height` in `px` (not `rpx`), typically 16-24px. Example: `.fab-icon-svg { width: 24px; height: 24px; }`

**Tint color:** `tintColor` property used on `<image>` elements for SVG recoloring:
```css
.icon-pin { tintColor: var(--accent); }
```

## Microcopy Conventions

**Toast messages:** No exclamation marks. Period ending for confirmations: `'已保存到手机。'`
- Success: `'已登录'`, `'已创建'`, `'已导入'`, `'已重命名'`, `'已删除'`, `'已置顶'`, `'已取消置顶'`
- Error: `'保存失败'`, `'导入失败'`, `'读取失败'`, `'清单不存在'`
- Warning: `'不能删除默认分类'`, `'没有其他分类'`
- Validation: `'请输入清单名称'`, `'请输入内容'`, `'请输入分类名称'`, `'名称不能超过20字'`

**Modal confirmations:** Question-form endings: `'删除这份清单？删除后无法恢复。'`, `'删除「${name}」？其下清单将移至默认分类。'`

**Empty state messages:** Conversational, directive: `'还没有清单。点右下角加一个。'`, `'还没有项目。在下方添加。'`

**Audit scripts:** Two manual audit scripts in `test/` directory validate these conventions:
- `test/test-modal-microcopy.js` — checks for exclamation marks in modal titles/content
- `test/test-toast-microcopy.js` — checks for exclamation marks and emoji in toast titles

## Error Handling

**Strategy:** Toast-based user notification with modal confirmation for destructive actions.

**Patterns:**
- Validation failures: `wx.showToast({ title: '...', icon: 'none' })`
- Destructive actions: `wx.showModal` with confirm/cancel
- Import failures: Toast with `icon: 'error'`
- Storage errors: try/catch around `wx.setStorageSync`, toast on failure

**Example from `pages/detail/detail.js`:**
```js
try {
  wx.setStorageSync('checklists', checklists);
} catch (e) {
  console.error('Storage save failed:', e);
  wx.showToast({ title: '存储失败: ' + (e.errMsg || e.message || '未知'), icon: 'none', duration: 3000 });
  return;
}
```

**Example from `pages/login/login.js`:**
```js
try {
  wx.setStorageSync('userInfo', userInfo);
} catch (e) {
  wx.showToast({ title: '保存失败', icon: 'none' });
  return;
}
```

## Logging

**Framework:** Native `console` object.

**Patterns:**
- `console.error('Storage save failed:', e)` — for storage/IO failures
- `console.error('Write temp file failed:', e)` — for file system operations
- `console.warn('Failed to cleanup temp file:', tempPath, e)` — for non-critical cleanup failures

**No structured logging:** Uses plain console methods. No log levels or formatting.

## Comments

**When to Comment:**
- JSDoc-style header comments for utility modules (`utils/csv.js`, `utils/search.js`)
- Inline comments for state groupings in page data declarations (`// category state`, `// sort/pin/edit state`)
- Threat mitigation comments (`// Threat mitigation (T-03-05)`)
- Guard/clamp comments for edge case handling (`// Guard: validate indices (T-03-08 mitigation)`)

**JSDoc/TSDoc:**
- Used in utility files for module-level documentation:
```js
/**
 * CSV export utility for checklist data.
 *
 * exportChecklistToCSV(checklist) — produces valid CSV with indent-based hierarchy
 */
```

## Function Design

**Size:** Functions typically 10-30 lines. Complex operations split into helper methods.

**Parameters:**
- Event handlers receive `e` (event object), access data via `e.detail`, `e.currentTarget.dataset`
- Private helpers receive domain-specific parameters (id, checklist, etc.)

**Return Values:**
- Event handlers: None (side-effect only, call `setData` or `wx.*` APIs)
- Private helpers: Return computed values (transformed arrays, objects)

## Module Design

**No barrel files.** Each module exports only its public API.

**Utility files:** Single function or closely related functions exported:
- `utils/uuid.js` — `{ generateUUID }`
- `utils/search.js` — `{ searchChecklists, matchItems }`
- `utils/csv.js` — `{ exportChecklistToCSV, importCSVToChecklist }`

**Page files:** Single `Page({ ... })` call per file. No exported functions.

**Component files:** Single `Component({ ... })` call per file.

## Page Lifecycle Usage

| Lifecycle | Files | Purpose |
|-----------|-------|---------|
| `onLoad` | All pages | Initial setup, auth check, data load |
| `onShow` | `index`, `detail`, `mine` | Refresh data from storage on return |

**Safe area handling:** `statusBarHeight` retrieved via `wx.getSystemInfoSync()` in `onLoad` of `index` and `detail` pages, applied as inline style padding.

## WXS (WeiXin Script) Usage

**Purpose:** Performance-critical touch event handling in view layer.

**Location:** `pages/index/index.wxml` — inline `<wxs module="dragModule">` for drag-and-drop.

**Pattern:**
```xml
<wxs module="dragModule">
  var lastY = 0;

  function onTouchStart(event) {
    var instance = event.instance;
    var dataset = instance.getDataset();
    // ...
    event.instance.callMethod('onDragStart', { ... });
  }

  module.exports = {
    onTouchStart: onTouchStart,
    onTouchMove: onTouchMove,
    onTouchEnd: onTouchEnd
  };
</wxs>
```

**Key characteristics:**
- WXS runs natively in view layer (separate from page JS thread)
- Uses `var` syntax (ES5-compatible)
- Calls back to page methods via `event.instance.callMethod()`

---

*Convention analysis: 2026-05-21*
