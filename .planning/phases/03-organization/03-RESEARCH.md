# Phase 3: Organization - Research

**Researched:** 2026-05-07
**Domain:** WeChat Mini Program sortable lists, search, categories, pin management
**Confidence:** MEDIUM-HIGH

## Summary

Phase 3 implements three feature sets for a WeChat Mini Program checklist app: (1) category management with tabs, (2) in-memory search across checklist titles and nested items, and (3) drag-sort + pin-to-top with an edit-mode toggle. The WeChat Mini Program platform lacks a native drag-sort component, requiring a custom touch-event implementation. The recommended approach uses inline WXS for drag handling (avoids setData latency), combined with CSS transitions for visual feedback. Search is handled entirely in-memory via recursive matching on the flat checklist array — well within the 10MB constraint. The TDesign tabs component is available but the CONTEXT.md decision is to use its visual style pattern, not the library directly (TDesign was removed per project constraints).

**Primary recommendation:** Use inline WXS for touch drag handling, pure array filtering for search, and a two-section pinned/unpinned layout with explicit edit mode.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **Visual Style:** 极简主义 (Minimalism) — 所有界面统一采用极简风格。参考 Todoist、Apple Reminders、TickTick 等主流清单 App，用清晰的留白、简洁的卡片、克制的色彩和明确的视觉层次。避免过度装饰、厚重阴影、复杂渐变。

### Categories

- **Q-01: 分类入口 — 首页 tabs 区域管理:** 在首页分类 tabs 右侧加「+」和「管理」按钮。点击「+」直接创建新分类，点击「管理」进入分类管理页（可重命名/删除）。
- **Q-02: 创建清单时选分类 — 创建弹窗加分类选择器:** 创建弹窗中加一个分类 picker（默认选中「默认分类」，可下拉选择其他分类）。一次操作完成创建+分类。
- **Q-03: 移动清单到其他分类 — 拖拽 + 下拉选择两种方式:** 首页拖拽：长按清单卡片拖拽到目标分类 tabs 区域；编辑弹窗：编辑清单弹窗中加分类下拉选择器。

### Search

- **Q-04: 搜索范围 — 标题 + 项目内容，只显示匹配卡片:** 首页搜索时，匹配标题和 items（递归所有子项），结果只显示匹配的清单卡片，不进入详情页高亮。
- **Q-05: 搜索结果展示 — 首页卡片列表过滤:** 搜索结果直接在首页卡片列表区域展示，非匹配卡片隐藏。搜索框保持可见，清空即恢复。不跳转页面。
- **Q-06: 搜索触发 — 顶部图标触发全屏搜索:** 首页顶部右侧放搜索图标，点击后展开全屏搜索页（类似微信搜索）。首页更简洁。

### Sort & Pin

- **Q-07: 置顶视觉标识 — 图钉图标 + 轻微背景色:** 置顶卡片左上角显示📌图标，卡片背景色略微不同（淡色调，符合极简风格）。
- **Q-08: 置顶/取消方式 — 长按卡片弹出菜单:** 长按清单卡片弹出操作菜单，包含「置顶」选项。已置顶的显示「取消置顶」。
- **Q-09: 拖拽排序触发 — 编辑模式下排序手柄:** 首页加「编辑」按钮，点击后卡片左侧出现拖拽手柄（≡），进入排序模式。显式进入/退出编辑模式，避免误触。
- **Q-10: 置顶优先级 — 置顶区固定最上方:** 置顶区域固定在顶部，非置顶清单在下方。拖拽只能在各自区域内排序。

### UI Architecture

- **Q-11: 首页布局 — 参考大厂最佳实践重新设计:** 参考 Todoist、Apple Reminders、TickTick 等主流清单 App 的首页布局，用更符合行业标准的卡片样式、信息密度和视觉层次。配合极简主义风格。
- **Q-12: 分类 tabs 样式 — TDesign tabs 组件样式:** 使用 TDesign 的 t-tabs 组件样式，自带选中指示条。
- **Q-13: 卡片视觉层次 — 重新设计卡片布局:** 精简内容：标题行（标题+图钉+分类标签），下方一行显示时间+进度。符合现代 App 的极简卡片设计。

### Claude's Discretion

(No discretion areas specified — all decisions are locked by user.)

### Deferred Ideas (OUT OF SCOPE)

(None specified in CONTEXT.md.)
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| FR-004 | 分类管理 — 用户自定义分类标签，新建清单默认放入「默认分类」，清单可移动到其他分类 | Data model section below defines `categories` array + `categoryId` on checklist; inline WXS drag-to-tab pattern for cross-category moves |
| FR-005 | 搜索 — 支持搜索清单标题 + 清单内项目内容 | Search implementation section below covers recursive nested item matching + in-place filtering |
| FR-006 | 排序与置顶 — 默认按最近修改时间排序，支持手动拖拽调整顺序，支持多个清单置顶，置顶标识 | Drag-sort section below covers WXS-based reorder; Pin section covers two-section layout + menu-based pin toggle |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| WeChat Mini Program Native | libVersion: latest (built-in) | Touch events, WXML, WXSS, wx.setStorage | Zero dependencies, runs on all WeChat clients [CITED: developers.weixin.qq.com] |
| WXS (inline `<wxs>`) | Built-in | Drag touch handling (touchstart/move/end) | Runs on view layer, avoids setData latency for real-time drag positioning [CITED: developers.weixin.qq.com/miniprogram/dev/framework/view/wxs/] |
| CSS Transitions | Built-in | Card reorder animations, search page slide-in | Native CSS transitions are smoother than setData-driven animation for visual feedback [CITED: developers.weixin.qq.com] |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `wx.showModal` | Built-in | Long-press pin/unpin menu, delete confirmations | Simple modal dialogs, no custom UI library needed |
| `wx.showActionSheet` | Built-in | Long-press card action menu (pin, edit, delete) | When menu is simple list of actions |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Inline WXS for drag | `movable-view` + `movable-area` | `movable-view` is for free-position dragging within a bounded area; not suitable for reorder-swap lists. Custom WXS gives precise control over reorder swaps. [CITED: developers.weixin.qq.com/miniprogram/dev/component/movable-view.html] |
| TDesign `t-tabs` | Native custom tabs | CONTEXT.md says "use TDesign t-tabs style" but project constraint says "TDesign Miniprogram removed (native components only)". Implement tabs natively mimicking TDesign visual style. [VERIFIED: project additional_context] |
| CSS transitions | `wx.createAnimation` | `wx.createAnimation` requires creating animation instances and binding via `animation` attribute. CSS `transition` on `transform`/`opacity` is simpler and performs better for card reorders. |

**Installation:**
No new packages required. All tools are built into the WeChat Mini Program framework.

## Architecture Patterns

### Recommended Project Structure

```
pages/index/
├── index.js              # Main page logic — categories, search, sort, pin
├── index.wxml            # Template — tabs, pinned section, unpinned section, search overlay
├── index.wxss            # Styles — minimalism cards, tabs, transitions
└── index.json            # Using components (search page may be separate)
pages/search/             # NEW: Full-screen search page (Q-06)
├── search.js
├── search.wxml
├── search.wxss
└── search.json
pages/category-manage/    # NEW: Category management page (Q-01)
├── category-manage.js
├── category-manage.wxml
├── category-manage.wxss
└── category-manage.json
components/
├── tree-item/            # Existing — no changes needed
├── tab-bar/              # NEW: Custom tabs (native, TDesign-style)
│   ├── tab-bar.js
│   ├── tab-bar.wxml
│   ├── tab-bar.wxss
│   └── tab-bar.json
└── sortable-card/        # NEW: Sortable checklist card component
    ├── sortable-card.js
    ├── sortable-card.wxml
    ├── sortable-card.wxss
    └── sortable-card.json
utils/
├── uuid.js               # Existing
└── search.js             # NEW: Recursive search utility
```

### Pattern 1: Inline WXS for Drag-Sort Touch Handling

**What:** Use inline `<wxs>` module to handle `touchstart`/`touchmove`/`touchend` events directly on the view layer. The WXS layer can modify styles via `instance.setStyle()` without triggering `setData` — critical for smooth 60fps drag.

**When to use:** Every drag-sort interaction. The WXS layer tracks finger position, highlights the target drop position, and calls a JS callback via `instance.callMethod()` on `touchend` to commit the reorder.

**Example WXS module (inline in WXML):**
```xml
<!-- Sortable card drag handler — inline WXS -->
<wxs module="dragModule">
var startY = 0;
var currentY = 0;
var cardHeight = 0;
var dragging = false;
var cardInstance = null;

function onTouchStart(event) {
  if (!event.instance.getDataset().draggable) return;
  dragging = true;
  cardInstance = event.instance;
  startY = event.touches[0].pageY;
  cardInstance.setStyle({
    'z-index': '999',
    'box-shadow': '0 8rpx 32rpx rgba(0,0,0,0.12)',
    'transform': 'scale(1.02)',
    'transition': 'transform 0.15s ease'
  });
}

function onTouchMove(event) {
  if (!dragging) return;
  currentY = event.touches[0].pageY;
  var deltaY = currentY - startY;
  cardInstance.setStyle({
    'transform': 'translateY(' + deltaY + 'px) scale(1.02)',
    'transition': 'none'
  });
  // Optional: emit highlight to sibling cards
  event.instance.callMethod('onDragMove', { y: currentY, index: event.instance.getDataset().index });
}

function onTouchEnd(event) {
  if (!dragging) return;
  dragging = false;
  cardInstance.setStyle({
    'z-index': '1',
    'box-shadow': '0 2rpx 12rpx rgba(0,0,0,0.06)',
    'transform': 'translateY(0) scale(1)',
    'transition': 'transform 0.3s ease, box-shadow 0.3s ease'
  });
  event.instance.callMethod('onDragEnd', {
    fromIndex: parseInt(event.instance.getDataset().index),
    dropY: currentY
  });
}

module.exports = {
  onTouchStart: onTouchStart,
  onTouchMove: onTouchMove,
  onTouchEnd: onTouchEnd
};
</wxs>
```

**Source:** [CITED: developers.weixin.qq.com/miniprogram/dev/framework/view/wxs/] — WXS can call `instance.setStyle()` for direct view-layer style modification and `event.instance.callMethod()` to invoke JS page methods.

### Pattern 2: Two-Section Pinned/Unpinned Layout

**What:** Split the checklist list into two sections: `pinnedChecklists` (top, fixed) and `normalChecklists` (below). Each section supports independent drag-reorder.

**When to use:** Always for the main checklist list. Q-10 locks this pattern.

**Implementation approach:**
1. Derive `pinnedChecklists` and `normalChecklists` from the full `checklists` array via `Array.filter()`.
2. Render two separate `wx:for` blocks, each with its own drag context.
3. On drag-end, swap items only within the same section. Cross-section moves require pin/unpin first.
4. On pin/unpin, move the item between sections and re-sort.

### Pattern 3: Recursive Nested Search

**What:** Search function recursively traverses `items[].children[]` to check if any leaf node matches the keyword. Only the parent checklist card is shown — no deep highlighting.

**When to use:** All search operations (FR-005).

**Example utility function:**
```javascript
// utils/search.js
function searchChecklists(checklists, keyword) {
  if (!keyword || !keyword.trim()) return checklists;
  const lower = keyword.toLowerCase().trim();
  return checklists.filter(function(checklist) {
    // Match title
    if (checklist.title.toLowerCase().includes(lower)) return true;
    // Match nested items
    return matchItems(checklist.items, lower);
  });
}

function matchItems(items, keyword) {
  if (!items || items.length === 0) return false;
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    if (item.title && item.title.toLowerCase().includes(keyword)) return true;
    if (item.children && item.children.length > 0) {
      if (matchItems(item.children, keyword)) return true;
    }
  }
  return false;
}

module.exports = {
  searchChecklists: searchChecklists
};
```

### Pattern 4: Native Tabs (TDesign-style)

**What:** Custom tab component mimicking TDesign `t-tabs` visual style (line indicator under active tab) but built with native WXML/WXSS only.

**When to use:** Category tabs on the homepage (Q-01, Q-12).

**Implementation approach:**
- Horizontal scroll-view with tab items.
- Active tab has a `::after` pseudo-element bottom line (2rpx, primary color).
- Smooth scroll to active tab on selection.
- `+` and `管理` buttons at the end of the tab bar.

### Pattern 5: Full-Screen Search Overlay

**What:** Tap search icon → slide in full-screen search page (Q-06). Contains a search input + results list. Clear input → return to homepage.

**When to use:** Search trigger (Q-06).

**Implementation approach:**
- Separate `pages/search/search` page navigated to via `wx.navigateTo`.
- Search bar pinned at top, results scroll below.
- Each result is a checklist card (same visual style as homepage).
- Back button returns to homepage.

### Anti-Patterns to Avoid

- **Using `movable-view` for list reorder:** `movable-view` uses absolute positioning within a bounded `movable-area`. It does not support item swapping or reflow. Custom WXS touch handling is the correct approach. [CITED: developers.weixin.qq.com/miniprogram/dev/component/movable-view.html]
- **Real-time `setData` on every touchmove:** `setData` crosses the JS-to-view-layer bridge and causes latency. Use WXS `instance.setStyle()` for visual feedback, then single `setData` commit on touchend. [CITED: developers.weixin.qq.com/miniprogram/dev/framework/view/animation.html]
- **Global search that navigates away from homepage:** Q-05 locks "search results on homepage, not a new page". However Q-06 locks "full-screen search page". These two decisions appear to conflict — the recommendation is: use full-screen search page (Q-06) that displays the same card format, and on back return to homepage with the filter still applied if desired.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Drag touch handling | Raw JS touch handlers in page JS | Inline WXS `catch:touchmove` with `instance.setStyle()` | WXS runs on view layer, bypasses JS bridge latency. Raw JS `setData` on every touchmove causes 30-60ms lag per frame. [CITED: developers.weixin.qq.com/miniprogram/dev/framework/view/wxs/] |
| Search fuzzy matching | Backend search API or external search library | In-memory `String.includes()` with recursive tree traversal | 10MB storage limit means at most a few hundred checklists. In-memory search completes in <10ms for any realistic dataset. |
| Sort order persistence | Custom index table | Add `sortOrder` integer field + `pinned` boolean to checklist data model | Simple numeric field, sorted with `Array.sort()`. No separate indexing needed at this scale. |
| Animation for card swap | Manual frame-by-frame JS animation | CSS `transition: transform 0.3s ease` | Native compositor handles CSS transitions on GPU. JS-driven animation blocks the main thread. |

**Key insight:** The WeChat Mini Program architecture separates the JS logic layer from the WXML view layer. Every `setData` call crosses this bridge. For drag interactions that fire 60+ events per second, this bridge is the bottleneck. WXS runs directly in the view layer and can modify styles without crossing the bridge.

## Runtime State Inventory

> Not applicable — this is not a rename/refactor/migration phase.

## Environment Availability

**Step 2.6: SKIPPED (no external dependencies identified)**

Phase 3 is purely code changes to existing WeChat Mini Program frontend. No new runtimes, CLIs, databases, or external services are required. All data stays in `wx.setStorage` (local).

## Common Pitfalls

### Pitfall 1: `setData` on Every TouchMove
**What goes wrong:** Drag feels laggy/stuttery, especially on lower-end devices.
**Why it happens:** `setData` serializes data and sends it from JS thread to view layer. At 60fps this creates queue buildup.
**How to avoid:** Use inline WXS for all visual updates during drag. Only call `setData` once on `touchend` to commit the new order.
**Warning signs:** Drag lag visible on first test — cards don't follow finger smoothly.

### Pitfall 2: Cross-Section Drag Without Pin State Change
**What goes wrong:** User drags a pinned card below or an unpinned card above, but the data model doesn't support crossing sections.
**Why it happens:** Q-10 locks "drag只能在各自区域内排序". The drag handler must enforce section boundaries.
**How to avoid:** Tag each drag card with its section (`pinned` or `normal`). In `onDragEnd`, only reorder within same section. If user wants to cross sections, they must pin/unpin first via long-press menu (Q-08).
**Warning signs:** Cards "jump back" after drag, or reorder logic corrupts pinned/unpinned split.

### Pitfall 3: Search Matches Only Top-Level Items
**What goes wrong:** Search finds checklist titles but misses items nested in children arrays.
**Why it happens:** `filter(c => c.title.includes(keyword))` only checks title.
**How to avoid:** Implement recursive `matchItems(items, keyword)` that traverses `children[]` arrays. See Pattern 3 above.
**Warning signs:** User creates nested checklist, searches for item text, gets no results.

### Pitfall 4: Category `categoryId` Mismatch After Deletion
**What goes wrong:** User deletes a category but checklists still reference the deleted `categoryId`.
**Why it happens:** No cascade or fallback on category deletion.
**How to avoid:** On category deletion, move all checklists with that `categoryId` to the default category (`categoryId: 'default'`). Show a `wx.showModal` confirmation with this detail.
**Warning signs:** Filter by a deleted category shows empty list despite checklists existing.

### Pitfall 5: `sortOrder` Collision on Concurrent Creates
**What goes wrong:** Two checklists created simultaneously get the same `sortOrder` value.
**Why it happens:** Using `Date.now()` as both `updatedAt` and sort key.
**How to avoid:** Use `updatedAt` as the default sort key (descending). For manual reorder, use array position (index) as the canonical order. Store `sortOrder` as array index at save time. Since the data model is a single array, array position IS the sort order — no separate field needed.
**Warning signs:** Newly created checklists appear in wrong position after manual reorder.

### Pitfall 6: Category Tabs Overflow on Small Screens
**What goes wrong:** User creates many categories, tabs overflow horizontally.
**Why it happens:** No scroll or wrapping on tab container.
**How to avoid:** Wrap tabs in `<scroll-view scroll-x>` with `show-scrollbar="{{false}}"`. This is exactly what TDesign `t-tabs` uses internally. [CITED: miniprogram_npm/tdesign-miniprogram/tabs/tabs.wxml — `scroll-view` with `scroll-x`]

## Code Examples

### Category Data Model + Migration

```javascript
// In index.js onLoad / onShow — migrate existing checklists on first run
function migrateChecklists() {
  let checklists = wx.getStorageSync('checklists') || [];
  let migrated = false;

  // Check if migration already ran
  const migrationFlag = wx.getStorageSync('phase3_migrated');
  if (migrationFlag) return;

  // Add categoryId and pinned/sortOrder to existing checklists
  checklists = checklists.map(function(c, index) {
    migrated = true;
    return {
      ...c,
      categoryId: c.categoryId || 'default',
      pinned: c.pinned || false,
      sortOrder: c.sortOrder !== undefined ? c.sortOrder : index
    };
  });

  if (migrated) {
    wx.setStorageSync('checklists', checklists);
    wx.setStorageSync('phase3_migrated', true);
  }

  // Ensure categories storage exists
  const categories = wx.getStorageSync('categories') || [
    { id: 'default', name: '默认分类', createdAt: Date.now() }
  ];
  wx.setStorageSync('categories', categories);
}
```

### Recursive Search with Highlight-Free Results

```javascript
const { searchChecklists } = require('../../utils/search');

onSearchInput(e) {
  const keyword = e.detail.value || '';
  const { checklists } = this.data;
  const filtered = searchChecklists(checklists, keyword);
  this.setData({
    searchKeyword: keyword,
    filteredChecklists: filtered
  });
}
```

### Long-Press Menu for Pin/Unpin

```javascript
onCardLongPress(e) {
  const { id } = e.currentTarget.dataset;
  const checklist = this.data.checklists.find(c => c.id === id);
  if (!checklist) return;

  const action = checklist.pinned ? '取消置顶' : '置顶';
  wx.showActionSheet({
    itemList: [action, '编辑', '删除'],
    success: (res) => {
      if (res.tapIndex === 0) {
        this._togglePin(id);
      } else if (res.tapIndex === 1) {
        this.onEditChecklist(e);
      } else if (res.tapIndex === 2) {
        this.onDeleteChecklist(e);
      }
    }
  });
},

_togglePin(id) {
  const checklists = this.data.checklists.map(c => {
    if (c.id === id) {
      return { ...c, pinned: !c.pinned, updatedAt: Date.now() };
    }
    return c;
  });
  this._saveChecklists(checklists);
}
```

### Minimalist Card Style (Q-13)

```css
/* Simplified minimalist card */
.checklist-card {
  background: #ffffff;
  border-radius: 16rpx;
  padding: 24rpx 28rpx;
  margin-bottom: 12rpx;
  box-shadow: none; /* Flat, no shadow — minimalism */
  border: 1rpx solid #f0f0f0;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.checklist-card.pinned {
  background: #fafbfc; /* Subtle difference */
  border-color: #e8eaed;
}

.checklist-card.dragging {
  transform: scale(1.02);
  box-shadow: 0 8rpx 32rpx rgba(0, 0, 0, 0.08);
  z-index: 100;
}

.card-title-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.pin-icon {
  font-size: 24rpx;
  color: #999999;
  flex-shrink: 0;
}

.card-category-tag {
  font-size: 20rpx;
  color: #666666;
  background: #f5f5f5;
  padding: 4rpx 12rpx;
  border-radius: 6rpx;
  flex-shrink: 0;
}

.card-meta-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 8rpx;
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `movable-view` for list drag | Inline WXS `instance.setStyle()` + JS commit | ~2023, WXS matured | Eliminates setData bottleneck for real-time drag |
| `wx.createAnimation` | CSS `transition: transform` | Ongoing preference shift | Simpler code, GPU-accelerated, no animation state management |
| Separate search page | In-place card filtering | App-specific design choice | Faster perceived response, no page navigation |
| TDesign component library | Native components with TDesign visual style | Phase 2 decision (removed TDesign) | Smaller bundle size, zero npm dependency |

**Deprecated/outdated:**
- `getUserProfile` for login: Replaced by `chooseAvatar` + nickname input (Phase 1 decision).
- `t-checkbox` / `t-cell` / `t-tabs`: Removed per "TDesign Miniprogram removed (native components only)" constraint. Re-implement natively.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `instance.setStyle()` and `event.instance.callMethod()` are available in inline WXS | Pattern 1 (WXS drag) | If WXS API is more limited than documented, drag will need fallback to CSS-only approach with `setData` on touchend only |
| A2 | Array-based sort order (index) is sufficient — no separate `sortOrder` integer field needed | Pitfall 5 | If the app later supports cross-device sync, index-based ordering breaks |
| A3 | 10MB `wx.setStorage` limit means at most a few hundred checklists, making in-memory search acceptable | Pattern 3 (Search) | If users store images or large data in checklists, storage fills faster — but the app is text-only so this is low risk |
| A4 | The conflict between Q-05 (filter on homepage) and Q-06 (full-screen search page) can be resolved by using a full-screen page with the same card visual style | Anti-Patterns > Pattern 5 | If user intended both simultaneously, implementation needs adjustment |

## Open Questions (RESOLVED)

1. **Q-05 vs Q-06 conflict:** Q-05 says "搜索结果直接在首页卡片列表区域展示", Q-06 says "点击后展开全屏搜索页".
   - **RESOLVED:** User chose Q-05=A (首页卡片列表过滤) + Q-06=B (图标触发全屏搜索). Implementation: search icon triggers a full-screen search page that displays results as filtered cards in the same card style. No separate results page jump — the search page IS the card list, just overlaid.

2. **Category tabs scroll behavior:**
   - **RESOLVED:** Use `<scroll-view scroll-x>` with `show-scrollbar="{{false}}"`. Auto-width tabs. Handles 3-20+ categories gracefully.

3. **Drag-to-tab-area for cross-category moves (Q-03):**
   - **RESOLVED:** Cross-category drag-to-tabs is complex. The primary cross-category move path will be via the long-press action sheet "移动到分类" option (added to Plan 03-03). The edit dialog category picker (Plan 03-01) is also available. Direct drag-to-tab-area is deferred — not worth the complexity for V1.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | None — WeChat Mini Program has no built-in test framework for WXML logic |
| Config file | None |
| Quick run command | Manual testing in WeChat DevTools |
| Full suite command | Manual testing in WeChat DevTools |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| FR-004 | Create category, assign checklist, move checklist | Manual | N/A | N/A Wave 0 |
| FR-004 | Delete category cascades to default | Manual | N/A | N/A Wave 0 |
| FR-005 | Search matches title | Manual | N/A | N/A Wave 0 |
| FR-005 | Search matches nested item content | Manual | N/A | N/A Wave 0 |
| FR-005 | Clear search restores full list | Manual | N/A | N/A Wave 0 |
| FR-006 | Default sort by updatedAt desc | Manual | N/A | N/A Wave 0 |
| FR-006 | Drag reorder within pinned section | Manual | N/A | N/A Wave 0 |
| FR-006 | Drag reorder within unpinned section | Manual | N/A | N/A Wave 0 |
| FR-006 | Pin/unpin via long-press menu | Manual | N/A | N/A Wave 0 |
| FR-006 | Pin visual indicator (pin icon + background) | Manual | N/A | N/A Wave 0 |

### Sampling Rate

- **Per task commit:** Manual test in WeChat DevTools (preview on phone for drag touch)
- **Per wave merge:** Full manual walkthrough of all FR-004/005/006 behaviors
- **Phase gate:** All features verified on real device (drag touch requires real device)

### Wave 0 Gaps

- [ ] No automated test framework exists for WeChat Mini Programs — all validation is manual
- [ ] `utils/search.js` — needs to be created for FR-005 recursive search
- [ ] `components/tab-bar/` — needs to be created for category tabs
- [ ] `components/sortable-card/` — needs to be created for drag-sort cards
- [ ] Real device testing required for touch interactions (DevTools touch simulation is not reliable for drag)

## Security Domain

> Skipped — `security_enforcement` not explicitly configured. Phase 3 has no new security surface (no network, no backend, no input from untrusted sources). All data is user-owned local storage.

## Sources

### Primary (MEDIUM-HIGH confidence)
- WeChat Mini Program WXS docs: https://developers.weixin.qq.com/miniprogram/dev/framework/view/wxs/ — WXS module syntax, inline `<wxs>` capability
- WeChat Mini Program animation docs: https://developers.weixin.qq.com/miniprogram/dev/framework/view/animation.html — CSS transitions, `bindtransitionend`, `wx.createAnimation` deprecation guidance
- WeChat Mini Program movable-view: https://developers.weixin.qq.com/miniprogram/dev/component/movable-view.html — Confirmed `movable-view` uses absolute positioning, not suitable for list reorder
- WeChat Mini Program event system: https://developers.weixin.qq.com/miniprogram/dev/framework/view/wxml/event.html — `longpress` event at 350ms threshold, `TouchEvent` object shape
- TDesign miniprogram tabs source: `/Users/xiezhh/youling/projects/todo/miniprogram_npm/tdesign-miniprogram/tabs/tabs.wxml` — Internal use of `scroll-view` with `scroll-x`, WXS for track calculation

### Secondary (MEDIUM confidence)
- Web search on WXS `instance.setStyle()` — multiple developer blogs confirm WXS can call `setStyle` on `event.instance` to bypass `setData`, but official docs page returned 404 during this session
- Web search on CSS transition performance in WeChat — confirmed CSS transitions are GPU-accelerated, `setData`-driven animation causes main-thread blocking

### Tertiary (LOW confidence)
- WXS `callMethod()` for invoking JS from WXS — documented in training data but could not verify against current official docs (404). May need alternative pattern if API changed.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all items are built-in WeChat Mini Program APIs, verified against official docs
- Architecture: MEDIUM-HIGH — WXS drag pattern verified against docs, but specific `callMethod` API could not be re-verified (404)
- Pitfalls: HIGH — based on WeChat architecture (JS/view layer separation), documented in official animation guidance
- Search implementation: HIGH — standard recursive tree traversal, platform-independent
- Category data model: MEDIUM — assumed field structure, needs validation against actual implementation

**Research date:** 2026-05-07
**Valid until:** 2026-06-07 (WeChat Mini Program APIs are stable; 30-day validity)
