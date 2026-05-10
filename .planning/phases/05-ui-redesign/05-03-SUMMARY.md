---
phase: 05-ui-redesign
plan: 03
subsystem: detail-page
tags: [detail-page, tree-item, checkbox, svg-icons, qingdan-tokens]
dependency_graph:
  requires: [design-tokens-from-05-01, icon-assets-from-05-01]
  provides: [redesigned-detail-page, qingdan-checkbox, svg-icons-integration]
  affects: [detail-view, tree-item-component]
tech_stack:
  added: [CSS-custom-properties, SVG-image-icons]
  patterns: [design-token-system, component-primitives]
key_files:
  created: []
  modified:
    - pages/detail/detail.wxss
    - pages/detail/detail.wxml
    - components/tree-item/tree-item.wxss
    - components/tree-item/tree-item.wxml
decisions:
  - Used <image> elements with SVG src for icon rendering (WeChat MP standard approach)
  - Checkbox check mark replaced with SVG instead of font-based character
  - Indeterminate state uses CSS-drawn horizontal line (no SVG needed)
  - Removed old emoji-based .back-icon, .complete-icon, .empty-icon, .add-text, .modal-close CSS classes
metrics:
  duration_minutes: ~5
  completed_date: "2026-05-11"
---

# Phase 5 Plan 03: Detail page + tree-item component redesign with Qingdan Design System Summary

**One-liner:** Redesigned detail page with Qingdan design tokens (paper background, terracotta accent, sage done state), replaced all emoji with Lucide SVG icons, and rebuilt tree-item checkbox with 22px size, 6px radius, and terracotta checked fill.

## Tasks Executed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Replace detail.wxss with Qingdan styling | `561a522` | `pages/detail/detail.wxss` |
| 2 | Replace emoji with SVG icons in detail.wxml | `561a522` | `pages/detail/detail.wxml` |
| 3 | Replace tree-item.wxss with Qingdan checkbox styling | `561a522` | `components/tree-item/tree-item.wxss` |
| 4 | Replace emoji in tree-item.wxml with SVG icons | `561a522` | `components/tree-item/tree-item.wxml` |
| 5 | Add icon CSS classes to both wxss files | `561a522` | `pages/detail/detail.wxss`, `components/tree-item/tree-item.wxss` |

## Key Decisions

1. **Modal close button**: Changed from `<text>` with `bind:tap` to `<image>` with same `bind:tap` handler to preserve event binding behavior.
2. **Indeterminate checkbox mark**: Uses a CSS `<view>` element (10px x 2px horizontal bar) rather than SVG, keeping it simple and CSS-driven.
3. **tintColor on chevron**: Applied CSS `tintColor` property to `.chevron-svg` for consistent color control via `var(--ink-3)`.
4. **Background cleanup**: All hardcoded colors (`#f5f5f5`, `#0052d9`, `#00a870`, `#ffffff` for backgrounds) replaced with design tokens (`var(--paper)`, `var(--accent)`, `var(--done)`, `var(--surface)`).

## Verification Results

- [x] `detail.wxss` contains `var(--paper)` for page background (3 occurrences)
- [x] `detail.wxss` contains `var(--accent)` for add button (4 occurrences)
- [x] `detail.wxss` contains `var(--done)` for all-complete banner (1 occurrence)
- [x] `.input-field` has `border-radius: var(--radius-pill)`
- [x] `detail.wxml` contains `<image src="/static/icons/chevron-left.svg">`
- [x] `detail.wxml` contains `<image src="/static/icons/check.svg">`
- [x] `detail.wxml` contains `<image src="/static/icons/plus.svg">`
- [x] `tree-item.wxss` contains `var(--accent)` for checked checkbox (3 occurrences)
- [x] `tree-item.wxss` contains `border-radius: 6px` for checkbox
- [x] `tree-item.wxss` contains `box-shadow: var(--shadow-inset)` for checked state
- [x] `tree-item.wxml` contains `<image src="/static/icons/chevron-right.svg">`
- [x] `tree-item.wxml` contains `<image src="/static/icons/check.svg">`
- [x] No emoji characters remain in `detail.wxml` or `tree-item.wxml`
- [x] All event handlers and recursive tree logic preserved unchanged

## Deviations from Plan

None - plan executed exactly as written.

## Known Stubs

None. All icons wired to actual SVG assets, all styling uses resolved design tokens.

## Self-Check: PASSED

- [x] pages/detail/detail.wxss exists
- [x] pages/detail/detail.wxml exists
- [x] components/tree-item/tree-item.wxss exists
- [x] components/tree-item/tree-item.wxml exists
- [x] .planning/phases/05-ui-redesign/05-03-SUMMARY.md exists
- [x] Commit 561a522 exists in git log

## Threat Flags

None. No new network endpoints, auth paths, or trust boundaries introduced.
