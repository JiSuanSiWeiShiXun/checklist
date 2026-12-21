const assert = require('node:assert/strict');
const store = require('../utils/store');
const tree = [{ id: 'a', items: [{ id: 'b', children: [{ id: 'c', checked: true }] }] }];
const data = { checklists: tree, categories: [{ id: 'default', name: '默认分类' }] };
global.wx = {
  getStorageSync: k => structuredClone(data[k]),
  setStorageSync: (k, v) => { data[k] = structuredClone(v); },
  removeStorageSync: k => { delete data[k]; }, showToast() {},
};
const lists = store.get('checklists');
assert.equal(lists[0].type, 'general');
assert.deepEqual(lists[0].items, tree[0].items);
assert.equal(tree[0].type, undefined);
const backup = store.backupLegacy('A', 'batch1', store.legacySnapshot());
assert.deepEqual(backup.checklists, tree);
store.set('checklists', []);
assert.deepEqual(store.backupLegacy('A', 'batch1', backup), backup);
store.remove('legacy_backup_v1');
store.set('checklists', tree);
wx.setStorageSync = () => { throw new Error('quota'); };
assert.throws(() => store.backupLegacy('B', 'batch2', store.legacySnapshot()), /quota/);
assert.deepEqual(store.get('checklists'), lists);
wx.getStorageSync = () => { throw new Error('read'); };
assert.throws(() => store.get('checklists'), /read/);
console.log('general 兼容、备份与存储故障通过');
