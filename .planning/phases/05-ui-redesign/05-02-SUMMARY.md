---
phase: 05-ui-redesign
plan: 02
type: execute
subsystem: home-page
tags: [ui-redesign, qingdan-design-system, home-page, svg-icons]
completed: "2026-05-11"
dependencies:
  requires: [05-01]
  provides: [home-page-qingdan-style]
  affects: [pages/index/index.wxml, pages/index/index.wxss]
tech-stack:
  added: [var(--paper), var(--accent), var(--surface), var(--hairline), var(--shadow-1), var(--radius-pill), var(--radius-3)]
  patterns: [design-tokens, svg-icons]
key-files:
  created: []
  modified:
    - pages/index/index.wxss
    - pages/index/index.wxml
decisions:
  - "Replaced all hardcoded color values with CSS custom properties from app.wxss"
  - "Used <image src=\"/static/icons/*.svg\"> instead of text-based emoji for all icons"
  - "Empty state microcopy matches Qīngdān voice: \"还没有清单。点右下角加一个。\""
  - "FAB border-radius uses var(--radius-pill) for perfect circle"
  - "Card category tags use pill shape instead of rounded rectangle"
  - "Search progress ring stroke color uses var(--accent) instead of hardcoded #0052d9"
metrics:
  duration: "~5min"
  tasks_completed: 4
  tasks_total: 4
---

# Phase 05 Plan 02: Home page redesign with Qingdan Design System Summary

## One-liner

Home page index.wxml/wxss converted to Qīngdān Design System: cream paper background, terracotta FAB with SVG plus icon, pill-shaped category chips, SVG icons replacing all emoji, pill search bar with paper-deep background (HOME-07), and Qīngdān microcopy for empty state.

## Tasks Completed

| Task | Description | Commit | Files |
|------|-------------|--------|-------|
| 1 | Replace index.wxss with Qingdan styling | 928660a | pages/index/index.wxss |
| 2 | Replace emoji with SVG icons in wxml | 1a66ef9 | pages/index/index.wxml |
| 3 | Update empty state microcopy | 1a66ef9 (merged) | pages/index/index.wxml |
| 4 | Add SVG icon sizing CSS classes | 928660a (merged) | pages/index/index.wxss |

## Changes Summary

### Task 1: index.wxss — Qingdan design tokens

All hardcoded colors replaced with CSS custom properties from `app.wxss`:

| Before | After |
|--------|-------|
| `#f5f5f5` (background) | `var(--paper)` (#F8F4EC) |
| `#ffffff` (cards) | `var(--surface)` (#FFFFFF) |
| `#0052d9` (FAB, buttons) | `var(--accent)` (#D6492A) |
| `#f0f0f0` (borders) | `var(--hairline)` (#E8E2D5) |
| `border-radius: 16rpx` (cards) | `var(--radius-3)` (12px) |
| `border-radius: 50%` (FAB) | `var(--radius-pill)` (999px) |
| `font-family: -apple-system...` | `var(--font-sans)` |
| `#333333` (text) | `var(--ink)` (#1A1714) |
| `#666666` (secondary text) | `var(--ink-2)` (#5C544C) |
| `#999999` (tertiary text) | `var(--ink-3)` (#9A9088) |

Key styling changes:
- Category chips: pill-shaped with `var(--accent-soft)` background when active
- Cards: `var(--shadow-1)` elevation + `var(--hairline)` border
- FAB: `var(--shadow-3)` for elevated appearance
- Modal: `var(--radius-4)` corners, `var(--accent)` confirm button
- Search bar (HOME-07): `var(--radius-pill)` + `var(--paper-deep)` background, 36px height

### Task 2-3: index.wxml — SVG icons and microcopy

All emoji replaced with Lucide SVG icons:

| Element | Before | After |
|---------|--------|-------|
| Search icon | `🔍` text | `<image src="/static/icons/search.svg">` |
| Pin badge | `📌` text | `<image src="/static/icons/pin.svg">` |
| FAB icon | `+` text | `<image src="/static/icons/plus.svg">` |
| Drag handle | `≡` text | `<image src="/static/icons/grip-vertical.svg">` |
| Empty state icon | (empty class) | `<image src="/static/icons/file-text.svg">` |

Empty state microcopy updated to Qīngdān voice: "还没有清单。点右下角加一个。"

### Task 4: Icon sizing CSS classes

Five new icon sizing classes added to `index.wxss`:
- `.search-icon-svg`: 20x20px, 0.5 opacity
- `.icon-pin`: 16x16px, flex-shrink, terracotta tint
- `.fab-icon-svg`: 24x24px
- `.drag-icon-svg`: 20x20px, 0.4 opacity
- `.empty-icon-svg`: 48x48px, 0.3 opacity, 12px bottom margin

## Verification

All acceptance criteria met:
- `var(--paper)` in index.wxss: 7 matches
- `var(--accent)` in index.wxss: 8 matches
- `var(--surface)` in index.wxss: 5 matches
- `.search-input` with `border-radius: var(--radius-pill)`: present
- `.search-input` with `background: var(--paper-deep)`: present
- SVG image tags in wxml: 7 (search, pin x2, plus, grip-vertical x2, file-text)
- No emoji characters remaining in wxml
- Empty state text: "还没有清单。点右下角加一个。"
- All 5 icon sizing classes present in wxss
- All business logic and event bindings preserved unchanged

## Deviations from Plan

None - plan executed exactly as written. Tasks 3 and 4 were committed together with Tasks 1 and 2 respectively since they are tightly coupled (Task 3 changes are wxml-only alongside Task 2 wxml changes; Task 4 CSS classes were included in the Task 1 wxss rewrite).

## Known Stubs

None. All UI elements are fully wired with design tokens.

## Threat Flags

None. SVG icons are static assets loaded from the app bundle — no dynamic content or user input involved.

## Self-Check: PASSED

All created files exist, all commits verified.
