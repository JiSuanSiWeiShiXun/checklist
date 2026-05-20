/**
 * Test: Storage operations
 * Tests local storage CRUD operations
 */

function assertEqual(actual, expected, message) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${message}\nExpected: ${JSON.stringify(expected)}\nActual: ${JSON.stringify(actual)}`);
  }
}

function assertTrue(value, message) {
  if (!value) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertNotNull(value, message) {
  if (value === null || value === undefined) {
    throw new Error(message || 'Value is null/undefined');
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

// Mock storage for testing
const mockStorage = new Map();

const mockWx = {
  setStorageSync: (key, value) => {
    mockStorage.set(key, JSON.parse(JSON.stringify(value)));
  },
  getStorageSync: (key) => {
    const value = mockStorage.get(key);
    return value !== undefined ? JSON.parse(JSON.stringify(value)) : undefined;
  },
  removeStorageSync: (key) => {
    mockStorage.delete(key);
  },
  clearStorage: () => {
    mockStorage.clear();
  },
};

console.log('=== Storage Tests ===\n');

// Test 1: Save and retrieve checklist
test('saves and retrieves checklist', () => {
  mockWx.clearStorage();
  const checklist = {
    id: 'c1',
    title: 'Test',
    items: [],
    createdAt: 123,
    updatedAt: 123,
  };

  mockWx.setStorageSync('checklists', [checklist]);
  const retrieved = mockWx.getStorageSync('checklists');

  assertEqual(retrieved.length, 1, 'Should have 1 checklist');
  assertEqual(retrieved[0].id, 'c1', 'ID should match');
  assertEqual(retrieved[0].title, 'Test', 'Title should match');
});

// Test 2: Update existing checklist
test('updates existing checklist', () => {
  mockWx.clearStorage();
  const checklists = [
    { id: 'c1', title: 'Old', items: [], createdAt: 100, updatedAt: 100 },
    { id: 'c2', title: 'Other', items: [], createdAt: 200, updatedAt: 200 },
  ];
  mockWx.setStorageSync('checklists', checklists);

  const updated = mockWx.getStorageSync('checklists');
  updated[0].title = 'New';
  updated[0].updatedAt = 300;
  mockWx.setStorageSync('checklists', updated);

  const result = mockWx.getStorageSync('checklists');
  assertEqual(result[0].title, 'New', 'Title should be updated');
  assertEqual(result[0].updatedAt, 300, 'UpdatedAt should change');
  assertEqual(result[1].title, 'Other', 'Other checklist unchanged');
});

// Test 3: Delete checklist
test('deletes checklist', () => {
  mockWx.clearStorage();
  mockWx.setStorageSync('checklists', [
    { id: 'c1', title: 'Keep', items: [] },
    { id: 'c2', title: 'Delete', items: [] },
  ]);

  const current = mockWx.getStorageSync('checklists');
  const filtered = current.filter(c => c.id !== 'c2');
  mockWx.setStorageSync('checklists', filtered);

  const result = mockWx.getStorageSync('checklists');
  assertEqual(result.length, 1, 'Should have 1 checklist');
  assertEqual(result[0].title, 'Keep', 'Should keep correct checklist');
});

// Test 4: Empty storage returns undefined
test('returns undefined for empty key', () => {
  mockWx.clearStorage();
  const result = mockWx.getStorageSync('checklists');
  assertEqual(result, undefined, 'Should return undefined');
});

// Test 5: Categories CRUD
test('CRUD operations on categories', () => {
  mockWx.clearStorage();

  // Create
  const categories = [{ id: 'default', name: '默认分类', createdAt: 123 }];
  mockWx.setStorageSync('categories', categories);

  // Read
  const read = mockWx.getStorageSync('categories');
  assertEqual(read.length, 1, 'Should have 1 category');

  // Update
  read[0].name = '默认';
  mockWx.setStorageSync('categories', read);

  const updated = mockWx.getStorageSync('categories');
  assertEqual(updated[0].name, '默认', 'Name updated');

  // Delete
  mockWx.removeStorageSync('categories');
  const deleted = mockWx.getStorageSync('categories');
  assertEqual(deleted, undefined, 'Should be deleted');
});

// Test 6: User info storage
test('stores user info', () => {
  mockWx.clearStorage();
  const userInfo = {
    avatarUrl: 'https://example.com/avatar.jpg',
    nickName: 'TestUser',
  };
  mockWx.setStorageSync('userInfo', userInfo);

  const retrieved = mockWx.getStorageSync('userInfo');
  assertEqual(retrieved.nickName, 'TestUser', 'Nickname stored');
  assertEqual(retrieved.avatarUrl, 'https://example.com/avatar.jpg', 'Avatar stored');
});

// Test 7: Complex nested data
test('stores complex nested checklist data', () => {
  mockWx.clearStorage();
  const checklist = {
    id: 'c1',
    title: 'Complex',
    items: [
      {
        id: 'i1',
        title: 'Parent',
        checked: false,
        indeterminate: true,
        collapsed: false,
        children: [
          { id: 'i1-1', title: 'Child', checked: true, children: [] },
        ],
      },
    ],
    categoryId: 'default',
    pinned: true,
    createdAt: 123,
    updatedAt: 456,
  };

  mockWx.setStorageSync('checklists', [checklist]);
  const retrieved = mockWx.getStorageSync('checklists');

  assertEqual(retrieved[0].items[0].title, 'Parent', 'Parent preserved');
  assertEqual(retrieved[0].items[0].children[0].title, 'Child', 'Child preserved');
  assertEqual(retrieved[0].items[0].indeterminate, true, 'State preserved');
  assertEqual(retrieved[0].pinned, true, 'Pinned preserved');
});

// Test 8: Multiple storage keys
test('handles multiple storage keys', () => {
  mockWx.clearStorage();

  mockWx.setStorageSync('checklists', [{ id: 'c1' }]);
  mockWx.setStorageSync('categories', [{ id: 'cat1' }]);
  mockWx.setStorageSync('userInfo', { nickName: 'User' });

  const checklists = mockWx.getStorageSync('checklists');
  const categories = mockWx.getStorageSync('categories');
  const userInfo = mockWx.getStorageSync('userInfo');

  assertEqual(checklists[0].id, 'c1', 'Checklists stored');
  assertEqual(categories[0].id, 'cat1', 'Categories stored');
  assertEqual(userInfo.nickName, 'User', 'UserInfo stored');
});

// Test 9: Data isolation
test('storage keys are isolated', () => {
  mockWx.clearStorage();

  mockWx.setStorageSync('key1', 'value1');
  mockWx.setStorageSync('key2', 'value2');

  const val1 = mockWx.getStorageSync('key1');
  const val2 = mockWx.getStorageSync('key2');

  assertEqual(val1, 'value1', 'Key1 isolated');
  assertEqual(val2, 'value2', 'Key2 isolated');
});

// Test 10: Migration flag
test('stores migration flags', () => {
  mockWx.clearStorage();
  mockWx.setStorageSync('phase3_migrated', true);

  const migrated = mockWx.getStorageSync('phase3_migrated');
  assertEqual(migrated, true, 'Migration flag stored');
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
