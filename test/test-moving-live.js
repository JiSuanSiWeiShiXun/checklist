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
  getStorageInfoSync: () => ({ keys: Array.from(storage.keys()) }),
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

async function api(path, data, method = data ? 'POST' : 'GET') {
  const response = await fetch(endpoint(root + path), {
    method, headers: { Authorization: 'Bearer ' + pat },
    body: JSON.stringify(data), redirect: 'error',
  });
  assert.equal(response.status, 200, path);
  return response.json();
}

async function approved(path, data = {}) {
  const preview = await api(path, { ...data, dry_run: true });
  const result = await api(path, { ...data, confirm: true, preview_token: preview.preview_token });
  return { preview, result };
}

async function verifyBoxDialogs(client) {
  let screen, modal;
  global.getApp = () => ({ moving: client });
  global.Page = def => { screen = { ...def, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  wx.showModal = opts => { modal = opts; };
  wx.showToast = () => {};
  require('../pages/moving/moving');
  for (const order of ['refresh-first', 'confirm-first', 'offline', 'unchanged']) {
    const { id } = await api('/scenes', { type: 'move', title: order });
    const path = '/scenes/' + id;
    const rows = [];
    const { items } = await api('/items', { items: [{ name: order }, { name: order + '-2' }] });
    for (const item of items) rows.push(await api(path + '/items', { item_id: item.id }));
    const patch = (row, data) => api('/scene-items/' + row.id, data, 'PATCH');
    if (order === 'unchanged') {
      screen.selected = id;
      await screen.refresh();
      online = false;
      wx.showActionSheet = opts => opts.success({ tapIndex: 0 });
      const tapBoth = () => rows.forEach(r => screen.onRow({ currentTarget: { dataset: { id: r.id } } }));
      const advance = () => { screen.advance(); modal.success({ confirm: true }); };
      tapBoth(); advance();
      screen.inputBox({ detail: { value: 'A01' } });
      tapBoth(); advance();
      screen.checkAll({ currentTarget: { dataset: { code: 'A01' } } });
      modal.success({ confirm: true }); advance();
      await assert.rejects(client.sync());
      online = true;
      const reboot = createMoving(); await reboot.connect(pat);
      for (let step = 0; step < 3; step++) {
        await reboot.sync();
        reboot.approveAdvance(reboot.snapshot(id).pendingAdvance.id);
      }
      await reboot.sync();
      assert.equal(reboot.snapshot(id).queued, 0);
      assert.equal((await api(path)).phase, 'done');
      for (const r of rows) assert.equal((await api('/scene-items/' + r.id)).unpack_status, 'ok');
      assert.equal((await api(path + '/report')).missing.length, 0);
      assert.deepEqual((await approved(path + '/finalize')).result.changes, []);
      console.log('PASS box confirmation', order);
      continue;
    }
    for (const r of rows) await patch(r, { decision: 'keep' });
    await approved(path + '/advance', { to_phase: 'packing' });
    for (const r of rows) await patch(r, { pack_status: 'packed', box: 'A01' });
    await approved(path + '/advance', { to_phase: 'unpacking' });
    if (order !== 'confirm-first') await patch(rows[0], { unpack_status: 'ok' });
    screen.selected = id;
    await screen.refresh();
    const last = rows[1];
    if (order === 'offline') {
      // The previously checked member also belongs to the confirmed roster.
      online = false;
      screen.checkAll({ currentTarget: { dataset: { index: 0 } } });
      modal.success({ confirm: true });
      await assert.rejects(client.sync());
      online = true;
      await patch(rows[0], { unpack_status: 'damaged' });
      const reboot = createMoving();
      await reboot.connect(pat);
      await assert.rejects(reboot.sync(), err => err.status === 409);
      assert.equal((await api('/scene-items/' + last.id)).unpack_status, 'pending');
      await reboot.resetBlocked('server', reboot.snapshot(id).blockedID);
      await patch(last, { unpack_status: 'missing' });
    } else {
      await patch(last, { unpack_status: 'missing' });
      const request = wx.request;
      let release;
      const held = new Promise(resolve => {
        wx.request = opts => request({ ...opts, success(result) {
          wx.request = request;
          release = () => opts.success(result);
          resolve();
        } });
      });
      const refreshing = screen.refresh();
      await held;
      screen.checkAll({ currentTarget: { dataset: { index: 0 } } });
      const dialog = modal;
      if (order === 'refresh-first') {
        release(); await refreshing;
        dialog.success({ confirm: true });
        await client.sync();
        assert.equal(client.snapshot(id).queued, 0);
      } else {
        dialog.success({ confirm: true });
        release(); await refreshing;
        const paused = client.snapshot(id);
        assert(paused.blocked);
        assert.equal(paused.discardList.length, 2);
        assert.equal((await api('/scene-items/' + rows[0].id)).unpack_status, 'pending');
        await client.resetBlocked('server', paused.blockedID);
        await patch(rows[0], { unpack_status: 'ok' });
      }
    }
    assert.equal((await api('/scene-items/' + last.id)).unpack_status, 'missing', order);
    await approved(path + '/advance', { to_phase: 'done' });
    const report = await api(path + '/report');
    assert.deepEqual(report.missing.map(r => r.id), [last.id]);
    assert.equal(report.damaged.length, order === 'offline' ? 1 : 0);
    const { preview, result } = await approved(path + '/finalize');
    assert.deepEqual(preview.changes.map(c => [c.item_id, c.after.status]), [[items[1].id, 'lost']]);
    assert.deepEqual(result.changes, preview.changes);
    assert.equal((await api('/items/' + items[1].id)).status, 'lost');
    console.log('PASS box confirmation', order);
  }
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
  await client.resetBlocked('server',blocked.blockedID);
  await client.sync();
  assert.equal(client.snapshot(other.id).queued,0);
  client.enqueue([{id:entry.id, patch:{decision:'sell'}}]);
  const independent = await api('/scenes', { type:'move', title:'第二次搬家' });
  const keep = await api('/scenes/' + independent.id + '/items',{item_id:items[1].id});
  await client.sync();
  client.enqueue([{id:entry.id,patch:{disposed:true}}]);
  client.advance(other.id,'sorting');
  client.enqueue([{id:keep.id,patch:{decision:'keep'}}]);
  await api('/scenes/' + other.id + '/items:batch', {updates:[{entry:entry.id,decision:'discard'}]});
  await assert.rejects(client.sync(), e => e.status === 409);
  client=createMoving(); await client.connect(pat); await client.sync();
  const paused=client.snapshot(other.id);
  assert.equal(paused.conflict.local.decision,'sell');
  assert.equal(paused.discardList.length,2);
  await client.resetBlocked('server',paused.blockedID); await client.sync();
  assert.equal((await api('/scene-items/' + keep.id)).decision,'keep');
  assert.equal((await api('/scene-items/' + entry.id)).disposed_at,null);
  assert.equal((await api('/scenes/' + other.id)).phase,'sorting');
  const target='/scenes/'+general.id;
  const proof=await api(target,{dry_run:true},'DELETE');
  await api(target,{confirm:true,preview_token:proof.preview_token},'DELETE');
  const batch=client.previewMigration();
  await assert.rejects(client.migrate(batch), e => e.deleted[0] === '购物');
  assert(!client.snapshot().migrated);
  assert(!(await api('/scenes')).items.some(s=>s.type==='general'));
  await client.migrate(batch,true);
  assert.equal((await api('/scenes')).items.filter(s=>s.type==='general').length,1);
  await verifyBoxDialogs(client);
  console.log('PASS Compose: offline restart, 13 ordered operations, report, legacy import and deduplication');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
