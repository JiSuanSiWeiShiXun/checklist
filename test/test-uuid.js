/**
 * Test: UUID generation
 * Tests UUID format and uniqueness
 */

const { generateUUID } = require('../utils/uuid');

function assertTrue(value, message) {
  if (!value) {
    throw new Error(message || 'Assertion failed');
  }
}

function assertMatch(actual, pattern, message) {
  if (!pattern.test(actual)) {
    throw new Error(`${message}\nValue: ${actual}\nPattern: ${pattern}`);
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

console.log('=== UUID Tests ===\n');

// Test 1: UUID format
test('generates valid UUID format', () => {
  const uuid = generateUUID();
  // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assertMatch(uuid, uuidPattern, 'Should match UUID v4 format');
});

// Test 2: UUID version (4)
test('generates version 4 UUID', () => {
  const uuid = generateUUID();
  const parts = uuid.split('-');
  assertTrue(parts[2].startsWith('4'), 'Third part should start with 4 (version)');
});

// Test 3: UUID variant
test('generates correct variant', () => {
  const uuid = generateUUID();
  const parts = uuid.split('-');
  const variantChar = parts[3][0];
  assertTrue(['8', '9', 'a', 'b'].includes(variantChar), 'Fourth part should start with 8, 9, a, or b');
});

// Test 4: Uniqueness
test('generates unique UUIDs', () => {
  const uuids = new Set();
  for (let i = 0; i < 1000; i++) {
    uuids.add(generateUUID());
  }
  assertTrue(uuids.size === 1000, 'Should generate 1000 unique UUIDs');
});

// Test 5: Length
test('generates correct length UUID', () => {
  const uuid = generateUUID();
  assertTrue(uuid.length === 36, 'UUID should be 36 characters (including dashes)');
});

// Test 6: Hex characters only
test('uses only hex characters and dashes', () => {
  const uuid = generateUUID();
  const validPattern = /^[0-9a-f-]+$/;
  assertMatch(uuid, validPattern, 'Should only contain hex chars and dashes');
});

// Test 7: Multiple calls return different values
test('consecutive calls return different UUIDs', () => {
  const uuid1 = generateUUID();
  const uuid2 = generateUUID();
  assertTrue(uuid1 !== uuid2, 'Consecutive UUIDs should be different');
});

// Test 8: Structure
test('has correct segment lengths', () => {
  const uuid = generateUUID();
  const parts = uuid.split('-');
  assertTrue(parts.length === 5, 'Should have 5 parts');
  assertTrue(parts[0].length === 8, 'First part should be 8 chars');
  assertTrue(parts[1].length === 4, 'Second part should be 4 chars');
  assertTrue(parts[2].length === 4, 'Third part should be 4 chars');
  assertTrue(parts[3].length === 4, 'Fourth part should be 4 chars');
  assertTrue(parts[4].length === 12, 'Fifth part should be 12 chars');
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
