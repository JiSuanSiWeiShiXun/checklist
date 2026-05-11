# Testing Patterns

**Analysis Date:** 2026-05-11

## Test Framework

**Status: No formal test framework.**

This project has **no automated test framework** installed. No `jest`, `vitest`, `mocha`, or similar. No `package.json` with test dependencies. No test runner configuration.

**Microcopy audit scripts** in `test/` directory are Node.js scripts run manually via `node test/<filename>`:
- `test/test-modal-microcopy.js` (90 lines) — audits `wx.showModal` title/content strings
- `test/test-toast-microcopy.js` (90 lines) — audits `wx.showToast` title strings

**Run commands:**
```bash
node test/test-modal-microcopy.js    # Audit modal microcopy
node test/test-toast-microcopy.js    # Audit toast microcopy
```

Both scripts use `fs.readFileSync` to scan source files and regex to extract UI text. They check against the "Qingdan voice" conventions: no exclamation marks, no emoji in toast titles.

## Test File Organization

**Location:** Top-level `test/` directory, not co-located with source.

**Naming:** `test-<feature>-microcopy.js`

**Structure:**
```
project-root/
├── test/
│   ├── test-modal-microcopy.js   # Modal text audit
│   └── test-toast-microcopy.js   # Toast text audit
```

**Audit pattern:** Each script:
1. Defines a list of page files to scan
2. Uses regex to extract specific API calls (`wx.showModal`, `wx.showToast`)
3. Validates extracted strings against convention rules
4. Reports pass/fail per file with console.log
5. Exits with code 0 (pass) or 1 (fail)

```javascript
// Pattern from test-modal-microcopy.js
const blockRegex = /wx\.showModal\s*\(\s*\{([^}]+)\}\s*\)/g;
let blockMatch;
while ((blockMatch = blockRegex.exec(source)) !== null) {
  const block = blockMatch[1];
  const titleMatch = block.match(/title\s*:\s*['"`]([^'"`]+)['"`]/);
  // ... validate and report
}
```

## What's Tested

| Area | How Tested | Coverage |
|------|-----------|----------|
| Modal microcopy | `test/test-modal-microcopy.js` | Checks all `wx.showModal` title/content for exclamation marks |
| Toast microcopy | `test/test-toast-microcopy.js` | Checks all `wx.showToast` title for exclamation marks and emoji |

**Modal audit checks:** Files scanned include `pages/index/index.js`, `pages/detail/detail.js`, `pages/login/login.js`, `pages/mine/mine.js`, `pages/category-manage/category-manage.js`, `components/tree-item/tree-item.js`.

**Toast audit checks:** All page JS files (same list minus components).

## What's NOT Tested

### Core Logic — Zero Coverage

| Module | File | What's Untested |
|--------|------|-----------------|
| UUID generation | `utils/uuid.js` | No test that generated IDs are unique or valid format |
| Search | `utils/search.js` | `searchChecklists()` and `matchItems()` — no tests for keyword matching, nested item search, edge cases (empty keyword, null items, special characters) |
| CSV export | `utils/csv.js` | `exportChecklistToCSV()` — no tests for CSV escaping, hierarchy preservation, empty checklists |
| CSV import | `utils/csv.js` | `importCSVToChecklist()` — no tests for tree reconstruction from indent, duplicate title handling, malformed CSV, file size guard |
| CSV parse | `utils/csv.js` | `parseCSVField()`, `parseCSVLine()` — no tests for quoted fields, escaped quotes, edge cases |

### Page Logic — Zero Coverage

| Page | File | What's Untested |
|------|------|-----------------|
| Index page | `pages/index/index.js` | Checklist CRUD, category filtering, pin/unpin, drag reorder, CSV export, search overlay, progress computation, time formatting, migration logic |
| Detail page | `pages/detail/detail.js` | Tree item toggle/collapse/delete, parent state computation (`_computeParentState`), all-complete detection, checklist reload on `onShow`, edit dialog, CSV export |
| Login page | `pages/login/login.js` | Avatar selection, nickname input, login validation, storage write |
| Mine page | `pages/mine/mine.js` | CSV import flow, file size validation, login clear, avatar color cycling |
| Category manage | `pages/category-manage/category-manage.js` | Category rename, delete with cascade, default category protection |
| App entry | `app.js` | `loginReady` promise resolution, user info restoration from storage |

### Component Logic — Zero Coverage

| Component | File | What's Untested |
|-----------|------|-----------------|
| tree-item | `components/tree-item/tree-item.js` | Event forwarding (toggle/collapse/delete to parent), recursive rendering, leaf vs parent branch behavior |

### Integration/End-to-End — Zero Coverage

- No E2E tests (no WeChat Mini Program test framework configured)
- No integration tests for `wx.Storage` read/write flows
- No tests for `wx.showModal` user interaction flows (confirm/cancel branches)
- No tests for navigation flows (`wx.navigateTo`, `wx.redirectTo`, `wx.switchTab`, `wx.navigateBack`)

### Edge Cases — Untested

| Scenario | Risk |
|----------|------|
| Storage quota exceeded (10MB limit) | `wx.setStorageSync` throws; no tests for error handling |
| Malformed data in storage | No recovery tests |
| Empty/negatively-indented CSV rows | `importCSVToChecklist` guards exist but are untested |
| Deep tree nesting (>10 levels) | No stress test for recursive component rendering |
| Rapid successive taps | No debounce/throttle tests |
| Offline mode | App requires login; no test for offline-first behavior |

## Manual Testing Patterns

**Testing approach:** Manual testing via WeChat DevTools (开发者工具) and real device preview.

**Typical manual test flow:**
1. Open project in WeChat DevTools
2. Create a checklist, add nested items, check/uncheck items
3. Verify progress display on index card
4. Test CSV export from detail page, then CSV import from mine page
5. Test category creation, rename, delete with cascade
6. Test pin/unpin via long-press action sheet
7. Test drag reorder in edit mode
8. Test search overlay with various keywords
9. Test login flow, then clear login and re-login

**Visual/QA testing:** Design system handoff file exists (`docs/design-system/qingdan-design-system/`) for visual reference.

## WeChat Mini Program Testing

**Framework:** WeChat Mini Program provides a built-in test framework (`miniprogram-simulate` / `@miniprogram/test-util`) but it is **not installed or configured** in this project.

**No test configuration detected:**
- No `miniprogram-test` directory
- No `test.config.json`
- No `jest.config.js` with miniprogram adapter
- No CI pipeline for automated testing

## Coverage

**Requirements:** None enforced. No coverage target, no coverage tooling.

**Estimated coverage:**
- Microcopy conventions: ~100% (two audit scripts)
- Core logic (utils): 0%
- Page logic: 0%
- Component logic: 0%
- Integration/E2E: 0%

**Total automated test coverage: < 1%** (only UI string conventions are validated)

## Recommendations for Future Testing

**Priority 1: Unit tests for utilities** — `utils/uuid.js`, `utils/search.js`, `utils/csv.js` are pure JavaScript functions that are ideal candidates for testing with Jest or Vitest. They have no WeChat API dependencies.

**Priority 2: Integration tests for storage flows** — Test `_loadChecklists`/`_saveChecklists` round-trip, category cascade on delete, migration logic.

**Priority 3: Component tests** — Test tree-item event forwarding and recursive rendering using `miniprogram-simulate`.

**Recommended test structure:**
```
test/
├── unit/
│   ├── uuid.test.js
│   ├── search.test.js
│   └── csv.test.js        # export, import, parse
├── integration/
│   ├── storage-flow.test.js
│   └── category-cascade.test.js
├── components/
│   └── tree-item.test.js
└── microcopy/
    ├── test-modal-microcopy.js    # existing
    └── test-toast-microcopy.js    # existing
```

---

*Testing analysis: 2026-05-11*
