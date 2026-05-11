---
phase: 05-ui-redesign
plan: 04
subsystem: ui-pages
tags: [qingdan-design, tdesign-removal]
requires: [05-01, 05-02]
provides:
  - "Login page with brand mark and Qingdan tokens"
  - "Mine page with custom settings rows, letter-fallback avatar"
  - "Category-manage page with Qingdan card styling"
  - "All TDesign components removed from login/mine pages"
affects:
  - pages/login/login.wxml
  - pages/login/login.wxss
  - pages/login/login.json
  - pages/mine/mine.wxml
  - pages/mine/mine.wxss
  - pages/mine/mine.json
  - pages/mine/mine.js
  - pages/category-manage/category-manage.wxml
  - pages/category-manage/category-manage.wxss
tech-stack:
  added: ["Qingdan Design System CSS vars", "SVG icons"]
  patterns: ["letter-fallback avatar with color cycling", "custom settings rows replacing t-cell"]
key-files:
  created:
    - "static/logo-mark.svg"
  modified:
    - "pages/login/login.wxml"
    - "pages/login/login.wxss"
    - "pages/login/login.json"
    - "pages/mine/mine.wxml"
    - "pages/mine/mine.wxss"
    - "pages/mine/mine.json"
    - "pages/mine/mine.js"
    - "pages/category-manage/category-manage.wxml"
    - "pages/category-manage/category-manage.wxss"
decisions:
  - "Replaced t-button with native button in login page"
  - "Replaced t-cell with custom settings-row divs in mine page"
  - "Added letter-fallback avatar with color cycling in mine.js"
  - "Removed TDesign imports from login.json and mine.json"
  - "Used SVG icons from static/icons/ for settings rows and category actions"
metrics:
  duration: "5min"
  completed: "2026-05-11"
---

# Phase 5 Plan 04: Login + Mine + Category-manage pages redesign, TDesign removal

## One-liner

Login page, mine page, and category-manage page restyled with Qingdan Design System tokens. TDesign components (t-button, t-cell) replaced with custom elements. Letter-fallback avatar with color cycling added to mine page.

## Tasks Completed

### Task 1: Replace login.wxss with Qingdan styling

- Page background changed from `linear-gradient` to `var(--paper)` (#F8F4EC)
- Brand mark: 88x88px rounded rect with `var(--shadow-3)`
- Wordmark: `font-family: var(--font-cn)`, `font-size: 32px`, `letter-spacing: 4px`
- Tagline: `font-size: 14px`, `color: var(--ink-2)`
- Avatar button: `border: 4rpx dashed var(--ink-3)`
- Nickname input: `background: var(--surface)`, `border: 1px solid var(--hairline)`
- Login button: `height: 48px`, `background: var(--wechat)`, `color: #fff`

### Task 2: Replace login.wxml with brand mark and remove TDesign

- Added brand mark image: `<image src="/static/logo-mark.svg" class="brand-mark-img" />`
- Brand wordmark: "清单"
- Tagline: "把要做的事，列清楚。"
- Replaced `<t-button>` with `<button class="login-btn">`
- Login button text changed from "完成" to "用微信登录"
- Removed TDesign imports from `login.json` (t-button, t-icon)

### Task 3: Replace mine.wxss with Qingdan styling

- Page background: `var(--paper)`
- Profile header: `var(--surface)` background, centered layout
- Settings rows: `var(--surface)` cards, `border-bottom: 1px solid var(--hairline)`
- Import CSV button: `background: var(--accent)`, `border-radius: var(--radius-3)`
- Danger button: `border-color: var(--danger-soft)`, `.settings-title` uses `var(--danger)`
- Settings icon: `width: 20px`, `height: 20px`, `opacity: 0.6`
- Arrow: `opacity: 0.4`

### Task 4: Replace mine.wxml with custom rows and remove TDesign

- Replaced `<t-cell>` components with custom `<view class="settings-row">` elements
- Added SVG icons: `info.svg`, `trash-2.svg`, `chevron-right.svg`
- Added letter-fallback avatar with color cycling (4 colors: #D6492A, #7A8B6E, #3A6EA5, #C2862C)
- Added `getAvatarLetterColor()` helper in mine.js
- Added `updateAvatarLetterColor()` lifecycle method
- Removed TDesign imports from `mine.json` (t-cell, t-icon, t-button)
- Removed `onNavToAbout` handler reference (not implemented in original mine.js)

### Task 5: Replace category-manage wxss/wxml with Qingdan styling

- Page background: `var(--paper)`
- Category rows: `background: var(--surface)`, `box-shadow: var(--shadow-1)`, `border-radius: var(--radius-3)`
- Badge: `background: var(--accent-soft)`, `color: var(--accent)`
- Action buttons: `color: var(--accent)` (rename), `color: var(--danger)` (delete)
- Added SVG icons: `tag.svg`, `edit-3.svg`, `trash-2.svg`

### Task 6: Add icon CSS classes

- `brand-mark-img`: 56x56px (login)
- `import-icon`: 18x18px, `margin-right: 8px` (mine)
- `settings-icon`: 20x20px, `margin-right: 12px`, `opacity: 0.6` (mine)
- `settings-desc`: `font-size: 13px`, `color: var(--ink-3)` (mine)
- `settings-arrow`: 18x18px, `opacity: 0.4` (mine)
- `letter-avatar`: `display: flex`, `align-items: center`, `justify-content: center` (mine)
- `avatar-letter`: `font-size: 40px`, `font-weight: 600`, `color: #fff` (mine)

## Verification

| Criteria | Status |
|----------|--------|
| login.wxss uses var(--paper) background | PASS (2 occurrences) |
| login.wxss uses var(--wechat) for login button | PASS (1 occurrence) |
| login.wxml shows "清单" wordmark | PASS |
| login.wxml has no t-button | PASS (0 occurrences) |
| mine.wxss uses var(--paper) background | PASS (2 occurrences) |
| mine.wxss uses var(--danger) for logout button | PASS |
| mine.wxml has custom .settings-row | PASS (2 occurrences) |
| mine.wxml has no t-cell | PASS (0 occurrences) |
| mine.wxml has letter-fallback avatar | PASS |
| category-manage.wxss uses var(--paper) | PASS (2 occurrences) |
| No TDesign imports in login.js/mine.js | PASS (none found in JS files) |
| login.json has no TDesign | PASS (empty usingComponents) |
| mine.json has no TDesign | PASS (empty usingComponents) |

## Deviations from Plan

None - plan executed exactly as written.

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: T-05-07 | pages/mine/mine.wxml | Letter avatar derived from nickName, no external input - accepted per threat model |
| threat_flag: T-05-08 | pages/mine/mine.wxss | Danger button styling, click handler unchanged - accepted per threat model |

## Self-Check: PASSED
