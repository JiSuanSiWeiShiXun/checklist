/**
 * CSV export utility for checklist data.
 *
 * exportChecklistToCSV(checklist) — produces valid CSV with indent-based hierarchy
 *
 * CSV columns: type, indent, title, checked, createdAt, updatedAt, categoryId, pinned, collapsed, indeterminate
 * Uses pure UTF-8 (no BOM). CSV escaping handles commas, quotes, and newlines.
 */

function escapeCSV(value) {
  var str = String(value);
  if (str.indexOf(',') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function traverseItems(items, depth, rows) {
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    rows.push([
      'item',
      String(depth),
      escapeCSV(item.title),
      String(item.checked),
      item.createdAt ? String(item.createdAt) : '',
      item.updatedAt ? String(item.updatedAt) : '',
      '',
      '',
      item.collapsed ? String(item.collapsed) : '',
      item.indeterminate ? String(item.indeterminate) : ''
    ].join(','));
    if (item.children && item.children.length > 0) {
      traverseItems(item.children, depth + 1, rows);
    }
  }
}

function exportChecklistToCSV(checklist) {
  var header = 'type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate';
  var rows = [header];

  // checklist title row
  rows.push('checklist_title,0,' + escapeCSV(checklist.title) + ',,,,,,,,');

  // checklist description row
  rows.push('checklist_desc,0,' + escapeCSV(checklist.description || '') + ',,,,,,,,');

  // item rows — depth-first traversal
  if (checklist.items && checklist.items.length > 0) {
    traverseItems(checklist.items, 0, rows);
  }

  return rows.join('\n');
}

module.exports = { exportChecklistToCSV: exportChecklistToCSV };
