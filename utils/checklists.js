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

const byId = rows => new Map(rows.map(r => [r.id, r]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const visible = rows => rows.map(r => r.data).filter(Boolean);
const draft = data => ({ id: data.id, version: 0, data, dirty: true });

// One storage write commits both contents and the exact versions they edit.
// Old arrays and a restored account have no trusted base. Never replay old deletes.
function state(epoch) {
  let value = wx.getStorageSync('checklists');
  if ((value === '' || value === undefined) && !wx.getStorageInfoSync().keys.includes('checklists')) value = [];
  if (Array.isArray(value)) {
    validate(value);
    return { epoch, rows: value.map(draft) };
  }
  validate(value && value.rows);
  for (const r of value.rows) {
    if (!Number.isSafeInteger(r.version) || r.version < 0 || (r.data !== null && (!r.data || r.data.id !== r.id))) throw Error();
  }
  const lists = visible(value.rows);
  validate(lists);
  return epoch && epoch !== value.epoch ? { epoch, rows: lists.map(draft) } : value;
}
function readChecklists() { return visible(state().rows); }

// Editors name the exact objects they touched. Omitted lists are not deletions.
function writeChecklists(lists, edited = lists, deletedId) {
  validate(lists);
  const { epoch, rows } = state();
  const active = epoch || wx.getStorageSync('cloudEnabled');
  const prior = byId(rows), dirty = new Set(edited);
  const next = lists.map(data => {
    const old = prior.get(data.id);
    prior.delete(data.id);
    if (!old) return draft(data);
    return dirty.has(data) ? { ...old, data, dirty: true } : old;
  });
  for (const r of prior.values()) {
    next.push(r.id === deletedId ? { ...r, data: null, dirty: true } : r);
  }
  wx.setStorageSync('checklists', active ? { epoch: active, rows: next } : visible(next));
  if (module.exports.onWrite) module.exports.onWrite();
}

function showError(error, fallback = '存储失败，请稍后再试') {
  wx.showToast({ title: error instanceof ChecklistError ? error.message : fallback, icon: 'none' });
}

module.exports = { byId, same, visible, draft, state, validate, ChecklistError, readChecklists, writeChecklists, showError };
