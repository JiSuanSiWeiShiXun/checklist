---
phase: 5
milestone: v1.2
name: 纸与像素 UI Redesign
---

# Phase 5 Context: 纸与像素 UI Redesign

## Scope

Replace all page visuals (wxml/wxss/static) with the Qingdan Design System. Business logic (data models, CSV, categories, search, drag/pin) remains unchanged.

## Design System Source

`/tmp/qingdan_handoff/qingdan-design-system/` — complete handoff bundle with:
- `colors_and_type.css` — all design tokens
- `assets/icons/` — 25 Lucide SVGs (24x24, 1.5px stroke)
- `ui_kits/wechat_miniprogram/screens.jsx` — 4 screen mockups
- `ui_kits/wechat_miniprogram/components.jsx` — component primitives
- `ui_kits/wechat_miniprogram/icons.jsx` — icon component

## Technical Decisions

### CSS Tokens
- Inject all design tokens from `colors_and_type.css` into `app.wxss` as custom properties
- All pages use `var(--paper)` for background, `var(--ink)` for text
- Font stacks: `PingFang SC → Noto Sans SC → sans-serif` (CN), `Inter → sans-serif` (Latin)

### SVG Icons
- Copy all 25 Lucide SVGs to `static/icons/` directory
- Render via `<image src="/static/icons/xxx.svg">` in wxml
- Size via `width`/`height` attributes on `<image>`
- Color via CSS `tintColor` property or `currentColor` in SVG

### TabBar Icons
- Generate PNG versions matching the design system style for tabBar
- Use terracotta `#D6492A` for selected state, `#9A9088` for unselected

### TDesign
- Remove TDesign npm dependency and all `t-*` component usage
- Replace with custom components (checkbox, button, cell) matching design tokens

### Pages in Scope
- `pages/index/index` — home page (full redesign)
- `pages/detail/detail` — detail page (full redesign)
- `pages/login/login` — login page (full redesign)
- `pages/mine/mine` — mine/settings page (full redesign)
- `pages/category-manage/category-manage` — category management (redesign)
- `components/tree-item/` — recursive tree component (checkbox + icon replacement)

## Implementation Approach

1. **05-01**: Global tokens + SVG assets + app.json config + remove TDesign
2. **05-02**: Home page — cream bg, terracotta FAB, pill chips, SVG cards
3. **05-03**: Detail page — custom checkbox, group cards, progress hairline
4. **05-04**: Login + Mine + Category-manage pages
5. **05-05**: Microcopy audit — Qīngdān voice across all pages

## Key Constraints

- No business logic changes — only visual/styling
- All user-facing text must match Qīngdān voice guidelines
- Zero emoji in UI chrome (user-typed emoji preserved)
- Tap targets ≥ 44px (88rpx)
- 16px (32rpx) page margin/gutter standard
- 12px (24rpx) card radius
- Transitions: 220ms standard easing

## Microcopy Reference

From design system README → CONTENT FUNDAMENTALS:
- Empty list: "还没有清单。点右下角加一个。"
- Delete confirm: "删除这份清单？删除后无法恢复。"
- CSV export: "已保存到手机。"
- Search empty: "没找到。换个词试试。"
- Login: "用微信登录，看你的清单"
- Pinned label: "置顶"
- No exclamation marks, no emoji in chrome, informal "你"
