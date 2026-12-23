const auth = require('./hubu');
const { readChecklists, writeChecklists, validate } = require('./checklists');
const { generateUUID } = require('./uuid');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = rows => new Map(rows.map(r => [r.id, r]));
const enabled = () => wx.getStorageSync('cloudEnabled') === true;
let flight, timer, generation = 0, status = '等待同步', deleting = false;

function changes(base, lists) {
  const before = byId(base), now = byId(lists), delta = [];
  for (const id of new Set([...before.keys(), ...now.keys()])) {
    const old = before.get(id), data = now.get(id) || null;
    if (!old || !same(old.data, data)) delta.push({ id, data, base: old ? old.version : '', version: generateUUID() });
  }
  return delta;
}

// A missing row isn't a deletion. Accept only explicit tombstones and complete snapshots.
function reconcile(before, sent, reply, current) {
  const expected = byId([...before.records, ...sent]);
  const received = byId(reply.records), live = byId(current);
  if (!reply.epoch || (before.epoch && before.epoch !== reply.epoch) || received.size !== reply.records.length) throw Error();
  for (const id of expected.keys()) if (!received.has(id)) throw Error();
  for (const row of reply.records) {
    if (!row.version || (row.data !== null && row.data.id !== row.id)) throw Error();
  }
  const superseded = new Set(reply.superseded || []);
  for (const change of sent) {
    if (!change.data || superseded.has(change.version)) continue;
    const row = received.get(change.version) || received.get(change.id);
    if (!row.data || row.version !== change.version) throw Error();
  }
  validate(reply.records.filter(r => r.data).map(r => r.data));
  const next = [], baseline = [];
  // Preserve edits made while a request was in flight, including edits made before a restart.
  for (const id of new Set([...live.keys(), ...received.keys()])) {
    const old = expected.get(id), local = live.get(id), remote = received.get(id);
    const dirty = !same(local || null, old ? old.data : null);
    if (dirty && (!remote || !old || remote.version !== old.version)) {
      if (old) baseline.push(old);
    } else if (remote) baseline.push(remote);
    const data = dirty ? local : remote.data;
    if (data) next.push(data);
  }
  return { next, baseline };
}

function refresh(changed) {
  const pages = getCurrentPages();
  const page = pages[pages.length - 1];
  if (page && page.onCloud) page.onCloud(changed);
}
async function round(id) {
  const before = wx.getStorageSync('cloudBase') || { records: [] };
  const lists = readChecklists();
  const pending = wx.getStorageSync('cloudPending');
  // Only an explicit local [] represents deleting the last list. Missing cache
  // (e.g. a partial restore) must pull, not send a blanket deletion.
  const missing = !lists.length && !wx.getStorageInfoSync().keys.includes('checklists');
  const sent = pending || (missing ? [] : changes(before.records, lists));
  // Persist operation IDs before sending; a lost response can be retried verbatim.
  if (!pending && sent.length) wx.setStorageSync('cloudPending', sent);
  const reply = await auth.api('sync', { epoch: before.epoch, changes: sent });
  if (id !== generation || deleting) return;
  const current = readChecklists();
  const restoring = missing && !current.length && !wx.getStorageInfoSync().keys.includes('checklists');
  const expected = restoring ? { epoch: before.epoch, records: [] } : before;
  const { next, baseline } = reconcile(expected, restoring ? [] : sent, reply, current);
  const changed = !same(current, next);
  if (changed) writeChecklists(next, true);
  wx.setStorageSync('cloudBase', { epoch: reply.epoch, records: baseline });
  if (sent.length) wx.removeStorageSync('cloudPending');
  const again = changes(baseline, next).length > 0;
  status = again ? '正在同步' : next.length ? '清单已同步，刚刚' : '还没有清单可同步';
  refresh(changed);
  if (again) schedule();
  return { count: next.length, added: next.length - current.length, again };
}
function schedule(ms = 500) {
  clearTimeout(timer);
  timer = setTimeout(sync, ms);
}
function sync() {
  if (flight || deleting) return flight;
  try { if (!enabled()) return; } catch (_) { return; }
  const id = generation;
  status = '正在同步';
  flight = round(id).catch(e => {
    if (id !== generation || deleting) return;
    status = '已存手机，等待同步';
    if (e.statusCode === 410) return logout(true);
    if (e.statusCode === 413 || e.statusCode === 400) {
      wx.removeStorageSync('cloudPending');
      status = '清单过大或格式不对，暂未同步';
    } else schedule(30000);
    refresh(false);
  }).finally(() => { if (id === generation) flight = null; });
  return flight;
}
async function login() {
  await auth.authorize();
  wx.setStorageSync('cloudEnabled', true);
  return sync();
}
function logout(erase = false) {
  wx.setStorageSync('cloudEnabled', false);
  generation++;
  clearTimeout(timer);
  flight = null;
  auth.forget();
  if (erase) {
    wx.removeStorageSync('cloudPending');
    wx.removeStorageSync('cloudBase');
  }
  refresh(false);
}
async function erase() {
  deleting = true;
  try {
    await flight;
    if (enabled()) await auth.api('account', undefined, 'DELETE');
    logout(true);
  } finally { deleting = false; }
}
module.exports = { enabled, login, logout, erase, sync, schedule, status: () => status };
