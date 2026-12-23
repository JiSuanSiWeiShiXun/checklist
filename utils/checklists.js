// Missing item arrays are valid on older checklists. A damaged tree is not an empty one.
class ChecklistError extends Error {}

function validate(lists) {
  const invalid = '清单数据不完整，暂时不能修改';
  function check(nodes, ids, kind) {
    if (!Array.isArray(nodes)) throw new ChecklistError(invalid);
    for (const node of nodes) {
      if (!node || typeof node.id !== 'string' || !node.id) throw new ChecklistError(invalid);
      if (ids.has(node.id)) throw new ChecklistError(`${kind}编号重复了，暂时不能修改`);
      ids.add(node.id);
    }
  }
  function checkItems(items, ids) {
    check(items, ids, '物品');
    for (const item of items) {
      if (item.children !== undefined || item.isGroup) checkItems(item.children, ids);
    }
  }
  check(lists, new Set(), '清单');
  for (const list of lists) {
    if (list.items !== undefined) checkItems(list.items, new Set());
  }
}

function readChecklists() {
  const lists = wx.getStorageSync('checklists');
  if ((lists === '' || lists === undefined) && !wx.getStorageInfoSync().keys.includes('checklists')) return [];
  validate(lists);
  return lists;
}

function writeChecklists(lists, fromCloud = false) {
  validate(lists);
  wx.setStorageSync('checklists', lists);
  if (!fromCloud && module.exports.onWrite) module.exports.onWrite();
}

function showError(error, fallback = '存储失败，请稍后再试') {
  wx.showToast({ title: error instanceof ChecklistError ? error.message : fallback, icon: 'none' });
}

module.exports = { validate, ChecklistError, readChecklists, writeChecklists, showError };
