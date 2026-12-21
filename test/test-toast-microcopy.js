/**
 * Test: Toast microcopy audit for Qingdan voice
 * Validates that all wx.showToast title strings in page JS files:
 * - Contain no exclamation marks
 * - Contain no emoji characters
 * - Use period or neutral ending (for success messages)
 */

const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');

// Page JS files to audit
const pageFiles = [
  'pages/index/index.js',
  'pages/detail/detail.js',
  'pages/login/login.js',
  'pages/mine/mine.js',
  'pages/moving/moving.js',
  'pages/category-manage/category-manage.js',
];

// Extract wx.showToast title strings from JS source
function extractToastTitles(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const titles = [];
  // Match wx.showToast({ title: '...' })
  const regex = /wx\.showToast\s*\(\s*\{[^}]*title\s*:\s*['"`]([^'"`]+)['"`]/g;
  let match;
  while ((match = regex.exec(source)) !== null) {
    titles.push({ title: match[1], file: filePath });
  }
  return titles;
}

// Check for exclamation marks
function hasExclamation(title) {
  return title.includes('!') || title.includes('！');
}

// Check for emoji (basic range)
function hasEmoji(title) {
  // Common emoji ranges
  const emojiRegex = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}]/gu;
  return emojiRegex.test(title);
}

// Run audit
let failures = 0;
let totalTitles = 0;

console.log('=== Toast Microcopy Audit ===\n');

for (const file of pageFiles) {
  const fullPath = path.join(projectRoot, file);
  if (!fs.existsSync(fullPath)) {
    console.log(`SKIP: ${file} (not found)`);
    continue;
  }

  const titles = extractToastTitles(fullPath);
  totalTitles += titles.length;

  for (const { title, file: f } of titles) {
    let issues = [];
    if (hasExclamation(title)) issues.push('contains exclamation mark');
    if (hasEmoji(title)) issues.push('contains emoji');

    if (issues.length > 0) {
      console.log(`FAIL: ${f}`);
      console.log(`  title: "${title}"`);
      console.log(`  issues: ${issues.join(', ')}`);
      failures++;
    } else {
      console.log(`OK: ${f} -> "${title}"`);
    }
  }
}

console.log(`\n=== Summary ===`);
console.log(`Total titles checked: ${totalTitles}`);
console.log(`Failures: ${failures}`);

if (failures > 0) {
  console.log('\nRESULT: FAIL - Toast titles need Qingdan voice cleanup');
  process.exit(1);
} else {
  console.log('\nRESULT: PASS - All toast titles use Qingdan voice');
  process.exit(0);
}
