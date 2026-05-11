# Technology Stack

**Analysis Date:** 2026-05-11

## Languages

**Primary:**
- JavaScript (ES6+) — all application logic, utility modules, and custom components
- WXML (WeiXin Markup Language) — template/view layer
- WXSS (WeiXin Style Sheets) — styling layer

**Secondary:**
- WXS (WeiXin Script) — inline scripting in `pages/index/index.wxml` for drag-and-drop touch event handling (runs natively in the view layer for performance)

## Runtime

**Environment:**
- WeChat Mini Program runtime (`libVersion: "latest"` in `project.config.json`)
- AppID: `wx69768997e4e86cd7`
- Project name: `checklist-tool`

**Build Configuration (`project.config.json`):**
- `es6: true` — ES6+ transpilation enabled
- `enhance: true` — enhanced base library features
- `postcss: true` — automatic postcss processing (enables `rpx` → `px` conversion)
- `minified: true`, `minifyWXSS: true`, `minifyWXML: true` — all assets minified in production
- `disableSWC: true` — SWC compiler disabled; uses Babel-based pipeline
- `packNpmManually: true` — npm packages manually bundled via `miniprogram_npm/`
- `uploadWithSourceMap: true` — source maps uploaded for error tracing

**Package Manager:**
- npm (lockfile: `package-lock.json` present)
- `"type": "commonjs"` — CommonJS module system

## Frameworks

**Core:**
- WeChat Mini Program framework (native) — no cross-platform wrapper (Taro, Uni-app, etc.)
- `app.json` declares `"style": "v2"` — uses WeChat Component v2 style

**UI Component Library:**
- TDesign Mini Program (`tdesign-miniprogram`) — bundled in `miniprogram_npm/`, provides ~80+ components (button, dialog, popup, tabs, etc.). Not actively imported in current pages but available in the dist tree.

**CSS/Styling:**
- Custom CSS properties (CSS variables) defined in `app.wxss` (225 lines)
- Full design token system: colors, typography, spacing, radii, shadows, motion
- No CSS preprocessor — pure WXSS with `:root` custom properties
- `rpx` responsive unit (built into WeChat, auto-converted via postcss)
- Semantic typography classes: `.qd-display`, `.qd-h1`, `.qd-title`, `.qd-body`, `.qd-small`, `.qd-micro`
- Design system: "Qingdan Design System" — warm paper aesthetic (cream background `#F8F4EC`, terracotta accent `#D6492A`)

## Key Dependencies

**Production (`package.json`):**
- No production dependencies declared in `package.json` — `"dependencies": {}` (empty)
- TDesign Mini Program pre-bundled into `miniprogram_npm/tdesign-miniprogram/` — installed separately and manually packed

**Custom Utilities (`utils/`):**
- `utils/uuid.js` — UUID v4 generator (Math.random-based, sufficient for local-only use)
- `utils/csv.js` — CSV export/import with proper escaping, indent-based hierarchy reconstruction
- `utils/search.js` — Recursive checklist search across titles and nested item content

**Custom Components (`components/`):**
- `components/tree-item/` — Recursive tree node component (`tree-item` references itself as `tree-item-child`) for hierarchical checklist rendering

## Static Assets

**Icons (`static/icons/`):**
- 24 SVG icons: `plus.svg`, `check.svg`, `chevron-left.svg`, `chevron-down.svg`, `trash-2.svg`, `edit-3.svg`, `search.svg`, `user.svg`, `pin.svg`, `grip-vertical.svg`, `download.svg`, `upload.svg`, `folder.svg`, `file-text.svg`, `circle.svg`, `x.svg`, `settings.svg`, `share.svg`, `info.svg`, `tag.svg`, `package.svg`, `shopping-basket.svg`, `more-horizontal.svg`, `arrow-left.svg`
- Icon system: raw SVG files served directly — no icon font or sprite sheet

**Tab Bar Icons (`static/`):**
- `tab-home.png`, `tab-home-active.png`, `tab-mine.png`, `tab-mine-active.png` — PNG icons for tabBar
- Matching SVG files also present (`tab-home.svg`, etc.)

**Other Static:**
- `static/default-avatar.png` — fallback avatar
- `static/logo-mark.svg` — brand mark on login screen

## Build & Dev Tools

**Development:**
- WeChat DevTools (official IDE) — primary development environment
- No local dev server, no hot reload (`compileHotReLoad: false`)
- `.devcontainer/` directory present — VS Code dev container configured

**Testing:**
- No test framework configured — `"test": "echo \"Error: no test specified\" && exit 1"` in `package.json`
- `test/` directory exists but empty or minimal

**No CI/CD pipeline** — manual upload via WeChat DevTools

## Configuration Files

- `project.config.json` — WeChat DevTools project settings
- `project.private.config.json` — local/private overrides (git-ignored or personal)
- `app.json` — Mini Program app configuration (pages, tabBar, window settings)
- `sitemap.json` — allows all pages (`"action": "allow"`)
- `package.json` — npm manifest (minimal)

## Platform Requirements

**Development:**
- WeChat DevTools (macOS/Windows)
- Node.js for npm dependency management (TDesign)

**Production:**
- WeChat Mini Program platform (iOS/Android via WeChat app)
- Zero backend — pure frontend, no server costs
- 10MB local storage limit (WeChat constraint) — sufficient for text-based checklists
- Must work offline — all data stored locally via `wx.setStorageSync`

---

*Stack analysis: 2026-05-11*
