---
name: qingdan-design
description: Use this skill to generate well-branded interfaces and assets for 清单 (Qīngdān), a WeChat mini-program checklist tool, either for production or throwaway prototypes/mocks/etc. Contains essential design guidelines, colors, type, fonts, assets, and UI kit components for prototyping.
user-invocable: true
---

Read the README.md file within this skill, and explore the other available files.
If creating visual artifacts (slides, mocks, throwaway prototypes, etc), copy assets out and create static HTML files for the user to view. If working on production code, you can copy assets and read the rules here to become an expert in designing with this brand.
If the user invokes this skill without any other guidance, ask them what they want to build or design, ask some questions, and act as an expert designer who outputs HTML artifacts _or_ production code, depending on the need.

## Quick reference

- **Brand:** 清单 (Qīngdān, "Checklist") — WeChat mini-program for grocery & moving inventories.
- **Tokens:** `colors_and_type.css` at the root. Import once. Use vars (`var(--accent)`, `var(--paper)`) — never hard-code.
- **Voice:** Mandarin first, informal "你", no exclamations, no emoji in chrome. See README → CONTENT FUNDAMENTALS.
- **Type:** PingFang SC (native) → Noto Sans SC (web fallback). Inter for Latin. Body = 15px, line-height 1.55.
- **Color:** Cream paper background, ink-warm text, ONE terracotta accent (`#D6492A`). Sage `#7A8B6E` for done state. No gradients.
- **Radius:** 12px is the brand-defining value (cards, list rows, primary buttons). Tap target ≥ 44px.
- **Icons:** Lucide 1.5px monoline at 24×24. Static SVGs in `assets/icons/`. Use `currentColor`.
- **Logos:** `assets/logo-mark.svg`, `assets/logo-wordmark.svg`, `assets/app-icon.svg`.
- **UI kit:** `ui_kits/wechat_miniprogram/` — copy `components.jsx` + `icons.jsx` + `screens.jsx` to bootstrap a prototype.

## Substitutions flagged

- **PingFang SC** is Apple-proprietary; ships only as a native fallback. **Noto Sans SC** (Google Fonts) is the webfont. If you want pixel parity with the native iOS app on web, ship PingFang SC privately.
- **Lucide** icons are used in place of a proprietary icon set (none was provided).
