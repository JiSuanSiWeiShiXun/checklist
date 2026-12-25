const root = 'https://youling.org.cn/v1/';
const publicChannels = ['poster_1']; // Public campaign registry, never accept arbitrary query values.
let ticket, exchanging, knownUser, session = 0;
const userKey = 'cloudUser';

function subject(token) {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = new Uint8Array(wx.base64ToArrayBuffer(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
    const json = decodeURIComponent(Array.from(bytes, byte => '%' + byte.toString(16).padStart(2, '0')).join(''));
    const { sub } = JSON.parse(json);
    return typeof sub === 'string' ? sub : '';
  } catch (_) { return ''; }
}

// The service has accepted this exact bearer and returned its account epoch.
function rememberUser(token, result) {
  if (!result || typeof result.epoch !== 'string' || !result.epoch) return;
  const id = subject(token);
  if (!id) return;
  if (knownUser && knownUser.epoch === result.epoch && knownUser.id === id) return;
  knownUser = { epoch: result.epoch, id };
  try { wx.setStorageSync(userKey, knownUser); } catch (_) {}
}
function userId(epoch) {
  if (!epoch) return '';
  try {
    const user = knownUser && knownUser.epoch === epoch ? knownUser : wx.getStorageSync(userKey);
    return user && user.epoch === epoch && typeof user.id === 'string' ? user.id : '';
  } catch (_) { return ''; }
}
function clearUser() {
  knownUser = null;
  try { wx.removeStorageSync(userKey); } catch (_) {}
}

function client() {
  const { scene, query = {} } = wx.getLaunchOptionsSync();
  const { platform, system, version } = wx.getSystemInfoSync();
  const info = {};
  if (Number.isInteger(scene) && scene > 0 && scene < 10000) info.scene = scene;
  if (publicChannels.includes(query.channel)) info.channel = query.channel;
  if (/^[a-z][a-z0-9_-]{0,31}$/i.test(platform || '')) info.platform = platform;
  const versions = { os_version: (system || '').split(' ').pop(), wechat_version: version,
    app_version: wx.getAccountInfoSync().miniProgram.version };
  for (const k of Object.keys(versions)) {
    if (/^\d{1,4}(\.\d{1,4}){0,3}$/.test(versions[k])) info[k] = versions[k];
  }
  return info;
}

function code() {
  return new Promise((resolve, reject) => wx.login({ timeout: 8000, fail: reject,
    success: res => res.code ? resolve(res.code) : reject(new Error('登录失败')) }));
}
function request(path, method, data, token) {
  const header = token ? { Authorization: 'Bearer ' + token } : {};
  if (method === 'DELETE') { header['X-Qingdan-Epoch'] = data.epoch; data = undefined; }
  return new Promise((resolve, reject) => wx.request({
    url: root + path, method, data, timeout: 15000, fail: reject,
    header,
    success: ({ statusCode, data }) => statusCode >= 200 && statusCode < 300 ? resolve(data) : reject({ statusCode }),
  }));
}
async function exchange(id) {
  const path = 'auth/wechat/mini/exchange';
  const body = { app_id: 'qingdan', code: await code() };
  try { body.client = client(); } catch (_) { /* Optional on older clients. */ }
  let res;
  try { res = await request(path, 'POST', body); }
  catch (e) {
    if (e.statusCode !== 400 || !body.client) throw e;
    res = await request(path, 'POST', { app_id: 'qingdan', code: await code() });
  }
  if (id !== session || !res.access_token || !(res.expires_in > 0)) throw new Error('登录失败');
  ticket = { value: res.access_token, until: Date.now() + (Math.min(res.expires_in, 900) - 30) * 1000 };
  return ticket.value;
}
async function authorize() {
  if (ticket && ticket.until > Date.now()) return ticket.value;
  if (exchanging) return exchanging;
  const id = session;
  exchanging = exchange(id);
  try { return await exchanging; } finally { if (id === session) exchanging = null; }
}
async function api(path, data, method = 'POST', retry = true) {
  const id = session;
  const token = await authorize().catch(() => { throw { login: true }; });
  if (id !== session) throw new Error('已退出');
  try {
    const result = await request('qingdan/' + path, method, data, token);
    if (id === session && method === 'POST' && (path === 'account' || path === 'sync')) rememberUser(token, result);
    return result;
  }
  catch (e) {
    if (id !== session || !retry || e.statusCode !== 401) throw e;
    if (ticket && ticket.value === token) ticket = null;
    return api(path, data, method, false);
  }
}
function forget() { session++; ticket = exchanging = knownUser = null; }
module.exports = { api, authorize, forget, code, userId, clearUser, open: id => request('qingdan/share/' + id, 'GET') };
