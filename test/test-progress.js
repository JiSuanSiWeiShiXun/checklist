/**
 * Test: Progress calculation
 * Tests checklist completion percentage calculation
 */

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}\nExpected: ${expected}\nActual: ${actual}`);
  }
}

function assertTrue(value, message) {
  if (!value) {
    throw new Error(message || 'Assertion failed');
  }
}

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

// Simulate the progress calculation from index.js
function computeProgress(items) {
  if (!items || items.length === 0) return { checked: 0, total: 0, percent: 0 };
  let checked = 0;
  let total = 0;
  const count = (nodes) => {
    for (const node of nodes) {
      if (!node.children || node.children.length === 0) {
        total++;
        if (node.checked) checked++;
      } else {
        count(node.children);
      }
    }
  };
  count(items);
  return { checked, total, percent: total > 0 ? Math.round((checked / total) * 100) : 0 };
}

console.log('=== Progress Calculation Tests ===\n');

// Test 1: Empty items
test('returns zero for empty items', () => {
  const result = computeProgress([]);
  assertEqual(result.checked, 0, 'Checked should be 0');
  assertEqual(result.total, 0, 'Total should be 0');
  assertEqual(result.percent, 0, 'Percent should be 0');
});

// Test 2: Null items
test('handles null items', () => {
  const result = computeProgress(null);
  assertEqual(result.checked, 0, 'Checked should be 0');
  assertEqual(result.total, 0, 'Total should be 0');
  assertEqual(result.percent, 0, 'Percent should be 0');
});

// Test 3: Single unchecked item
test('calculates for single unchecked item', () => {
  const items = [{ id: '1', title: 'Task', checked: false, children: [] }];
  const result = computeProgress(items);
  assertEqual(result.checked, 0, 'Checked should be 0');
  assertEqual(result.total, 1, 'Total should be 1');
  assertEqual(result.percent, 0, 'Percent should be 0');
});

// Test 4: Single checked item
test('calculates for single checked item', () => {
  const items = [{ id: '1', title: 'Task', checked: true, children: [] }];
  const result = computeProgress(items);
  assertEqual(result.checked, 1, 'Checked should be 1');
  assertEqual(result.total, 1, 'Total should be 1');
  assertEqual(result.percent, 100, 'Percent should be 100');
});

// Test 5: Multiple items mixed
test('calculates for multiple items', () => {
  const items = [
    { id: '1', title: 'Task 1', checked: true, children: [] },
    { id: '2', title: 'Task 2', checked: false, children: [] },
    { id: '3', title: 'Task 3', checked: true, children: [] },
  ];
  const result = computeProgress(items);
  assertEqual(result.checked, 2, 'Checked should be 2');
  assertEqual(result.total, 3, 'Total should be 3');
  assertEqual(result.percent, 67, 'Percent should be 67 (rounded)');
});

// Test 6: Parent with children (only leaf nodes count)
test('only counts leaf nodes', () => {
  const items = [
    {
      id: '1',
      title: 'Parent',
      checked: true,
      children: [
        { id: '1-1', title: 'Child 1', checked: true, children: [] },
        { id: '1-2', title: 'Child 2', checked: false, children: [] },
      ],
    },
  ];
  const result = computeProgress(items);
  assertEqual(result.checked, 1, 'Checked should be 1 (only leaves)');
  assertEqual(result.total, 2, 'Total should be 2 (only leaves)');
  assertEqual(result.percent, 50, 'Percent should be 50');
});

// Test 7: Deeply nested items
test('calculates for deeply nested items', () => {
  const items = [
    {
      id: '1',
      title: 'Level 1',
      checked: false,
      children: [
        {
          id: '1-1',
          title: 'Level 2',
          checked: false,
          children: [
            { id: '1-1-1', title: 'Level 3a', checked: true, children: [] },
            { id: '1-1-2', title: 'Level 3b', checked: true, children: [] },
            { id: '1-1-3', title: 'Level 3c', checked: false, children: [] },
          ],
        },
      ],
    },
  ];
  const result = computeProgress(items);
  assertEqual(result.checked, 2, 'Checked should be 2');
  assertEqual(result.total, 3, 'Total should be 3');
  assertEqual(result.percent, 67, 'Percent should be 67');
});

// Test 8: Mixed parent and leaf at same level
test('handles mixed parent and leaf at same level', () => {
  const items = [
    { id: '1', title: 'Leaf', checked: true, children: [] },
    {
      id: '2',
      title: 'Parent',
      checked: false,
      children: [
        { id: '2-1', title: 'Child', checked: true, children: [] },
      ],
    },
  ];
  const result = computeProgress(items);
  assertEqual(result.checked, 2, 'Checked should be 2');
  assertEqual(result.total, 2, 'Total should be 2 (1 leaf + 1 child)');
  assertEqual(result.percent, 100, 'Percent should be 100');
});

// Test 9: Rounding behavior
test('rounds percentage correctly', () => {
  const items = [
    { id: '1', title: 'Task 1', checked: true, children: [] },
    { id: '2', title: 'Task 2', checked: true, children: [] },
    { id: '3', title: 'Task 3', checked: false, children: [] },
  ];
  const result = computeProgress(items);
  assertEqual(result.percent, 67, 'Should round 66.67 to 67');
});

// Test 10: All children structure
test('handles complex tree structure', () => {
  const items = [
    {
      id: '1',
      title: 'A',
      checked: false,
      children: [
        { id: '1-1', title: 'A1', checked: true, children: [] },
        { id: '1-2', title: 'A2', checked: true, children: [] },
      ],
    },
    {
      id: '2',
      title: 'B',
      checked: false,
      children: [
        { id: '2-1', title: 'B1', checked: false, children: [] },
        {
          id: '2-2',
          title: 'B2',
          checked: false,
          children: [
            { id: '2-2-1', title: 'B2-1', checked: true, children: [] },
          ],
        },
      ],
    },
  ];
  const result = computeProgress(items);
  assertEqual(result.total, 4, 'Total should be 4 leaves');
  assertEqual(result.checked, 3, 'Checked should be 3');
  assertEqual(result.percent, 75, 'Percent should be 75');
});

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
