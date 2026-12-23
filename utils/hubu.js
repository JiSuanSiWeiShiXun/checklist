const root = 'https://youling.org.cn/v1/';
const publicChannels = ['poster_1']; // Public campaign registry, never accept arbitrary query values.
let ticket, exchanging, session = 0;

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
  try { return await request('qingdan/' + path, method, data, token); }
  catch (e) {
    if (id !== session || !retry || e.statusCode !== 401) throw e;
    if (ticket && ticket.value === token) ticket = null;
    return api(path, data, method, false);
  }
}
function forget() { session++; ticket = exchanging = null; }
module.exports = { api, authorize, forget, code, open: id => request('qingdan/share/' + id, 'GET') };
