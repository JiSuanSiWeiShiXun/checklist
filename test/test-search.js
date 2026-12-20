/**
 * Test: Search functionality
 * Tests checklist and item search with various keywords
 */

const { searchChecklists, matchItems } = require('../utils/search');

function assertEqual(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\nExpected: ${JSON.stringify(expected)}\nActual: ${JSON.stringify(actual)}`);
  }
}

function assertTrue(value, message) {
  if (!value) {
    throw new Error(message || 'Assertion failed: expected true');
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

console.log('=== Search Tests ===\n');

// Test 1: Clearing the search input shows no results
test('returns no checklists when keyword is empty', () => {
  const checklists = [
    { id: '1', title: 'Shopping', items: [] },
    { id: '2', title: 'Work', items: [] },
  ];
  const result = searchChecklists(checklists, '');
  assertEqual(result, [], 'Should return no checklists');
});

// Test 2: Null, undefined, and whitespace-only keywords show no results
test('returns no checklists when keyword is blank or absent', () => {
  const checklists = [
    { id: '1', title: 'Shopping', items: [] },
  ];
  for (const keyword of [null, undefined, '   ']) {
    assertEqual(searchChecklists(checklists, keyword), [], 'Should return no checklists');
  }
});

// Test 3: Search by title
test('finds checklists by title', () => {
  const checklists = [
    { id: '1', title: 'Shopping List', items: [] },
    { id: '2', title: 'Work Tasks', items: [] },
    { id: '3', title: 'Personal', items: [] },
  ];
  const result = searchChecklists(checklists, 'work');
  assertEqual(result.length, 1, 'Should find 1 checklist');
  assertEqual(result[0].id, '2', 'Should find Work Tasks');
});

// Test 4: Case insensitive search
test('search is case insensitive', () => {
  const checklists = [
    { id: '1', title: 'SHOPPING', items: [] },
  ];
  const result = searchChecklists(checklists, 'shopping');
  assertEqual(result.length, 1, 'Should find regardless of case');
});

// Test 5: Search in nested items
test('finds checklists by item content', () => {
  const checklists = [
    {
      id: '1',
      title: 'Shopping',
      items: [
        { id: 'i1', title: 'Buy milk', children: [] },
        { id: 'i2', title: 'Buy eggs', children: [] },
      ],
    },
    {
      id: '2',
      title: 'Work',
      items: [
        { id: 'i3', title: 'Email team', children: [] },
      ],
    },
  ];
  const result = searchChecklists(checklists, 'milk');
  assertEqual(result.length, 1, 'Should find checklist containing milk');
  assertEqual(result[0].id, '1', 'Should find Shopping list');
});

// Test 6: Search in deeply nested items
test('finds checklists by deeply nested item content', () => {
  const checklists = [
    {
      id: '1',
      title: 'Parent',
      items: [
        {
          id: 'i1',
          title: 'Level 1',
          children: [
            {
              id: 'i2',
              title: 'Level 2',
              children: [
                { id: 'i3', title: 'Deep item', children: [] },
              ],
            },
          ],
        },
      ],
    },
  ];
  const result = searchChecklists(checklists, 'deep');
  assertEqual(result.length, 1, 'Should find checklist with deeply nested item');
});

// Test 7: Keyword trimming
test('trims whitespace from keyword', () => {
  const checklists = [
    { id: '1', title: 'Test', items: [] },
  ];
  const result = searchChecklists(checklists, '  test  ');
  assertEqual(result.length, 1, 'Should trim whitespace and find');
});

// Test 8: No match returns empty array
test('returns empty array when no match', () => {
  const checklists = [
    { id: '1', title: 'Shopping', items: [] },
  ];
  const result = searchChecklists(checklists, 'xyz');
  assertEqual(result.length, 0, 'Should return empty array');
});

// Test 9: matchItems helper function
test('matchItems finds items recursively', () => {
  const items = [
    { id: '1', title: 'First', children: [] },
    {
      id: '2',
      title: 'Second',
      children: [
        { id: '3', title: 'Nested', children: [] },
      ],
    },
  ];
  const result = matchItems(items, 'nested');
  assertTrue(result, 'Should find nested item');
});

// Test 10: Handles missing title gracefully
test('handles items without title', () => {
  const checklists = [
    {
      id: '1',
      title: 'Test',
      items: [
        { id: 'i1', children: [] }, // no title
      ],
    },
  ];
  const result = searchChecklists(checklists, 'test');
  assertEqual(result.length, 1, 'Should still find by checklist title');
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
