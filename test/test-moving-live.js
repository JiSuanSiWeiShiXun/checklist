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

// The complete scenario uses one account. Pace the fixture at the normal
// per-account request rate rather than disabling the service limiter.
async function localRequest(url, options) {
  await new Promise(resolve => setTimeout(resolve, 50));
  return fetch(endpoint(url), options);
}

global.wx = {
  getStorageInfoSync: () => ({ keys: Array.from(storage.keys()) }),
  getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
  getDeviceInfo: () => ({ platform: 'devtools' }),
  getStorageSync: key => structuredClone(storage.get(key)),
  setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
  removeStorageSync: key => storage.delete(key),
  pageScrollTo() {},
  async request({ url, method, data, header, success, fail }) {
    if (!online) return fail();
    assert(url.startsWith(root + '/'));
    try {
      const response = await localRequest(url, { method, headers: header, body: JSON.stringify(data), redirect: 'error' });
      success({ statusCode: response.status, data: await response.json() });
    } catch { fail(); }
  },
};

async function api(path, data, method = data ? 'POST' : 'GET', status = 200) {
  const response = await localRequest(root + path, {
    method, headers: { Authorization: 'Bearer ' + pat },
    body: JSON.stringify(data), redirect: 'error',
  });
  assert.equal(response.status, status, path);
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

async function verifyConflict(client) {
  const scene = await api('/scenes', { type: 'move', title: '两端装箱' });
  const path = '/scenes/' + scene.id;
  const item = await api('/items', { name: '护照' });
  const entry = await api(path + '/items', { item_id: item.id });
  const target = '/scene-items/' + entry.id;
  await api(target, { decision: 'keep' }, 'PATCH');
  await approved(path + '/advance', { to_phase: 'packing' });
  const local = await api(path + '/boxes', { code: 'A02' });
  await client.sync();
  let screen;
  global.getApp = () => ({ moving: client });
  global.Page = def => { screen = { ...def, visible: true, selected: scene.id, setData(v) { Object.assign(this.data, v); } }; };
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  screen.render();
  screen.chooseBox({ currentTarget: { dataset: { code: 'A02' } } });
  await api(target, { pack_status: 'packed', box: 'A03' }, 'PATCH');
  screen.onRow({ currentTarget: { dataset: { id: entry.id } } });
  await assert.rejects(client.sync(), e => e.status === 409);
  const paused = client.snapshot(scene.id);
  assert.match(paused.conflict.serverText, /箱号 A03/);
  assert.match(paused.conflict.localText, /箱号 A02/);
  await client.resetBlocked('local', paused.blockedID, paused.conflict.key);
  await client.sync();
  assert.equal((await api(target)).box_id, local.id);
  assert.equal(client.snapshot(scene.id).queued, 0);
  screen.onUnload();
  console.log('PASS guarded conflict retry with a previously unknown remote box');
}

async function verifyPacking(client) {
  let screen, menu;
  global.getApp = () => ({ moving: client });
  global.Page = def => { screen = { ...def, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  wx.showActionSheet = opts => { menu = opts; };
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  for (const mode of ['move', 'offline', 'deleted', 'offline-deleted', 'offline-new']) {
    const { id } = await api('/scenes', { type: 'move', title: mode, to_location: 'House' });
    const path = '/scenes/' + id;
    const { items } = await api('/items', { items: ['book', 'pen', 'cup'].map(name => ({ name })) });
    const rows = [];
    const entry = i => '/scene-items/' + rows[i].id;
    const patch = (i, data) => api(entry(i), data, 'PATCH');
    for (const item of items) {
      rows.push(await api(path + '/items', { item_id: item.id }));
      await patch(rows.length - 1, { decision: 'keep' });
    }
    await approved(path + '/advance', { to_phase: 'packing' });
    const pack = (i, box) => patch(i, { pack_status: 'packed', box });
    const change = (box, data, status = 200) => api('/boxes/' + box, data, 'PATCH', status);
    const fresh = mode === 'offline-new';
    const deleted = mode.endsWith('deleted');
    if (!deleted && !fresh) await pack(0, 'A01');
    let study;
    if (!fresh) {
      study = (await pack(1, 'B02')).box_id;
      await change(study, { target_room: 'Study' });
    }
    const kitchen = (await pack(2, 'D04')).box_id;
    await change(kitchen, { target_room: 'Kitchen' });
    screen.selected = id;
    await screen.refresh();
    const tap = i => screen.onRow({ currentTarget: { dataset: { id: rows[i].id } } });
    const select = code => screen.chooseBox({ currentTarget: { dataset: { code } } });
    if (mode.startsWith('offline')) online = false;
    if (fresh) {
      screen.inputBox({ detail: { value: ' \uFEFFB02\u3000' } });
      tap(1);
    }
    assert(screen.data.scene.groups.some(g => g.code === 'B02'));
    select('B02');
    if (deleted) {
      if (!online) { tap(0); await assert.rejects(client.sync(), /离线/); }
      await pack(1, 'D04');
      const target = '/boxes/' + study;
      const preview = await api(target, { dry_run: true }, 'DELETE');
      await api(target, { confirm: true, preview_token: preview.preview_token }, 'DELETE');
      if (online) {
        await client.sync(); // cache ahead of the page
        tap(0);
        await assert.rejects(client.sync(), /重新选择/);
      } else {
        online = true;
        const reboot = createMoving(); await reboot.connect(pat);
        await assert.rejects(reboot.sync(), /重新选择/);
      }
      assert.match(client.snapshot(id).serverSummary, /重新选择/);
      assert.equal((await api(entry(0))).box_id, null);
      assert.deepEqual((await api(path + '/boxes')).items.map(b => b.id), [kitchen]);
      await client.resetBlocked('server', client.snapshot(id).blockedID);
      screen.render(); select('D04'); tap(0);
    } else if (fresh) {
      tap(0);
    } else {
      tap(0);
      assert.equal(menu.itemList[0], '装入 B02');
      if (!online) menu.success({ tapIndex: 0 });
      await change(study, { code: 'C03' }, 409);
      await change(kitchen, { code: 'B02' }, 409);
      if (online) { await screen.refresh(); menu.success({ tapIndex: 0 }); }
    }
    if (!online) {
      await assert.rejects(client.sync(), /离线/);
      const queue = storage.get('moving_v1:' + client.snapshot(id).owner).queue;
      assert.deepEqual(queue.at(-1).patch, { pack_status: 'packed', existing_box: 'B02' });
      if (fresh) assert.equal(queue[0].patch.box, 'B02');
      online = true;
      const reboot = createMoving(); await reboot.connect(pat); await reboot.sync();
    }
    await client.sync();
    assert.equal(client.snapshot(id).queued, 0);
    if (fresh) {
      study = (await api(entry(1))).box_id;
      await change(study, { target_room: 'Study' });
    }
    for (const i of [0, 1, 2]) assert.equal((await api(entry(i))).box_id, deleted || i === 2 ? kitchen : study);
    await approved(path + '/advance', { to_phase: 'unpacking' });
    for (const i of [0, 1, 2]) await patch(i, { unpack_status: 'ok' });
    await approved(path + '/advance', { to_phase: 'done' });
    await approved(path + '/finalize');
    for (const i of [0, 1, 2]) {
      const saved = await api('/items/' + items[i].id);
      assert.equal((await api('/locations/' + saved.location_id)).name, deleted || i === 2 ? 'Kitchen' : 'Study');
    }
    console.log('PASS box destination', mode);
  }
}

async function verifyCommonTitle(client) {
  let screen;
  global.getApp = () => ({ moving: client });
  global.Page = def => { screen = { ...def, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  const { id } = await api('/scenes', { type: 'move', title: 'Common title' });
  const path = '/scenes/' + id;
  const { items } = await api('/items', { items: [{ name: 'adapter 65W' }, { name: 'adapter 18W' }] });
  const rows = [];
  for (const item of items) {
    const row = await api(path + '/items', { item_id: item.id, title: 'adapter' });
    await api('/scene-items/' + row.id, { decision: 'keep' }, 'PATCH');
    rows.push(row);
  }
  await approved(path + '/advance', { to_phase: 'packing' });
  screen.selected = id;
  await screen.refresh();
  assert.deepEqual(screen.data.list.merges, {});
  assert.deepEqual(screen.data.scene.groups[0].rows.map(r => r.spec).sort(), ['adapter 18W', 'adapter 65W']);
  online = false;
  screen.inputBox({ detail: { value: 'A' } });
  screen.onRow({ currentTarget: { dataset: { id: rows[0].id } } });
  await assert.rejects(client.sync(), /离线/);
  online = true;
  const reboot = createMoving();
  await reboot.connect(pat);
  await reboot.sync();
  assert.equal((await api('/scene-items/' + rows[0].id)).pack_status, 'packed');
  assert.equal((await api('/scene-items/' + rows[1].id)).pack_status, 'pending');
  console.log('PASS common scene title, distinct original names, one offline pack');
}

async function verifyLargeBox(client) {
  const { id } = await api('/scenes', { type: 'move', title: '201 pending' });
  const path = '/scenes/' + id;
  const chunks = [];
  for (const size of [200, 2]) {
    const { items } = await api('/items', { items: Array.from({ length: size }, (_, i) => ({ name: `item ${size}-${i}` })) });
    const batch = await api(path + '/copy-from-items', { item_ids: items.map(item => item.id) });
    chunks.push(batch.items);
    await api(path + '/items:batch', { updates: batch.items.map(r => ({ entry: r.id, decision: 'keep' })) });
  }
  await approved(path + '/advance', { to_phase: 'packing' });
  for (const rows of chunks) {
    await api(path + '/items:batch', { updates: rows.map(r => ({ entry: r.id, pack_status: 'packed', box: 'XL' })) });
  }
  await approved(path + '/advance', { to_phase: 'unpacking' });
  await api('/scene-items/' + chunks[1][1].id, { unpack_status: 'damaged' }, 'PATCH');
  let screen;
  global.getApp = () => ({ moving: client });
  global.Page = def => { screen = { ...def, selected: id, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  wx.showModal = opts => { assert.match(opts.content, /201/); opts.success({ confirm: true }); };
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  await screen.refresh();
  online = false;
  screen.askBox('XL');
  await assert.rejects(client.sync(), /离线/);
  assert.equal(client.snapshot(id).scene.completed, 202);
  online = true;
  const reboot = createMoving();
  await reboot.connect(pat);
  assert.equal(reboot.snapshot(id).queued, 1);
  // Simulate a lost acknowledgement after the server committed the whole box.
  const request = wx.request;
  let sent;
  wx.request = opts => {
    assert.equal(opts.data.operations.length, 1);
    sent = opts.data;
    return request({ ...opts, success: res => {
      wx.request = request;
      assert.equal(res.statusCode, 200);
      assert.equal(res.data.results[0].checked.length, 201);
      opts.fail();
    } });
  };
  await assert.rejects(reboot.sync(), /离线/);
  const read = async () => (await api(path + '/items?limit=500')).items;
  const before = await read();
  assert.equal(before.filter(r => r.unpack_status === 'ok').length, 201);
  assert.equal(before.filter(r => r.unpack_status === 'damaged').length, 1);
  await reboot.sync();
  assert.equal(reboot.snapshot(id).queued, 0);
  assert.equal(reboot.snapshot(id).scene.completed, 202);
  assert.deepEqual(await read(), before);
  sent.operations[0].guard.rows.pop();
  assert.equal((await api('/sync/push', sent, 'POST', 409)).code, 'key_reused');
  console.log('PASS 201 pending: atomic offline replay, preserved exception, lost acknowledgement');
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
  await verifyPacking(client);
  await verifyCommonTitle(client);
  await verifyConflict(client);
  await verifyLargeBox(client);
  console.log('PASS Compose: offline restart, 13 ordered operations, report, legacy import and deduplication');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
