# Coding Conventions

**Analysis Date:** 2026-05-11

## Naming Patterns

**Files:**
- kebab-case for directories: `pages/index/`, `pages/detail/`, `components/tree-item/`
- Matching name for page files: `index.js`, `index.wxml`, `index.wxss`, `index.json`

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
|-------|--------|-------------|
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

**Design tokens** are defined in `app.wxss` under `:root`. All CSS uses design tokens exclusively — no hardcoded color values.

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

**Spacing variables:** `--s-0` through `--s-10` (4px base). Not widely adopted yet — most styles use hardcoded `rpx` values.

**Radius variables:** `--radius-1` (4px) through `--radius-4` (16px), `--radius-pill` (999px). Used for cards (`var(--radius-3)`), modals (`var(--radius-4)`), tabs (`var(--radius-pill)`).

**Font variables:** `--font-sans`, `--font-cn`, `--font-mono`. Type classes (`.qd-body`, `.qd-title`, `.qd-small`, etc.) apply font size + weight + line-height together.

**Shadow variables:** `--shadow-1` through `--shadow-pop`, `--shadow-inset`. Used on cards and FAB.

**Motion variables:** `--ease-standard`, `--dur-fast`, `--dur-base`. Not yet widely adopted in component styles.

**Consistency note:** `app.wxss` and `pages/index/index.wxss` consistently use CSS variables. `pages/detail/detail.wxss` mostly uses variables but hardcodes `border-radius: 24rpx` and `font-weight: 600` instead of `var(--radius-4)` and `var(--fw-semi)`.

**SVG icon sizing:** Icons use `width`/`height` in `px` (not `rpx`), typically 16-24px. Example: `.fab-icon-svg { width: 24px; height: 24px; }`

**Tint color:** `tintColor` property used on `<image>` elements for SVG recoloring:
```css
.icon-pin { tintColor: var(--accent); }
.chevron-svg { tintColor: var(--ink-3); }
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

## Module Design

**No barrel files.** Each module exports only its public API.

**Utility files:** Single function or closely related functions exported:
- `utils/uuid.js` — `{ generateUUID }`
- `utils/search.js` — `{ searchChecklists, matchItems }`
- `utils/csv.js` — `{ exportChecklistToCSV, importCSVToChecklist }`

**Page files:** Single `Page({ ... })` call per file. No exported functions.

## Page Lifecycle Usage

| Lifecycle | Files | Purpose |
|-----------|-------|---------|
| `onLoad` | All pages | Initial setup, auth check, data load |
| `onShow` | `index`, `detail`, `mine` | Refresh data from storage on return |

**Safe area handling:** `statusBarHeight` retrieved via `wx.getSystemInfoSync()` in `onLoad` of `index` and `detail` pages, applied as inline style padding.

---

*Convention analysis: 2026-05-11*
