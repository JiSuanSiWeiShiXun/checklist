---
phase: 05-ui-redesign
plan: 01
type: execute
subsystem: ui-redesign
tags: [design-tokens, icons, app-config, tabbar]
dependency_graph:
  requires: []
  provides: [design-tokens, icon-assets, app-colors, tabbar-pngs]
  affects: [all-pages, tabbar-rendering]
tech_stack:
  added: [CSS-custom-properties, Lucide-SVG, sharp-png-conversion]
  patterns: [design-token-system, css-variables]
key_files:
  created:
    - static/icons/ (25 SVG files)
    - static/tab-home.svg, static/tab-home-active.svg, static/tab-mine.svg, static/tab-mine-active.svg
    - static/tab-home.png, static/tab-home-active.png, static/tab-mine.png, static/tab-mine-active.png
  modified:
    - app.wxss (full rewrite with Qingdan design tokens)
    - app.json (window/tabBar color updates)
decisions:
  - Used sharp (Node.js) for SVG-to-PNG conversion after sips produced 1x1px placeholder PNGs
  - page rule uses var(--paper) and var(--font-sans) instead of hardcoded values
metrics:
  duration_minutes: ~10
  completed_date: "2026-05-11"
---

# Phase 5 Plan 01: Design tokens + SVG icons + app.json + tabBar PNGs Summary

**One-liner:** Injected Qingdan Design System tokens (20+ CSS custom properties), copied 25 Lucide SVG icons, updated app.json window/tabBar colors to cream/terracotta, generated 4 tabBar PNGs at 81x81.

## Tasks Executed

| Task | Name | Commit | Files |
|------|------|--------|-------|
| 1 | Inject design tokens into app.wxss | `d869755`, `8935b10` | `app.wxss` |
| 2 | Copy Lucide SVG icons to static/icons/ | `1b59d74` | `static/icons/*.svg` (25 files) |
| 3 | Update app.json window and tabBar config | `bed7c8b` | `app.json` |
| 4 | Generate tabBar PNG icons | `0441eac` | `static/tab-*.svg`, `static/tab-*.png` (8 files) |

## Key Decisions

1. **SVG-to-PNG conversion**: `sips` on macOS produced 1x1px placeholder PNGs for 3 of 4 tabBar icons. Installed `sharp` via npm and used Node.js script for reliable conversion. All 4 PNGs verified at 81x81px.
2. **CSS variable usage in page rule**: Updated page rule to use `var(--paper)` and `var(--font-sans)` instead of hardcoded hex/font values, enabling proper design token propagation to all pages.

## Verification Results

- [x] `app.wxss` has `--paper: #F8F4EC` in `:root` block
- [x] `app.wxss` has `--accent: #D6492A` in `:root` block
- [x] `page` background uses `var(--paper)` resolving to `#F8F4EC`
- [x] `page` font-family uses `var(--font-sans)` (PingFang SC stack)
- [x] `static/icons/` contains 25 SVG files with `viewBox="0 0 24 24"`
- [x] `app.json` window `backgroundColor` is `#F8F4EC`
- [x] `app.json` tabBar `selectedColor` is `#D6492A`
- [x] `app.json` tabBar `color` is `#9A9088`
- [x] 4 tabBar PNGs at 81x81px (file-text for home, user for mine)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing functionality] page rule uses CSS custom properties**
- **Found during:** Task 1 verification
- **Issue:** The page rule used hardcoded `#F8F4EC` and hardcoded font-family instead of `var(--paper)` and `var(--font-sans)`, breaking the design token propagation pattern required by the plan ("Use vars; don't hard-code values")
- **Fix:** Changed to `var(--paper)` and `var(--font-sans)` with hex/name comments
- **Files modified:** `app.wxss`
- **Commit:** `8935b10`

## Known Stubs

None. All tasks completed with actual data and proper conversions.

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: tampering | `app.wxss` | Design tokens injected as CSS variables, no executable code (T-05-01 accept) |
| threat_flag: spoofing | `static/tab-*.png` | Static icon assets, no dynamic loading (T-05-02 mitigate) |
