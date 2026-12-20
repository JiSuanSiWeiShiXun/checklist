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
  if (key !== 'checklists' || !Array.isArray(value)) return value;
  return value.map(list => ({ ...list, type: 'general' }));
}

function get(key) {
  return normalize(key, raw(key));
}

function set(key, value) {
  return access(() => wx.setStorageSync(key, normalize(key, value)), '未保存，请检查本机空间');
}

function remove(key) {
  return access(() => wx.removeStorageSync(key), '本机数据清除失败');
}

function backupLegacy() {
  const original = raw('legacy_backup_v1');
  if (original) return original;
  const backup = { categories: raw('categories') || [], checklists: raw('checklists') || [] };
  if (!backup.checklists.length) throw new Error('没有可迁移的清单');
  set('legacy_backup_v1', backup);
  return backup;
}

module.exports = { get, set, remove, backupLegacy };
