/**
 * Test Runner: Execute all tests
 * Runs all test suites and reports combined results
 */

const { execSync } = require('child_process');
const path = require('path');

const testFiles = [
  'test-csv.js',
  'test-search.js',
  'test-uuid.js',
  'test-progress.js',
  'test-storage.js',
  'test-store.js',
  'test-safety.js',
  'test-moving.js',
  'test-moving-flow.js',
  'test-moving-local.js',
  'test-moving-local-page.js',
];

console.log('╔════════════════════════════════════════════════════════════╗');
console.log('║     微信小程序清单工具 - 单元测试套件                      ║');
console.log('╚════════════════════════════════════════════════════════════╝\n');

let totalSuites = 0;
let passedSuites = 0;
let failedSuites = 0;

for (const file of testFiles) {
  totalSuites++;
  console.log(`\n▶ Running ${file}...`);
  console.log('─'.repeat(60));

  try {
    const output = execSync(`node ${path.join(__dirname, file)}`, {
      encoding: 'utf8',
      stdio: 'pipe',
    });
    console.log(output);
    passedSuites++;
  } catch (e) {
    console.log(e.stdout || e.message);
    if (e.stderr) console.error(e.stderr);
    failedSuites++;
  }
}

console.log('\n' + '═'.repeat(60));
console.log('                     测试总结');
console.log('═'.repeat(60));
console.log(`测试套件: ${totalSuites}`);
console.log(`通过: ${passedSuites} ✓`);
console.log(`失败: ${failedSuites} ✗`);
console.log('═'.repeat(60));

if (failedSuites > 0) {
  console.log('\n❌ 测试结果: 失败');
  process.exit(1);
} else {
  console.log('\n✅ 测试结果: 全部通过');
  process.exit(0);
}
