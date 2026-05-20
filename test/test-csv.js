/**
 * Test: CSV export/import functionality
 * Tests checklist to CSV conversion and round-trip import
 */

const { exportChecklistToCSV, importCSVToChecklist } = require('../utils/csv');

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}\nExpected: ${expected}\nActual: ${actual}`);
  }
}

function assertTrue(value, message) {
  if (!value) {
    throw new Error(message || 'Assertion failed: expected true');
  }
}

function assertNotNull(value, message) {
  if (value === null || value === undefined) {
    throw new Error(message || 'Assertion failed: value is null/undefined');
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

console.log('=== CSV Export/Import Tests ===\n');

// Test 1: Export simple checklist
test('exports simple checklist with title and items', () => {
  const checklist = {
    id: 'test-1',
    title: 'Test Checklist',
    description: 'A test',
    items: [
      { id: 'i1', title: 'Item 1', checked: false, children: [], collapsed: false, indeterminate: false },
      { id: 'i2', title: 'Item 2', checked: true, children: [], collapsed: false, indeterminate: false },
    ],
    createdAt: 1234567890,
    updatedAt: 1234567890,
    categoryId: 'default',
    pinned: false,
  };

  const csv = exportChecklistToCSV(checklist);
  assertTrue(csv.includes('checklist_title'), 'Should have title row');
  assertTrue(csv.includes('Test Checklist'), 'Should contain title');
  assertTrue(csv.includes('Item 1'), 'Should contain item 1');
  assertTrue(csv.includes('Item 2'), 'Should contain item 2');
});

// Test 2: CSV escaping with commas
test('escapes commas in titles', () => {
  const checklist = {
    id: 'test-2',
    title: 'Item, with comma',
    description: '',
    items: [],
    createdAt: 0,
    updatedAt: 0,
    categoryId: 'default',
    pinned: false,
  };

  const csv = exportChecklistToCSV(checklist);
  assertTrue(csv.includes('"Item, with comma"'), 'Should quote comma-containing title');
});

// Test 3: CSV escaping with quotes
test('escapes quotes in titles', () => {
  const checklist = {
    id: 'test-3',
    title: 'Item with "quotes"',
    description: '',
    items: [],
    createdAt: 0,
    updatedAt: 0,
    categoryId: 'default',
    pinned: false,
  };

  const csv = exportChecklistToCSV(checklist);
  assertTrue(csv.includes('"Item with ""quotes"""'), 'Should double-quote inner quotes');
});

// Test 4: Import simple CSV
test('imports simple CSV correctly', () => {
  const csv = `type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate
checklist_title,0,Imported List,,,,,,,
checklist_desc,0,,,,,,,,
item,0,Task A,false,,,,,,
item,0,Task B,true,,,,,,
`;

  const result = importCSVToChecklist(csv, []);
  assertNotNull(result, 'Should return a checklist');
  assertEqual(result.title, 'Imported List', 'Should have correct title');
  assertEqual(result.items.length, 2, 'Should have 2 items');
  assertEqual(result.items[0].title, 'Task A', 'First item should be Task A');
  assertEqual(result.items[0].checked, false, 'Task A should be unchecked');
  assertEqual(result.items[1].checked, true, 'Task B should be checked');
});

// Test 5: Import with hierarchy
test('imports hierarchical items with correct nesting', () => {
  const csv = `type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate
checklist_title,0,Nested List,,,,,,,
item,0,Parent,false,,,,,,
item,1,Child 1,false,,,,,,
item,1,Child 2,true,,,,,,
item,0,Another Parent,false,,,,,,
`;

  const result = importCSVToChecklist(csv, []);
  assertEqual(result.items.length, 2, 'Should have 2 root items');
  assertEqual(result.items[0].title, 'Parent', 'First root should be Parent');
  assertEqual(result.items[0].children.length, 2, 'Parent should have 2 children');
  assertEqual(result.items[0].children[0].title, 'Child 1', 'First child should be Child 1');
});

// Test 6: Duplicate name handling
test('handles duplicate checklist names', () => {
  const csv = `type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate
checklist_title,0,Existing Name,,,,,,,
`;

  const result = importCSVToChecklist(csv, ['Existing Name']);
  assertEqual(result.title, 'Existing Name (1)', 'Should append (1) to duplicate name');
});

// Test 7: Empty CSV handling
test('returns null for empty CSV', () => {
  const result = importCSVToChecklist('', []);
  assertEqual(result, null, 'Should return null for empty string');
});

// Test 8: Invalid CSV handling
test('returns null for malformed CSV', () => {
  const result = importCSVToChecklist('not,a,valid,csv', []);
  assertEqual(result, null, 'Should return null for invalid CSV');
});

// Test 9: File size limit
test('returns null for oversized CSV', () => {
  const hugeCSV = 'type,indent,title,checked\nchecklist_title,0,Big\n' + 'item,0,x,true\n'.repeat(100000);
  const result = importCSVToChecklist(hugeCSV, []);
  assertEqual(result, null, 'Should return null for oversized file (>1MB)');
});

// Test 10: Round-trip export/import
test('round-trip export/import preserves data', () => {
  const original = {
    id: 'rt-1',
    title: 'Round Trip Test',
    description: 'Testing round trip',
    items: [
      { id: 'a', title: 'Item A', checked: true, children: [], collapsed: false, indeterminate: false },
      { id: 'b', title: 'Item B', checked: false, children: [
        { id: 'c', title: 'Sub-item', checked: false, children: [], collapsed: false, indeterminate: false }
      ], collapsed: false, indeterminate: false },
    ],
    createdAt: 1234567890,
    updatedAt: 1234567890,
    categoryId: 'default',
    pinned: false,
  };

  const csv = exportChecklistToCSV(original);
  const imported = importCSVToChecklist(csv, []);

  assertEqual(imported.title, 'Round Trip Test', 'Title preserved');
  assertEqual(imported.items.length, 2, 'Item count preserved');
  assertEqual(imported.items[0].title, 'Item A', 'First item preserved');
  assertEqual(imported.items[0].checked, true, 'Checked state preserved');
  assertEqual(imported.items[1].children.length, 1, 'Nested children preserved');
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
