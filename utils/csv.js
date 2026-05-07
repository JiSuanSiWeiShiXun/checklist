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

/**
 * Parse a CSV field respecting quoted fields (CSV escaping reversal).
 */
function parseCSVField(raw) {
  var str = raw.trim();
  if (str.length >= 2 && str[0] === '"' && str[str.length - 1] === '"') {
    str = str.slice(1, -1).replace(/""/g, '"');
  }
  return str;
}

/**
 * Parse a single CSV line into fields, respecting quoted fields.
 */
function parseCSVLine(line) {
  var fields = [];
  var current = '';
  var inQuotes = false;
  for (var i = 0; i < line.length; i++) {
    var ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        fields.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
  }
  fields.push(current);
  return fields;
}

/**
 * Get a unique title by appending " (N)" suffix if duplicates exist.
 */
function getUniqueTitle(title, existingNames) {
  var candidate = title;
  var n = 1;
  while (existingNames.indexOf(candidate) !== -1) {
    candidate = title + ' (' + n + ')';
    n++;
  }
  return candidate;
}

/**
 * Generate UUID (imported from utils/uuid.js).
 * We inline the same algorithm to keep the CSV utility self-contained
 * but use generateUUID from utils/uuid.js in mine page.
 */
function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/**
 * Import CSV string back into a checklist structure.
 * Returns null on empty or malformed CSV.
 */
function importCSVToChecklist(csvString, existingNames) {
  // Guard: empty input
  if (!csvString || typeof csvString !== 'string') {
    return null;
  }

  var trimmed = csvString.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // File size guard (threat model T-04-04) — 1MB limit
  if (csvString.length > 1048576) {
    return null;
  }

  // Split into lines
  var lines = trimmed.split(/\r?\n/);
  if (lines.length < 2) {
    return null; // need at least header + 1 data row
  }

  // Parse header row
  var headers = parseCSVLine(lines[0]);

  // Build column index map
  var colIndex = {};
  for (var h = 0; h < headers.length; h++) {
    colIndex[headers[h]] = h;
  }

  // Validate required columns
  if (colIndex.type === undefined || colIndex.indent === undefined || colIndex.title === undefined) {
    return null;
  }

  var titleCol = colIndex.title;
  var indentCol = colIndex.indent;
  var checkedCol = colIndex.checked;
  var typeCol = colIndex.type;

  var checklistTitle = null;
  var checklistDesc = '';
  var itemRows = [];

  // Parse data rows
  for (var l = 1; l < lines.length; l++) {
    var line = lines[l].trim();
    if (line === '') {
      continue;
    }

    var fields = parseCSVLine(line);
    var rowType = fields[typeCol] || '';

    if (rowType === 'checklist_title') {
      checklistTitle = parseCSVField(fields[titleCol] || '');
    } else if (rowType === 'checklist_desc') {
      checklistDesc = parseCSVField(fields[titleCol] || '');
    } else if (rowType === 'item') {
      var indent = parseInt(fields[indentCol], 10);
      if (isNaN(indent)) {
        return null; // malformed item row
      }
      itemRows.push({
        indent: indent,
        title: parseCSVField(fields[titleCol] || ''),
        checked: fields[checkedCol] === 'true'
      });
    }
  }

  // Must have a title
  if (!checklistTitle) {
    return null;
  }

  // Handle duplicate names
  var existing = existingNames || [];
  var uniqueTitle = getUniqueTitle(checklistTitle, existing);

  // Rebuild tree from indent values using stack-based parent tracking
  var rootItems = [];
  var parentStack = []; // [{ indent, item }]

  for (var i = 0; i < itemRows.length; i++) {
    var row = itemRows[i];
    var item = {
      id: generateUUID(),
      title: row.title,
      checked: row.checked,
      children: [],
      collapsed: false,
      indeterminate: false
    };

    // Pop stack until we find the right parent level
    while (parentStack.length > 0 && parentStack[parentStack.length - 1].indent >= row.indent) {
      parentStack.pop();
    }

    if (parentStack.length === 0) {
      rootItems.push(item);
    } else {
      parentStack[parentStack.length - 1].item.children.push(item);
    }

    parentStack.push({ indent: row.indent, item: item });
  }

  return {
    id: generateUUID(),
    title: uniqueTitle,
    description: checklistDesc,
    items: rootItems,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    categoryId: 'default',
    pinned: false
  };
}

module.exports = { exportChecklistToCSV: exportChecklistToCSV, importCSVToChecklist: importCSVToChecklist };
