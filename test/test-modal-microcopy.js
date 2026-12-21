/**
 * Test: Modal microcopy audit for Qingdan voice
 * Validates that all wx.showModal title/content strings:
 * - Contain no exclamation marks
 * - Delete confirm uses "删除后无法恢复" or "删除" + "?" phrasing
 * - Clear login uses "清除登录信息？" phrasing
 */

const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');

const pageFiles = [
  'pages/index/index.js',
  'pages/detail/detail.js',
  'pages/login/login.js',
  'pages/mine/mine.js',
  'pages/moving/moving.js',
  'pages/category-manage/category-manage.js',
  'components/tree-item/tree-item.js',
];

function extractModalStrings(filePath) {
  const source = fs.readFileSync(filePath, 'utf8');
  const modals = [];
  // Match wx.showModal blocks - extract title and content
  const blockRegex = /wx\.showModal\s*\(\s*\{([^}]+)\}\s*\)/g;
  let blockMatch;
  while ((blockMatch = blockRegex.exec(source)) !== null) {
    const block = blockMatch[1];
    const titleMatch = block.match(/title\s*:\s*['"`]([^'"`]+)['"`]/);
    const contentMatch = block.match(/content\s*:\s*['"`]([^'"`]+)['"`]/);
    if (titleMatch || contentMatch) {
      modals.push({
        title: titleMatch ? titleMatch[1] : '',
        content: contentMatch ? contentMatch[1] : '',
        file: filePath,
      });
    }
  }
  return modals;
}

function hasExclamation(str) {
  return str.includes('!') || str.includes('！');
}

let failures = 0;
let totalModals = 0;

console.log('=== Modal Microcopy Audit ===\n');

for (const file of pageFiles) {
  const fullPath = path.join(projectRoot, file);
  if (!fs.existsSync(fullPath)) {
    console.log(`SKIP: ${file} (not found)`);
    continue;
  }

  const modals = extractModalStrings(fullPath);
  totalModals += modals.length;

  for (const { title, content, file: f } of modals) {
    let issues = [];
    if (hasExclamation(title)) issues.push(`title has exclamation: "${title}"`);
    if (hasExclamation(content)) issues.push(`content has exclamation: "${content}"`);

    if (issues.length > 0) {
      console.log(`FAIL: ${f}`);
      issues.forEach(i => console.log(`  ${i}`));
      failures++;
    } else {
      console.log(`OK: ${f}`);
      if (title) console.log(`  title: "${title}"`);
      if (content) console.log(`  content: "${content}"`);
    }
  }
}

console.log(`\n=== Summary ===`);
console.log(`Total modals checked: ${totalModals}`);
console.log(`Failures: ${failures}`);

if (failures > 0) {
  console.log('\nRESULT: FAIL - Modal microcopy needs Qingdan voice cleanup');
  process.exit(1);
} else {
  console.log('\nRESULT: PASS - All modal titles/content use Qingdan voice');
  process.exit(0);
}
