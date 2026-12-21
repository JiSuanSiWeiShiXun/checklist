// Opt in with a fresh, disposable account on the local Compose stack (Node >=18).
const assert = require('node:assert/strict');
const { createMoving } = require('../utils/moving');
const pat = process.env.QINGDAN_TEST_PAT;
const root = 'http://127.0.0.1:18771/qingdan/api/v1';
const local = process.env.QINGDAN_TEST_PORT || '18771';
assert(/^\d{1,5}$/.test(local));
const endpoint = url => url.replace('127.0.0.1:18771', '127.0.0.1:' + local);
const storage = new Map();
let online = true;

global.wx = {
  getStorageSync: key => structuredClone(storage.get(key)),
  setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
  removeStorageSync: key => storage.delete(key),
  async request({ url, method, data, header, success, fail }) {
    if (!online) return fail();
    assert(url.startsWith(root + '/'));
    try {
      const response = await fetch(endpoint(url), { method, headers: header, body: JSON.stringify(data), redirect: 'error' });
      success({ statusCode: response.status, data: await response.json() });
    } catch { fail(); }
  },
};

async function api(path, data) {
  const response = await fetch(endpoint(root + path), {
    method: data ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + pat },
    body: JSON.stringify(data), redirect: 'error',
  });
  assert.equal(response.status, 200, path);
  return response.json();
}

async function main() {
  assert(pat, 'Set QINGDAN_TEST_PAT to a fresh test PAT');
  assert.equal((await api('/scenes')).items.length, 0, 'Use a new test account');
  const { items } = await api('/items', { items: ['瓶子', '枕头', '台灯', '旧椅子'].map(name => ({ name })) });
  const { id } = await api('/scenes', { type: 'move', title: '测试搬家' });
  const path = '/scenes/' + id;
  await api(path + '/copy-from-items', { item_ids: items.map(i => i.id) });
  let client = createMoving();
  await client.connect(pat);
  await client.sync();
  const rows = client.snapshot().scene.groups[0].rows;
  assert.equal(rows.length, 4);
  const update = (i, patch) => client.enqueue([{ id: rows[i].id, patch }]);
  online = false;
  rows.forEach((_, i) => update(i, { decision: i === 3 ? 'donate' : 'keep' }));
  update(3, { disposed: true });
  await assert.rejects(client.sync(), /离线/);
  client = createMoving(); // restart without PAT
  client.advance(id, 'sorting');
  assert.equal(client.snapshot().scene.total, 3);
  update(0, { pack_status: 'packed', box: 'A01' });
  update(1, { pack_status: 'packed', box: 'B01' });
  update(2, { pack_status: 'skipped' });
  client.advance(id, 'packing');
  assert.deepEqual(client.snapshot().scene.groups.map(g => g.code), ['A01', 'B01']);
  update(0, { unpack_status: 'ok' });
  update(1, { unpack_status: 'missing' });
  client.advance(id, 'unpacking');
  client = createMoving();
  assert.equal(client.snapshot().queued, 13);
  assert.equal(client.snapshot().scene.phase, 'done');
  online = true;
  await client.connect(pat);
  await client.sync();
  for (let i=0; i<3; i++) {
    const preview = client.snapshot().pendingAdvance;
    assert(preview);
    client.approveAdvance(preview.id);
    await client.sync();
  }
  assert.equal(client.snapshot().queued, 0);
  assert.equal(client.snapshot().conflict, null);
  assert.equal((await api(path)).phase, 'done');
  const report = await api(path + '/report');
  assert.deepEqual(report.missing.map(r => r.id), [rows[1].id]);
  assert.equal(report.pending.length + report.undisposed.length, 0);
  assert.equal((await api(path + '/boxes')).items.length, 2);
  storage.set('checklists', [{ title: '购物', categoryId: 'c', items: [{ title: '菜', children: [{ title: '葱', checked: true }] }] }]);
  storage.set('categories', [{ id: 'c', name: '日常' }]);
  assert.equal(await client.migrate(client.previewMigration()), 1);
  assert.equal(await client.migrate(client.previewMigration()), 1);
  await client.sync();
  const scenes = (await api('/scenes')).items;
  assert.equal(scenes.length, 2);
  const general = scenes.find(s => s.type === 'general');
  assert.equal(general.category_name, '日常');
  const migrated = (await api('/scenes/' + general.id + '/items')).items;
  assert.equal(migrated.find(r => r.checked).parent_id, migrated.find(r => r.title === '菜').id);
  assert.equal(client.snapshot().scenes.length, 1);
  const other = await api('/scenes', { type: 'move', title: '多端核对' });
  const entry = await api('/scenes/' + other.id + '/items', {item_id:items[0].id});
  await client.sync();
  client.enqueue([{id:entry.id, patch:{decision:'sell'}},{id:entry.id,patch:{disposed:true}}]);
  client.advance(other.id,'sorting');
  await api('/scenes/' + other.id + '/items:batch', {updates:[{entry:entry.id,decision:'discard'}]});
  await assert.rejects(client.sync());
  const blocked = client.snapshot(other.id);
  assert.equal(blocked.queued,3);
  assert.equal(blocked.conflict.current.decision,'discard');
  assert.equal(blocked.conflict.local.decision,'sell');
  assert.equal((await api('/scene-items/' + entry.id)).disposed_at,null);
  assert.equal((await api('/scenes/' + other.id)).phase,'sorting');
  client.resetBlocked('server',blocked.blockedID);
  await client.sync();
  assert.equal(client.snapshot(other.id).queued,0);
  console.log('PASS Compose: offline restart, 13 ordered operations, report, legacy import and deduplication');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
