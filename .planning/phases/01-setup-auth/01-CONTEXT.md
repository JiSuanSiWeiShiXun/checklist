# Phase 1: Setup + Auth - Context

**Gathered:** 2026-04-29
**Status:** Ready for planning

<domain>
## Phase Boundary

Delivers: WeChat Mini Program project scaffold + login page + user authentication flow + home screen entry.
Pure frontend, no backend. User can open mini program, log in with WeChat identity (nickname + avatar), and see a polished home screen.

</domain>

<decisions>
## Implementation Decisions

### Project Structure
- Use native WeChat Mini Program structure (`pages/`, `components/`, `app.js`)
- No cross-platform frameworks (Taro / uni-app) — native is simpler and sufficient

### Project Creation
- Use WeChat Developer Tools IDE to create the project directly
- Do not use `miniprogram-cli` (stagnant since 2018, dependencies outdated)
- Start with test AppID (测试号), switch to real AppID later when needed for debugging

### UI Component Library
- Use **TDesign Miniprogram** (腾讯官方组件库)
- Rationale: actively maintained (v1.14.0 Apr 2026), complete design system, built-in dark mode, 70+ components, systematic design tokens
- NPM package: `tdesign-miniprogram`

### Authentication
- **OVERRIDDEN** (research finding): `wx.getUserProfile` is deprecated since base library 2.27.1+ — returns fake gray avatar and "微信用户"
- Use **`<button open-type="chooseAvatar">` + `<input type="nickname">`** — official replacement
- Login flow: User taps avatar button → system picker lets them choose an avatar → taps nickname input → types name → submit → store to `wx.setStorageSync('userInfo', { avatarUrl, nickName })` → navigate to home screen
- Session persistence: check `wx.getStorageSync('userInfo')` on app launch; if present, skip login screen
- No openId / server-side verification (personal tool, not needed)
- Login page should have app branding, avatar picker button, and nickname input field

### Home Screen Design
- Top bar: user avatar + nickname + search input
- Middle: horizontal scrollable category tabs (Default, + New Category) + floating "Create" button
- Main: checklist cards sorted by most recently modified
  - Pinned cards at top with pin indicator
  - Each card shows: title, completion progress bar, last modified time
- Bottom: TabBar (首页 | 我的)
- Design goal: clean, modern, aesthetic — leverage TDesign's design tokens for consistency

### Data Storage
- All data via `wx.setStorageSync` / `wx.getStorageSync`
- 10MB storage limit — sufficient for text-based checklists

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Config
- `.planning/PROJECT.md` — Project context, core value, constraints
- `.planning/ROADMAP.md` — Phase goals, success criteria
- `.planning/REQUIREMENTS.md` — Functional requirements (FR-001)
- `.planning/config.json` — Workflow preferences

### Phase Spec
- `.planning/ROADMAP.md` — Phase 1 section (goal, success criteria, plan count)

</canonical_refs>

<specifics>
## Specific Implementation Notes

### Login Page Flow
1. App launches → `app.onLaunch` checks `wx.getStorageSync('userInfo')`
2. If no userInfo → show login page with app branding + avatar picker button + nickname input
3. User taps avatar button → `<button open-type="chooseAvatar">` → system avatar picker → avatar selected
4. User taps nickname input → `<input type="nickname">` → user types name
5. User taps "完成" button → `wx.setStorageSync('userInfo', { avatarUrl, nickName })` → `wx.switchTab` to home
6. On app re-launch → if userInfo exists in storage → skip login, go directly to home

### App Launch Async Safety
- `app.onLaunch` is async, page `onLoad` may fire before app initialization completes
- Use Promise-based pattern: `app.loginReady` — pages `await` this before accessing global data

### Home Screen Layout
- Use TDesign components: `t-navbar`, `t-search`, `t-tabs` (for categories), `t-cell` (for checklist items), `t-button` (for FAB), `t-tab-bar` (for bottom navigation)
- Progress bar: `t-linear-progress`
- Pin indicator: small icon in card header (use TDesign `t-icon` component)

### App Structure
```
├── app.js          # App entry, global state, login check
├── app.json        # App config, pages, tabBar, usingComponents
├── app.wxss        # Global styles, TDesign imports
├── pages/
│   ├── login/      # Login page
│   ├── index/      # Home screen (checklist list)
│   └── mine/       # User profile page
└── components/     # Shared components (to be built in later phases)
```

</specifics>

<deferred>
## Deferred Ideas

None for this phase — CSV export/import is Phase 4, nested checklist is Phase 2, categories/search/sort is Phase 3.

</deferred>

---

*Phase: 01-setup-auth*
*Context gathered: 2026-04-29 via /gsd-discuss-phase*
