# Testing Patterns

**Analysis Date:** 2026-05-21

## Test Framework

**Runner:**
- Node.js manual test runner (`test/run-all-tests.js`)
- No Jest, Vitest, or other test framework installed
- Each test file is a standalone Node.js script with custom assertion functions

**Assertion Library:**
- Custom inline assertions: `assertTrue`, `assertEqual`, `assertNotNull`, `assertMatch`
- Pattern used across all test files:
```js
function assertTrue(value, message) {
  if (!value) {
    throw new Error(message || 'Assertion failed');
  }
}

function test(name, fn) {
  testsRun++;
  try {
    fn();
    testsPassed++;
    console.log(`✓ ${name}`);
  } catch (e) {
    testsFailed++;
    console.log(`✗ ${name}`);
    console.log(`  ${e.message}`);
  }
}
```

**Run Commands:**
```bash
node test/run-all-tests.js       # Run all test suites
node test/test-uuid.js           # Run UUID tests only
node test/test-csv.js            # Run CSV tests only
node test/test-search.js         # Run Search tests only
node test/test-progress.js       # Run Progress tests only
node test/test-storage.js        # Run Storage tests only
node test/test-modal-microcopy.js # Audit modal microcopy
node test/test-toast-microcopy.js # Audit toast microcopy
```

## Test File Organization

**Location:** Top-level `test/` directory, not co-located with source.

**Naming:** `test-<feature>.js`

**Structure:**
```
project-root/
├── test/
│   ├── run-all-tests.js         # Master test runner
│   ├── test-uuid.js             # UUID generation tests (115 lines)
│   ├── test-csv.js              # CSV export/import tests (206 lines)
│   ├── test-search.js           # Search functionality tests (191 lines)
│   ├── test-progress.js         # Progress calculation tests (226 lines)
│   ├── test-storage.js          # Storage CRUD tests (249 lines)
│   ├── test-modal-microcopy.js  # Modal text audit (91 lines)
│   └── test-toast-microcopy.js  # Toast text audit (91 lines)
```

## Test Structure

**Suite Organization:**
```javascript
// Standard pattern from test-uuid.js
let testsRun = 0;
let testsPassed = 0;
let testsFailed = 0;

function test(name, fn) {
  testsRun++;
  try {
    fn();
    testsPassed++;
    console.log(`✓ ${name}`);
  } catch (e) {
    testsFailed++;
    console.log(`✗ ${name}`);
    console.log(`  ${e.message}`);
  }
}

console.log('=== UUID Tests ===\n');

test('generates valid UUID format', () => {
  const uuid = generateUUID();
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assertMatch(uuid, uuidPattern, 'Should match UUID v4 format');
});

// ... more tests

console.log(`\n=== Summary ===`);
console.log(`Tests run: ${testsRun}`);
console.log(`Passed: ${testsPassed}`);
console.log(`Failed: ${testsFailed}`);

if (testsFailed > 0) {
  console.log('\nRESULT: FAIL');
  process.exit(1);
} else {
  console.log('\nRESULT: PASS');
  process.exit(0);
}
```

**Master runner pattern (`run-all-tests.js`):**
```javascript
const { execSync } = require('child_process');
const testFiles = ['test-csv.js', 'test-search.js', 'test-uuid.js', 'test-progress.js', 'test-storage.js'];

for (const file of testFiles) {
  console.log(`▶ Running ${file}...`);
  try {
    const output = execSync(`node ${path.join(__dirname, file)}`, { encoding: 'utf8', stdio: 'pipe' });
    console.log(output);
    passedSuites++;
  } catch (e) {
    console.log(e.stdout || e.message);
    failedSuites++;
  }
}
```

## What's Tested

### Utility Unit Tests

| Module | Test File | Tests | Coverage |
|--------|-----------|-------|----------|
| UUID generation | `test/test-uuid.js` | 8 tests | Format validation, version 4, variant, uniqueness (1000 iterations), length, hex chars only, consecutive uniqueness, segment structure |
| CSV export/import | `test/test-csv.js` | 10 tests | Simple export, comma escaping, quote escaping, simple import, hierarchical import, duplicate name handling, empty CSV, malformed CSV, file size limit (>1MB), round-trip preservation |
| Search | `test/test-search.js` | 10 tests | Empty keyword, null keyword, title search, case insensitive, nested items, deeply nested, keyword trimming, no match, matchItems helper, missing title |
| Progress calculation | `test/test-progress.js` | 10 tests | Empty items, null items, single unchecked, single checked, multiple mixed, parent with children (leaf count), deeply nested, mixed parent/leaf, rounding behavior, complex tree structure |
| Storage CRUD | `test/test-storage.js` | 10 tests | Save/retrieve checklist, update existing, delete, empty storage returns undefined, categories CRUD, user info storage, complex nested data, multiple storage keys, data isolation, migration flags |

### Microcopy Audit Tests

| Audit | Test File | What It Checks |
|-------|-----------|----------------|
| Modal text | `test/test-modal-microcopy.js` | All `wx.showModal` title/content strings for exclamation marks |
| Toast text | `test/test-toast-microcopy.js` | All `wx.showToast` title strings for exclamation marks and emoji |

**Files scanned by microcopy audits:** `pages/index/index.js`, `pages/detail/detail.js`, `pages/login/login.js`, `pages/mine/mine.js`, `pages/category-manage/category-manage.js`, `components/tree-item/tree-item.js`

### Test Patterns by Type

**Pure function tests** (UUID, CSV, Search, Progress):
- Direct function import: `const { generateUUID } = require('../utils/uuid');`
- Multiple test cases covering edge cases and normal behavior
- No mocking required (pure functions have no dependencies)

**Mock storage tests** (`test/test-storage.js`):
- Uses custom mock implementation:
```js
const mockStorage = new Map();
const mockWx = {
  setStorageSync: (key, value) => {
    mockStorage.set(key, JSON.parse(JSON.stringify(value)));
  },
  getStorageSync: (key) => {
    const value = mockStorage.get(key);
    return value !== undefined ? JSON.parse(JSON.stringify(value)) : undefined;
  },
  // ...
};
```

**Microcopy audit tests:**
- File-based regex scanning:
```js
const fs = require('fs');
const source = fs.readFileSync(filePath, 'utf8');
const regex = /wx\.showToast\s*\(\s*\{[^}]*title\s*:\s*['"`]([^'"`]+)['"`]/g;
```

## Mocking

**Framework:** No mock framework. Manual mock implementations.

**Patterns:**
- Storage mock in `test/test-storage.js` — simulates `wx.getStorageSync`/`wx.setStorageSync` with a Map
- No WeChat API mocks for other tests (pure utilities don't need them)

**What to Mock:**
- `wx.Storage` APIs for storage-related tests
- No need to mock pure functions (UUID, CSV, Search, Progress)

**What NOT to Mock:**
- Utility functions being tested directly
- Internal helper functions (`matchItems`, `computeProgress`)

## Coverage

**Requirements:** None enforced. No coverage tooling.

**Estimated coverage by module:**

| Area | Coverage | Notes |
|------|----------|-------|
| `utils/uuid.js` | ~100% | All function paths tested |
| `utils/csv.js` | ~90% | Export, import, parsing, edge cases tested; no malformed data stress tests |
| `utils/search.js` | ~95% | Search flow, nested matching, edge cases tested |
| Progress calculation | ~100% | All recursion paths, edge cases tested |
| Storage operations | ~100% (mock) | CRUD patterns tested with mock; real `wx.Storage` not tested |
| Microcopy conventions | ~100% | All toast/modal strings audited |
| Page logic | 0% | No page-level tests |
| Component logic | 0% | No component tests |
| Integration/E2E | 0% | No cross-component or storage round-trip tests |

**Total utility coverage:** ~95%

**Total application coverage:** ~10% (utilities + microcopy only)

## Test Types

**Unit Tests:**
- Scope: Individual utility functions
- Approach: Direct import, assertion-based validation
- Location: `test/test-*.js` (uuid, csv, search, progress, storage)
- Run: `node test/test-<name>.js`

**Audit Tests:**
- Scope: UI text conventions (microcopy)
- Approach: Regex scan of source files, validation against style rules
- Location: `test/test-modal-microcopy.js`, `test/test-toast-microcopy.js`
- Run: `node test/test-modal-microcopy.js`

**Integration Tests:**
- Not used — no tests for page-to-page flows, storage round-trips, or component-page interactions

**E2E Tests:**
- Not used — no WeChat Mini Program E2E framework configured

## Common Patterns

**Async Testing:**
- Not applicable — all tested functions are synchronous

**Error Testing:**
- Error return patterns tested (CSV import returns null for invalid input):
```js
test('returns null for empty CSV', () => {
  const result = importCSVToChecklist('', []);
  assertEqual(result, null, 'Should return null for empty string');
});
```

**Edge Case Testing:**
- Empty/null inputs: `test('handles null items', () => { ... })`
- Boundary conditions: `test('rounds percentage correctly', () => { ... })`
- Invalid data: `test('returns null for malformed CSV', () => { ... })`
- Size limits: `test('returns null for oversized CSV', () => { ... })`

**Round-trip Testing:**
- Export/import preservation:
```js
test('round-trip export/import preserves data', () => {
  const original = { id: 'rt-1', title: 'Round Trip Test', ... };
  const csv = exportChecklistToCSV(original);
  const imported = importCSVToChecklist(csv, []);
  assertEqual(imported.title, 'Round Trip Test', 'Title preserved');
});
```

**Uniqueness Testing:**
- Iterative uniqueness validation:
```js
test('generates unique UUIDs', () => {
  const uuids = new Set();
  for (let i = 0; i < 1000; i++) {
    uuids.add(generateUUID());
  }
  assertTrue(uuids.size === 1000, 'Should generate 1000 unique UUIDs');
});
```

## Manual Testing Patterns

**Testing approach:** Manual testing via WeChat DevTools and real device preview.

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

**Framework:** WeChat Mini Program provides `miniprogram-simulate` / `@miniprogram/test-util` but **not installed**.

**No test configuration detected:**
- No `miniprogram-test` directory
- No `test.config.json`
- No Jest/Vitest with miniprogram adapter
- No CI pipeline for automated testing

**Limitations:**
- WeChat DevTools does not support automated test execution
- Page/component tests require special miniprogram test framework
- Real device testing requires manual preview

## Test Coverage Gaps

### Page Logic — Zero Coverage

| Page | File | Untested Functionality |
|------|------|------------------------|
| Index page | `pages/index/index.js` | Checklist CRUD, category filtering, pin/unpin, drag reorder, CSV export, search overlay, migration logic |
| Detail page | `pages/detail/detail.js` | Tree item toggle/collapse/delete, `_computeParentState`, all-complete detection, checklist reload, edit dialog, CSV export |
| Login page | `pages/login/login.js` | Avatar selection, nickname input, login validation, storage write |
| Mine page | `pages/mine/mine.js` | CSV import flow, file size validation, login clear, avatar color cycling |
| Category manage | `pages/category-manage/category-manage.js` | Category rename, delete with cascade, default category protection |
| App entry | `app.js` | `loginReady` promise resolution, user info restoration |

### Component Logic — Zero Coverage

| Component | File | Untested Functionality |
|-----------|------|------------------------|
| tree-item | `components/tree-item/tree-item.js` | Event forwarding (toggle/collapse/delete to parent), recursive rendering, leaf vs parent behavior |

### Integration — Zero Coverage

| Flow | What's Untested |
|------|-----------------|
| Storage round-trip | Real `wx.Storage` operations (mock used in tests) |
| Page-to-page navigation | `wx.navigateTo`, `wx.redirectTo`, `wx.navigateBack` |
| Modal interactions | User confirm/cancel branches |
| Auth flow | Login → storage → redirect sequence |

### Edge Cases — Partially Tested

| Scenario | Coverage | Risk |
|----------|----------|------|
| Storage quota exceeded (10MB) | Not tested | `wx.setStorageSync` throws; app crashes |
| Malformed data in storage | Not tested | No recovery mechanism |
| Deep tree nesting (>10 levels) | Not tested | Recursive rendering performance |
| Rapid successive taps | Not tested | No debounce protection |
| Offline mode | Not tested | App behavior without network |

## Recommendations for Future Testing

**Priority 1: Add Jest/Vitest framework** — Replace manual test runner with a proper framework for better assertions, mocking, and coverage reporting.

**Priority 2: Page logic tests** — Test event handlers, `_computeParentState`, and data transformations. Use `miniprogram-simulate` for component/page testing.

**Priority 3: Integration tests** — Test storage round-trips with real `wx.Storage` mock, navigation flows, and modal interactions.

**Priority 4: CI integration** — Add GitHub Actions or similar CI to run tests on each push.

---

*Testing analysis: 2026-05-21*