# Technology Stack

**Analysis Date:** 2026-05-21

## Languages

**Primary:**
- JavaScript (ES6+) — all application logic, utility modules, and custom components (`pages/**/*.js`, `utils/*.js`, `components/**/*.js`)
- WXML (WeiXin Markup Language) — template/view layer (`pages/**/*.wxml`, `components/**/*.wxml`)
- WXSS (WeiXin Style Sheets) — styling layer (`app.wxss`, `pages/**/*.wxss`, `components/**/*.wxss`)

**Secondary:**
- WXS (WeiXin Script) — inline scripting in `pages/index/index.wxml` for drag-and-drop touch event handling (runs natively in the view layer for performance)
- JSON — configuration files (`app.json`, `project.config.json`, `sitemap.json`, page-specific `.json` files)

## Runtime

**Environment:**
- WeChat Mini Program runtime (`libVersion: "2.32.0"` in `project.config.json`)
- AppID: `wx94604a85e6ce229d`
- Project name: `checklist-tool`

**Build Configuration (`project.config.json`):**
- `es6: true` — ES6+ transpilation enabled
- `enhance: true` — enhanced base library features
- `postcss: true` — automatic postcss processing (enables `rpx` -> `px` conversion)
- `minified: true`, `minifyWXSS: true`, `minifyWXML: true` — all assets minified in production
- `disableSWC: true` — SWC compiler disabled; uses Babel-based pipeline
- `packNpmManually: false` — npm packages automatically managed
- `uploadWithSourceMap: true` — source maps uploaded for error tracing
- `lazyCodeLoading: "requiredComponents"` — lazy loading for components

**Package Manager:**
- npm (lockfile: `package-lock.json` present)
- `"type": "commonjs"` — CommonJS module system
- Minimal dependencies — `node_modules/@img/` is empty (no runtime dependencies)

## Frameworks

**Core:**
- WeChat Mini Program framework (native) — no cross-platform wrapper (Taro, Uni-app, etc.)
- `app.json` declares `"style": "v2"` — uses WeChat Component v2 style

**UI Component Library:**
- TDesign Mini Program (`tdesign-miniprogram`) — listed as available but NOT actively imported in any page's `usingComponents`. Custom `tree-item` component (`components/tree-item/`) is used instead for hierarchical checklist UI.

**CSS/Styling:**
- Custom CSS properties (CSS variables) defined in `app.wxss`
- Full design token system: colors, typography, spacing, radii, shadows, motion
- No CSS preprocessor — pure WXSS with `:root` custom properties
- `rpx` responsive unit (built into WeChat, auto-converted via postcss)
- Semantic typography classes: `.qd-display`, `.qd-h1`, `.qd-title`, `.qd-body`, `.qd-small`, `.qd-micro`
- Design system: "Qingdan Design System" — warm paper aesthetic (cream background `#F8F4EC`, terracotta accent `#D6492A`)

## Key Dependencies

**Production (`package.json`):**
- No production dependencies declared — `"dependencies": {}` (empty)
- No external npm packages used at runtime

**Custom Utilities (`utils/`):**
- `utils/uuid.js` — UUID v4 generator (Math.random-based, sufficient for local-only use)
- `utils/csv.js` — CSV export/import with proper escaping, indent-based hierarchy reconstruction
- `utils/search.js` — Recursive checklist search across titles and nested item content

**Custom Components (`components/`):**
- `components/tree-item/` — Recursive tree node component (`tree-item` references itself as `tree-item-child`) for hierarchical checklist rendering

## Static Assets

**Icons (`static/icons/`):**
- 24 SVG icons: `plus.svg`, `check.svg`, `chevron-left.svg`, `chevron-down.svg`, `chevron-right.svg`, `trash-2.svg`, `edit-3.svg`, `search.svg`, `user.svg`, `pin.svg`, `grip-vertical.svg`, `download.svg`, `upload.svg`, `folder.svg`, `file-text.svg`, `circle.svg`, `x.svg`, `settings.svg`, `share.svg`, `info.svg`, `tag.svg`, `package.svg`, `shopping-basket.svg`, `more-horizontal.svg`, `arrow-left.svg`
- Icon system: raw SVG files served directly — no icon font or sprite sheet

**Tab Bar Icons (`static/`):**
- `tab-home.png`, `tab-home-active.png`, `tab-mine.png`, `tab-mine-active.png` — PNG icons for tabBar
- Matching SVG files also present (`tab-home.svg`, `tab-mine.svg`, etc.)

**Other Static:**
- `static/default-avatar.png` — fallback avatar image
- `static/logo-mark.svg` — brand mark on login screen

## Build & Dev Tools

**Development:**
- WeChat DevTools (official IDE) — primary development environment
- No local dev server, no hot reload (`compileHotReLoad: false`)
- `.devcontainer/` directory present — VS Code dev container configured for Claude Code

**Testing:**
- Custom Node.js test runner (`test/run-all-tests.js`) — runs all test files sequentially
- Test files: `test/test-csv.js`, `test/test-search.js`, `test/test-uuid.js`, `test/test-progress.js`, `test/test-storage.js`, `test/test-modal-microcopy.js`, `test/test-toast-microcopy.js`
- Run via: `npm test` or individual scripts (`npm run test:csv`, `npm run test:search`, etc.)
- No Jest, Mocha, or other test framework — simple assert-based custom test harness

**No CI/CD pipeline** — manual upload via WeChat DevTools

## Configuration Files

- `project.config.json` — WeChat DevTools project settings (appid, compiler settings)
- `project.private.config.json` — local/private overrides
- `app.json` — Mini Program app configuration (pages, tabBar, window settings)
- `sitemap.json` — allows all pages (`"action": "allow"`)
- `package.json` — npm manifest (minimal, no runtime dependencies)
- `app.wxss` — global styles and CSS custom properties (design tokens)

## Platform Requirements

**Development:**
- WeChat DevTools (macOS/Windows)
- Node.js for running test suite (`node test/run-all-tests.js`)

**Production:**
- WeChat Mini Program platform (iOS/Android via WeChat app)
- Zero backend — pure frontend, no server costs
- 10MB local storage limit (WeChat constraint) — sufficient for text-based checklists
- Must work offline — all data stored locally via `wx.setStorageSync`

---

*Stack analysis: 2026-05-21*