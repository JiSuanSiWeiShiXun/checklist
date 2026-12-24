const { generateUUID } = require('./uuid');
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

function fork(data) {
  return { ...data, id: generateUUID(), title: data.title + '（另一台手机改的）' };
}

// A small change detector for 1.1.2 edits, not an authentication check.
function fingerprint(data) {
  const text = JSON.stringify(data);
  let a = 0, b = 0;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b, 65599) + text.charCodeAt(i) | 0;
  }
  return `${text.length}:${a}:${b}`;
}

// Local revisions belong to one account and never travel with the data.
const revisions = new Map();
let revisionEpoch;
function state(epoch = wx.getStorageSync('cloudEnabled')) {
  let lists = wx.getStorageSync('checklists');
  if ((lists === '' || lists === undefined) && !wx.getStorageInfoSync().keys.includes('checklists')) lists = [];
  validate(lists);
  const pending = wx.getStorageSync('cloudDeletes') || {};
  const tagged = lists.find(c => c._sync);
  epoch = epoch || (tagged && tagged._sync.epoch) || pending.epoch;
  if (revisionEpoch !== epoch) {
    revisions.clear();
    revisionEpoch = epoch;
  }
  const rows = lists.map(({ _sync: m, ...data }) => {
    if (!epoch || !m || m.epoch !== epoch || m.id !== data.id || !Number.isSafeInteger(m.version) || m.version < 0) return draft(data);
    return { id: data.id, version: m.version, data, dirty: !m.stamp || m.stamp !== fingerprint(data) };
  });
  const ids = byId(rows);
  if (epoch && pending.epoch === epoch) {
    for (const r of pending.rows) if (!ids.has(r.id)) rows.push(r);
  }
  return { epoch, rows };
}
// Always commit the readable array first. A lost delete journal can restore a
// list, never erase one. A visible body wins over a leftover journal entry.
function commit(epoch, rows, previous) {
  const lists = visible(rows);
  validate(lists);
  if (lists.some(c => '_sync' in c)) throw Error();
  wx.setStorageSync('checklists', !epoch ? lists : rows.filter(r => r.data).map(({id,version,data,dirty}) => ({
    ...data, _sync: { epoch, id, version, stamp: dirty ? '' : fingerprint(data) },
  })));
  // Retire the old page's proof only when the body changes, not when a
  // successful upload advances the server version of the current draft.
  const before = byId(previous);
  for (const { id, data } of rows) {
    const old = before.get(id);
    if (!old || !data || (old.data !== data && !same(old.data, data))) revisions.delete(id);
  }
  if (epoch) {
    const deletes = rows.filter(r => !r.data && r.dirty);
    const journal = deletes.length ? { epoch, rows: deletes } : '';
    // The readable array is already committed. A failed journal write can
    // restore a deleted checklist on sync, but cannot undo this local save.
    try {
      if (!same(wx.getStorageSync('cloudDeletes') || '', journal)) wx.setStorageSync('cloudDeletes', journal);
    } catch (_) { return false; }
  }
  return true;
}

// Only objects handed to an editor by this store carry proof of what it saw.
// Keep exact originals off the objects sent to views, CSV and sharing.
const originals = new WeakMap();
function expose(epoch, row) {
  if (!revisions.has(row.id)) revisions.set(row.id, {});
  originals.set(row.data, { id: row.id, epoch, body: JSON.stringify(row.data), revision: revisions.get(row.id) });
  return row.data;
}
function readChecklists() {
  const { epoch, rows } = state();
  return rows.filter(r => r.data).map(r => expose(epoch, r));
}
function writeChecklists({ seen, edit, create, remove, deleting, reorder }) {
  const { epoch, rows } = state(), current = byId(rows);
  const stale = new ChecklistError('清单有变化，请重新选择');
  const saved = [], used = new Set();
  let rank;
  if (create) {
    if (current.has(create.id)) throw stale;
    current.set(create.id, draft(create));
  } else {
    if (!Array.isArray(seen) || (!edit && !remove)) throw stale;
    const base = new Map();
    const copies = seen.map(list => {
      const original = originals.get(list);
      if (!original) throw stale;
      const copy = JSON.parse(original.body);
      base.set(copy, original);
      return copy;
    });
    const changed = remove ? copies : edit(copies);
    if (changed === false) return false;
    if (remove && copies.length !== 1) throw stale;
    for (const data of changed) {
      const original = base.get(data), live = current.get(data.id);
      if (!original || original.id !== data.id || used.has(original)) throw stale;
      used.add(original);
      const matches = live && original.epoch === epoch && original.revision === revisions.get(data.id)
        && original.body === JSON.stringify(live.data);
      if (!matches && (remove || deleting)) throw stale;
      const row = matches ? { ...live, data: remove ? null : data, dirty: true } : draft(fork(data));
      if (!matches && current.has(row.id)) throw stale;
      current.set(row.id, row);
      if (!remove) saved.push(row);
    }
    if (reorder) rank = new Map(copies.map((c, i) => [c.id, i]));
  }
  const next = [...current.values()];
  if (rank) next.sort((a, b) => rank.get(a.id) - rank.get(b.id));
  const journalSaved = commit(epoch, next, rows);
  // A committed editor cannot submit its old form twice.
  if (seen) for (const list of seen) if (used.has(originals.get(list))) originals.delete(list);
  if (module.exports.onWrite) module.exports.onWrite();
  if (remove && !journalSaved) wx.showToast({ title: '云端没删掉，清单可能会回来，请再删一次', icon: 'none', duration: 3000 });
  return saved.map(r => expose(epoch, r));
}

function showError(error, fallback = '存储失败，请稍后再试') {
  wx.showToast({ title: error instanceof ChecklistError ? error.message : fallback, icon: 'none' });
}

module.exports = { byId, same, visible, draft, state, commit, fork, validate, ChecklistError, readChecklists, writeChecklists, showError };
