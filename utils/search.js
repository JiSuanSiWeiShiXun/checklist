/**
 * Recursive search utility for checklist titles and nested item content.
 *
 * searchChecklists(checklists, keyword) — Entry point
 * matchItems(items, keyword) — Recursive helper for nested item traversal
 *
 * Threat mitigation (T-03-05): keyword is trimmed and guarded against null/undefined.
 * Returns EMPTY array if keyword is falsy (user cleared search input).
 */

function searchChecklists(checklists, keyword) {
  if (!keyword || !keyword.trim()) {
    return [];  // Return empty array when keyword is cleared
  }
  var lower = keyword.toLowerCase().trim();
  return checklists.filter(function (checklist) {
    if (checklist.title && checklist.title.toLowerCase().indexOf(lower) !== -1) {
      return true;
    }
    return matchItems(checklist.items, lower);
  });
}

function matchItems(items, keyword) {
  if (!items || items.length === 0) {
    return false;
  }
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    if (item.title && item.title.toLowerCase().indexOf(keyword) !== -1) {
      return true;
    }
    if (item.children && item.children.length > 0 && matchItems(item.children, keyword)) {
      return true;
    }
  }
  return false;
}

module.exports = { searchChecklists: searchChecklists, matchItems: matchItems };
