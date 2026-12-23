const auth = require('./hubu');
const { generateUUID } = require('./uuid');
const { byId, same, visible, draft, state, validate } = require('./checklists');
function epoch() {
  const key = wx.getStorageSync('cloudEnabled');
  return typeof key === 'string' ? key : '';
}
const enabled = () => !!epoch();
let flight, timer, generation = 0, status = '等待同步', deleting = false;

function fork(data) {
  return { ...data, id: generateUUID(), title: data.title + '（另一台手机改的）' };
}
function refresh(changed, forks = new Map()) {
  const pages = getCurrentPages();
  const page = pages[pages.length - 1];
  if (page && page.onCloud) page.onCloud(changed, forks);
}
async function round(id) {
  const key = epoch(), before = byId(state(key).rows);
  const changes = [...before.values()].filter(r => r.dirty);
  const reply = await auth.api('sync', { epoch: key, changes });
  if (id !== generation || deleting) return;
  if (reply.epoch !== key || !Array.isArray(reply.conflicts)) throw Error();
  validate(reply.records);
  const remote = byId(reply.records), conflicts = new Set(reply.conflicts);
  const current = state(key).rows, local = byId(current), forks = new Map();
  for (const r of before.values()) {
    const ack = remote.get(r.id);
    if (!local.has(r.id) || !ack || ack.version < r.version) throw Error();
    if (conflicts.has(r.id)) {
      if (!r.dirty || ack.version <= r.version) throw Error();
    } else if ((r.dirty || ack.version === r.version) && !same(ack.data, r.data)) throw Error();
  }
  for (const { id, version, data } of reply.records) {
    if (!Number.isSafeInteger(version) || version < 1 ||
        (data !== null && (!data || data.id !== id || typeof data.title !== 'string'))) throw Error();
    const live = local.get(id), sent = before.get(id);
    if (live && live.dirty && !same(live.data, data)) {
      // A newer draft inherits the acknowledgement only if our write won or the base stayed put.
      if (sent && !conflicts.has(id) && (sent.dirty || sent.version === version)) {
        live.version = version;
        continue;
      }
      if (live.data) {
        const copy = draft(fork(live.data));
        forks.set(id, copy.data);
        local.set(copy.id, copy);
      }
    }
    local.set(id, { id, version, data });
  }
  const rows = [...local.values()], lists = visible(rows), previous = visible(current);
  validate(lists);
  wx.setStorageSync('checklists', { epoch: key, rows });
  const again = rows.some(r => r.dirty);
  status = again ? '正在同步' : lists.length ? '清单已同步，刚刚' : '还没有清单可同步';
  refresh(!same(previous, lists), forks);
  if (again) schedule();
  return { count: lists.length, added: lists.length - previous.length, again };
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
    if (e.login || e.statusCode === 401) { status = '登录失败，已存手机'; schedule(30000); }
    else if (e.statusCode === 410) return logout();
    else if (e.statusCode === 413 || e.statusCode === 400) {
      status = '清单过大或格式不对，暂未同步';
    } else schedule(30000);
    refresh(false);
  }).finally(() => { if (id === generation) flight = null; });
  return flight;
}
async function login() {
  const { epoch } = await auth.api('account', {});
  if (typeof epoch !== 'string' || !epoch) throw Error();
  wx.setStorageSync('cloudEnabled', epoch);
  return sync();
}
function logout() {
  wx.setStorageSync('cloudEnabled', false);
  generation++;
  clearTimeout(timer);
  flight = null;
  auth.forget();
  refresh(false);
}
async function erase() {
  deleting = true;
  try {
    await flight;
    if (enabled()) await auth.api('account', undefined, 'DELETE');
    logout();
  } finally { deleting = false; }
}
module.exports = { epoch, fork, enabled, login, logout, erase, sync, schedule, status: () => status };
