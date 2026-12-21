// Only this module touches wx storage. Never turn a failed read into an empty
// collection: the next write would destroy the user's saved checklists.
function access(operation, message) {
  try {
    return operation();
  } catch (error) {
    wx.showToast({ title: message, icon: 'none' });
    throw error;
  }
}

function raw(key) {
  return access(() => wx.getStorageSync(key), '本机数据读取失败');
}

// Keep legacy keys and IDs usable by older clients. General scenes need no
// destructive migration: normalize on read and persist on the next edit.
function normalize(key, value) {
  if (key !== 'checklists' || value === '' || value == null) return value;
  if (!Array.isArray(value)) throw new Error('清单格式异常，请保留本机数据');
  return value.map(list => ({ ...list, type: 'general' }));
}

function get(key) {
  return normalize(key, raw(key));
}

function set(key, value) {
  if (key === 'checklists') {
    value = normalize(key, value).map(c => {
      const copy = { ...c };
      for (const field of ['type', '_percent', '_checked', '_total', '_formattedTime', '_categoryName']) delete copy[field];
      return copy;
    });
  }
  return access(() => wx.setStorageSync(key, value), '未保存，请检查本机空间');
}

function remove(key) {
  return access(() => wx.removeStorageSync(key), '本机数据清除失败');
}

// A page may have been open while a different view saved another list.
// Apply only explicit edits to the current table, never persist a page projection.
function mergeChecklists(base, before, after, removeID) {
  const latest = get('checklists') || [];
  const byID = rows => {
    const index = new Map(rows.map(row => [row.id, row]));
    if (index.size !== rows.length || rows.some(row => !row.id)) throw new Error('清单标识异常');
    return index;
  };
  const old = byID(base), shown = byID(before), current = byID(latest);
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const conflict = () => { throw new Error('清单已变化，请重新加载'); };
  const result = [];
  byID(after);
  for (const row of after) {
    const original = old.get(row.id), saved = current.get(row.id);
    if (!original) {
      if (saved) conflict();
      result.push(row);
    } else if (!same(shown.get(row.id), row)) {
      if (!same(original, saved)) conflict();
      result.push(row);
    } else if (saved) result.push(saved);
    current.delete(row.id);
  }
  if (removeID) {
    if (!old.has(removeID) || !same(old.get(removeID), current.get(removeID))) conflict();
    current.delete(removeID);
  }
  set('checklists', result.concat(Array.from(current.values())));
}

function legacySnapshot() {
  const checklists = raw('checklists');
  if (!Array.isArray(checklists) || !checklists.length) throw new Error('没有可迁移的清单');
  const ids = new Set(checklists.map(c => c.categoryId || 'default'));
  const categories = (raw('categories') || []).filter(c => ids.has(c.id));
  return { categories, checklists };
}

// The immutable backup is also the durable retry record. Only exact matches
// from this account can supply a batch ID. Never replace an unfinished copy.
function findLegacyBatch(account, snapshot) {
  const prefix = 'legacy_backup_v2:' + account + ':';
  const keys = access(() => wx.getStorageInfoSync().keys, '无法核对本机备份');
  const content = JSON.stringify(snapshot);
  for (const key of keys) {
    if (key.startsWith(prefix) && JSON.stringify(raw(key)) === content) return key.slice(prefix.length);
  }
  return null;
}

function backupLegacy(account, batch, snapshot) {
  if (!account || !batch || !snapshot) throw new Error('请重新预览');
  const key = 'legacy_backup_v2:' + account + ':' + batch;
  const previous = raw(key);
  if (previous && JSON.stringify(previous) !== JSON.stringify(snapshot)) throw new Error('备份批次不匹配');
  if (!previous) set(key, snapshot);
  return previous || snapshot;
}

module.exports = { get, set, remove, mergeChecklists, legacySnapshot, findLegacyBatch, backupLegacy };
