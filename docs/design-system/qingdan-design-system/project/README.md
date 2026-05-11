# 清单 Qīngdān — Design System

A design system for **清单 (Qīngdān, "Checklist")**, a WeChat mini-program that helps people keep everyday lists: groceries to buy at the market, belongings to inventory before a move, and anything else that lives more comfortably as a list than in your head.

## Product context

Qīngdān is a **pure-frontend WeChat mini-program** — no backend, no cloud sync. Lists live in `wx.setStorage` (10MB cap per user, per mini-program), and long-term backup is the user's responsibility via CSV export to the phone's file system or other apps.

Two anchor use-cases shape every decision:

1. **买菜清单 (Grocery list)** — written quickly at home, read and tapped one-handed in a noisy market. The completed-state must be glanceable from arm's length; tap targets must work with wet thumbs.
2. **搬家清点 (Moving inventory)** — created over weeks while cataloging belongings, then verified item-by-item on moving day. Needs deep nesting (`客厅 > 家电 > 电视机`), collapse/expand, and trustworthy long-term storage (hence CSV export).

These are the same data structure but two very different reading contexts. The design system has to serve both without picking a side.

### Feature surface (v1)

| Phase | Feature |
|---|---|
| 1 | 微信登录 (WeChat OAuth) — nickname & avatar |
| 2 | 清单 CRUD; nested groups; check / uncheck; collapse / expand |
| 3 | 用户分类 (custom categories); search (titles + items); drag-reorder; multi-pin |
| 4 | CSV export (`wx.saveFileToDisk`); CSV import |

### Sources used to build this system

> **No codebase, Figma, or brand assets were attached.** The user provided only the feature specification (REQ-001) above. Brand direction, visual language, and component recreations in this system are **freshly defined** with these constraints honored:
>
> - **WeChat Mini Program platform conventions** — WeUI sizing (44pt min tap target), `rpx` grid, system font stack with PingFang SC primary
> - **Chinese-language-first typography** — line-height tuned for CJK, no italic, mixed Latin handled cleanly
> - **One-handed use** — important controls in thumb-reach zones, status colors that survive sunlight
>
> If you have an existing brand, codebase, or Figma file for Qīngdān, attach it and we'll re-anchor this system to it.

## Index

- `README.md` — this file. Brand context, content & visual fundamentals, iconography.
- `SKILL.md` — agent skill file (Claude Code compatible).
- `colors_and_type.css` — design tokens. Import this anywhere.
- `assets/` — `logo-mark.svg`, `logo-wordmark.svg`, `app-icon.svg`, plus `assets/icons/` (25 Lucide SVGs).
- `preview/` — small HTML cards that populate the Design System tab (brand, type, colors, spacing, components — 19 cards).
- `ui_kits/wechat_miniprogram/` — pixel-recreation of the mini-program with click-thru screens. See its own README for components.

## Content fundamentals

Qīngdān talks like a **friend who's lived in the same neighborhood for ten years** — practical, unhurried, never trying to dazzle. The user is doing housework, not productivity theater; the copy gets out of the way.

### Voice

- **Mandarin first, Latin second.** Every label, button, error and empty state ships in 简体中文 first. English appears only when the term is genuinely better understood in English (CSV, WeChat). Don't bilingualize for decoration.
- **You/我 — informal "你", never "您".** This is a personal tool, not a service. "您" feels like a bank app.
- **No exclamation marks** in product copy. The tone is calm. Even success messages are statements, not cheers. ("已添加到清单" not "已添加！🎉")
- **No emoji in UI chrome.** Emoji that the user *types* into list items render as themselves — those are the user's, not ours. The system itself uses no emoji.
- **Functional, not motivational.** "勾选后划除" not "完成一项，离目标更近一步". We are a checklist, not a coach.

### Casing & punctuation

- Chinese punctuation in Chinese strings (，。、？「」), Latin punctuation in Latin strings (`,`, `.`, `?`, `"`).
- **No mixed punctuation.** Don't write "完成！" — write "完成。" or just "完成".
- **One space between CJK and Latin/numerals**: "10MB 容量上限", "添加 5 项". This is the standard for high-quality Chinese typography.
- Sentence case for Latin labels: "Save to disk", not "Save To Disk".
- No trailing periods on UI labels, buttons, or list-item titles. Periods only in full sentences (empty states, hints).

### Microcopy examples

| Context | ✅ Qīngdān voice | ❌ Off-brand |
|---|---|---|
| Empty list | 还没有清单。点右下角加一个。 | 让我们一起开始你的清单之旅！🚀 |
| Add button | + 新建清单 | ➕ Create New List! |
| Confirm delete | 删除这份清单？删除后无法恢复。 | 您确定要永久删除此清单吗？ |
| CSV export success | 已保存到手机。 | 🎉 导出成功！文件已保存！ |
| Login screen | 用微信登录，看你的清单 | 立即体验智能清单管理 |
| Pinned label | 置顶 | 已置顶📌 |
| Search empty | 没找到。换个词试试。 | 抱歉，未找到任何相关结果 |

### Numbers, dates, units

- Dates: relative when recent ("3 分钟前", "昨天"), `MM-DD` when this year, `YYYY-MM-DD` otherwise. Never `2026年5月9日 14:32:01` — too official.
- Counts: "12 项" not "共有12个项目". Drop helper words wherever readable.
- Storage: "3.2 MB / 10 MB" — bare ratio, with space, no "已使用".

## Visual foundations

The design language is **paper meeting pixel**. Imagine a hand-bound notebook from a small Tokyo stationery shop, scanned at high resolution and reflowed onto a phone. Warm, organized, low-contrast where it can be, decisive where it needs to be.

### Color

- **Cream paper as the base** (`--paper #F8F4EC`) — never pure grey, never pure white. The slight warmth makes the app feel less clinical and reads better in dim indoor light (where moving inventory work happens).
- **Pure white only on raised surfaces** — cards, sheets, modals — to read as "lifted off the page".
- **One accent: terracotta-red** (`--accent #D6492A`). Used for: primary CTAs, the checked checkmark, pin glyph, unread/badge counts. Aggressive use is wrong; if everything is accented, nothing is.
- **Sage green for completed states only** (`--done #7A8B6E`). Items the user has finished with. Soft, retreating — it announces "this is done, look elsewhere".
- **No gradients.** Anywhere. The brand is flat-on-paper. Drop shadows do the lifting.
- **No tinted darks.** "Disabled" is `--ink-4 #C7BFB3` (warm grey), not "primary @ 40% opacity".

### Type

- **Two families.** Noto Sans SC (web) / PingFang SC (native) for everything Chinese. Inter for Latin and numerics. JetBrains Mono only inside CSV preview / data dumps.
- **Body text = 15px**. Same as native WeChat MP. Going smaller breaks reading-distance assumptions; going larger feels like accessibility mode.
- **Line-height 1.55 for body**. CJK glyphs are visually denser than Latin; tighter leading turns paragraphs into walls.
- **No italics.** CJK fonts have no italic; faux-italic on PingFang is ugly. Emphasize with weight (500 → 600), color, or a tiny accent dot, never slant.
- **No UPPERCASE labels.** CJK has no case; uppercased Latin in a Chinese UI looks shouty and tonally off.

### Spacing & rhythm

- **4-px base, 16-px gutter.** Page margins, card insets, separator-to-content distance — all 16. Vertical rhythm uses 8/12/16/24/32.
- **Tap targets ≥ 44px.** Non-negotiable. List rows are 56px (icon + two lines of text).
- **Generous breathing room between groups, tight rhythm within a group.** A list of items is dense (12px row gap); the gap between two groups is 24px.

### Backgrounds & textures

- **Flat color only** for surfaces. No noise, no paper-grain texture (we considered it; it doesn't render well at 3x and adds weight).
- **No full-bleed photography in product chrome.** Photos belong inside list items if the user adds them.
- **Empty-state illustrations:** placeholder, hand-drawn-feel monoline. Currently all empty states use a single line-icon glyph (basket, box, page) at 56px in `--ink-3`, centered with one line of copy. Replace with real illustrations when commissioned — *flagged as a gap*.

### Borders, hairlines, dividers

- **1px hairlines, never 2px.** Color `--hairline #E8E2D5`. Used between list rows and as card outlines for cards on cream backgrounds (where a shadow would be invisible).
- **Cards on cream paper:** 1px `--hairline` border + `--shadow-1` (very faint). Cards on white sheets: just `--hairline`, no shadow.
- **No left-border accent stripes** on cards. (Tropey, anti-pattern in this system.)

### Shadows & elevation

- **Three levels, all warm.** Shadows are `rgba(26, 23, 20, 0.04 → 0.16)` — same warm ink as text, never neutral grey. This keeps shadows feeling like part of the same "paper" world.
- `--shadow-1` for resting cards, `--shadow-2` for hover/active, `--shadow-3` for popovers, `--shadow-pop` for modals/sheets.
- **Inset shadow on pressed buttons + checked checkbox** — a small physical metaphor for "I pressed into the paper".

### Corner radii

- Tags / chips: 4px (slightly softened squares — feel like printed labels).
- Inputs / small buttons: 8px.
- **Cards, list rows, primary buttons: 12px.** This is the brand-defining radius — present everywhere.
- Sheets, modals: 16px (top-only on bottom sheets).
- Pills (filter chips, avatars): full radius.
- **Never zero radius.** Even hairline dividers wrap around 12px corners.

### Animation

- **Easing:** `cubic-bezier(0.2, 0, 0, 1)` for most transitions. The "check off" interaction uses `cubic-bezier(0.2, 0, 0, 1.2)` for a tiny 20% overshoot — the only place we let things bounce.
- **Duration:** 140ms (fast — taps), 220ms (default — sheets, drawers), 320ms (slow — page transitions).
- **No fade-in on app start.** It feels lazy. Use a structural reveal (rows slide up 8px + fade) only for first-paint of empty content.
- **Strikethrough on check** animates from left to right over 220ms; it's the signature gesture and earns the duration.
- **No looping animations.** Nothing bobs, pulses, or spins for decoration. A spinner appears only during a real wait (CSV import).

### Hover & press states

- *Hover is not a thing on touch devices*; the system targets WeChat MP. Where this design is mirrored to web (e.g. preview cards), hover = `background: var(--paper-deep)`.
- **Press state on rows:** `background: var(--paper-deep)` for 100ms, no scale.
- **Press state on primary buttons:** background → `--accent-press`, plus `--shadow-inset`. No scale-down (feels twee on a checklist).
- **Press state on checkbox:** the box scales to 0.92 for 80ms then snaps to checked.

### Transparency & blur

- **Used in exactly two places:**
  1. Bottom-sheet scrim — `rgba(26, 23, 20, 0.5)` solid, no blur (blur is expensive on low-end Android).
  2. Sticky section headers — `rgba(248, 244, 236, 0.92)` + `backdrop-filter: blur(12px)` *only on iOS*; falls back to solid `--paper` elsewhere.
- **No frosted-glass card backgrounds.** Cards are opaque.

### Layout rules

- **Single-column mobile.** Lists of lists, lists of items, settings — all stacked.
- **Top: nav title (sticky). Bottom: floating "+ 新建" FAB on list-of-lists; absent inside a list.** Don't double-up CTAs.
- **Content-edge gutter is 16px.** Inside cards, padding is 16px. Inside dense rows (item with checkbox), the checkbox sits at 16px and content starts at 48px (16 + 24-icon + 8).
- **Safe-area inset respected.** All bottom-anchored UI uses `padding-bottom: max(16px, env(safe-area-inset-bottom))`.

### Imagery vibe

If we ever ship marketing imagery, it should feel: **shot on overcast day, indoor, warm tungsten light**. Wood, paper, ceramic, fabric. Hands holding a phone. Never a smiling stock-photo person against a gradient.

## Iconography

Qīngdān uses **Lucide** (https://lucide.dev) — open-source, MIT-licensed, monoline outline icons at 1.5px stroke. No icon font — SVGs are inlined or referenced by file. The choice is pragmatic:

- **Stroke style matches the brand:** clean monoline, no fill, calligraphic in feel — pairs well with PingFang SC's stroke contrast.
- **WeChat MP-friendly:** small SVGs, no font loading, scales cleanly.
- **No proprietary icon font** in the codebase, so we don't risk drift from a private set.

A **subset of ~30 Lucide icons** lives in `assets/icons/`, copied as static SVGs at 24×24, stroke `currentColor`. The full set is available via Lucide's CDN if more are needed:

```html
<link rel="stylesheet" href="https://unpkg.com/lucide-static@latest/font/lucide.css">
```

### Icon inventory (in `assets/icons/`)

| Icon | Use | Icon | Use |
|---|---|---|---|
| `check.svg` | Checked-state inside checkbox | `circle.svg` | Unchecked checkbox |
| `pin.svg` | Pinned-list indicator + pin action | `chevron-right.svg` | Drill into list |
| `chevron-down.svg` | Expanded group | `plus.svg` | New list / new item |
| `search.svg` | Search bar | `x.svg` | Clear search / close sheet |
| `more-horizontal.svg` | Row context menu | `arrow-left.svg` | Back nav |
| `download.svg` | CSV export | `upload.svg` | CSV import |
| `folder.svg` | Group / category | `tag.svg` | Category badge |
| `edit-3.svg` | Edit list / item | `trash-2.svg` | Delete |
| `grip-vertical.svg` | Drag-reorder handle | `package.svg` | Moving inventory empty state |
| `shopping-basket.svg` | Grocery list empty state | `file-text.svg` | CSV file |
| `user.svg` | Profile fallback (no avatar) | `settings.svg` | Settings entry |
| `share.svg` | Share / save to other app | `info.svg` | Hint / explanation |

### Icon usage rules

- **Size:** 24×24 default. 20×20 in tight rows. 56×56 for empty-state hero. Never below 16×16.
- **Stroke:** always 1.5px, always `currentColor` — color the SVG via `color:` on the parent.
- **Color:** `--ink-2` for navigation icons, `--ink-3` for hint/secondary, `--accent` for the checked check and the pin, `--done` for the completed-section header marker.
- **No duotone, no fill.** If you need emphasis, change color, never style.
- **No emoji as icon substitutes.** "📌" is not an acceptable replacement for `pin.svg` — emoji rendering varies wildly by platform and breaks the brand.
- **One Unicode exception:** the Chinese "✓" rendered as a typographic glyph is permitted *only* in CSV exports (where SVG can't go). Not in UI.

> **Substitution flagged:** Lucide is being used in place of a proprietary icon set because none was provided. If Qīngdān has a custom icon set, drop it in `assets/icons/` and update the table above.

## Brand at a glance

- **Name:** 清单 (Qīngdān). Latin lockup: *Qingdan*. English subtitle: *Checklist*.
- **One-line:** 把要做的事，列清楚。 *(List what needs doing — clearly.)*
- **Aesthetic tag:** Paper meets pixel. Warm cream + ink black + one terracotta accent. WeUI rhythm, stationery soul.
- **What we are not:** Not productivity-tech (no gradients, no neon). Not WeChat-green (the accent is deliberately warm). Not playful illustration-heavy (the joy comes from rhythm and density, not mascots).
