const assert = require('node:assert/strict');
const { createMoving } = require('../utils/moving');
const storage = new Map();
global.wx = {
  getStorageInfoSync: () => ({ keys: Array.from(storage.keys()) }),
  getStorageSync: key => structuredClone(storage.get(key)),
  setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
  removeStorageSync: key => storage.delete(key),
  showToast: ({ title }) => { throw new Error(title); },
};
const scene = { id: 's', type: 'move', title: '新家', phase: 'sorting', version: 1 };
const row = { id: 'a', scene_id: 's', title: '花瓶', decision: 'undecided', version: 1,
  pack_status: 'pending', unpack_status: 'pending', snapshot: { fragile: true } };
const page = (changes = [], cursor = '1', has_more = false) => ({ changes, cursor, has_more });
const initial = page([{ entity: 'scenes', row: scene }, { entity: 'scene_items', row },
  { entity: 'scene_items', row: { ...row, id: 'b', title: '杯子' } }]);
const edit = decision => [{ id: 'a', patch: { decision } }];
const first = client => client.snapshot().scene.groups[0].rows[0];
function response(op, conflicts = []) {
  return { results: [{ client_op_id: op.client_op_id, conflicts,
    row: { ...row, ...op.patch, version: op.base_version + 1 } }] };
}
async function setup(fn) {
  storage.clear();
  const send = async (pat, path, data) => {
    if (path === '/me') return { sub: pat === 'secret' ? 'alice' : 'bob' };
    if (path.endsWith('since=0')) return pat === 'secret' ? initial : page();
    return fn(path, data);
  };
  const client = createMoving(send);
  await client.connect('secret');
  await client.sync();
  return { client, send };
}

async function offlinePage() {
  const { client, send } = await setup();
  assert.throws(() => client.advance('s', 'sorting'), /先完成/);
  assert.equal(first(client).fragile, true);
  assert(!JSON.stringify([...storage]).includes('secret'));
  const reboot = createMoving(send);
  assert(!reboot.snapshot().connected);
  let screen, choice;
  global.getApp = () => ({ moving: reboot });
  global.Page = def => { screen = { ...def, setData(value) { Object.assign(this.data, value); } }; };
  wx.showActionSheet = ({ success }) => success({ tapIndex: choice });
  wx.showModal = ({ success }) => success({ confirm: true });
  require('../pages/moving/moving');
  screen.onLoad({});
  screen.onShow();
  const tap = (id, index) => { choice = index; screen.onRow({ currentTarget: { dataset: { id } } }); };
  tap('a', 1);
  screen.dispose({ currentTarget: { dataset: { id: 'a', disposed: false } } });
  assert(first(reboot).disposed_at);
  tap('a', 0);
  assert(!first(reboot).disposed_at);
  tap('b', 0);
  screen.advance(); screen.confirmPanel();
  assert.throws(() => reboot.advance('s', 'sorting'), /阶段已变化/);
  screen.inputBox({ detail: { value: ' A01 ' } });
  tap('a');
  tap('b');
  screen.advance(); screen.confirmPanel();
  assert.equal(screen.data.scene.groups[0].code, 'A01');
  tap('a', 1); // damaged
  screen.checkAll({ currentTarget: { dataset: { index: 0 } } });
  screen.confirmPanel();
  assert.deepEqual(screen.data.scene.groups[0].rows.map(r => r.unpack_status), ['damaged', 'ok']);
  screen.advance(); screen.confirmPanel();
  screen.onUnload();
  const again = createMoving(send);
  assert.equal(again.snapshot().scene.phase, 'done');
  assert.equal(again.snapshot().queued, 11);
  const queued = storage.get('moving_v1:alice').queue;
  const batch = queued.find(op => op.guard && op.guard.scope === 'box');
  assert.equal(batch.context.account, 'alice');
  assert.equal(batch.guard.scene, 's');
  assert.equal(batch.guard.phase, 'unpacking');
  assert.equal(batch.guard.target, 'A01');
  assert.deepEqual(batch.guard.rows.map(r => [r.id, r.version, r.status]), [['a', 1, 'damaged'], ['b', 1, 'pending']]);
  again.disconnect();
  assert.equal(again.snapshot().scene, null);
  await again.connect('other');
  await again.sync();
  assert.equal(again.snapshot().scene, null);
  assert.equal(again.snapshot().queued, 0);
  await again.connect('secret');
  assert.equal(again.snapshot().queued, 11);
}

async function literalBoxSelection() {
  const { send } = await setup();
  const cache = storage.get('moving_v1:alice');
  cache.scenes.s.phase = 'packing';
  const codes = ['A01', '\uFEFFB02', 'B02'];
  for (const [index, code] of codes.entries()) {
    const id = ['a', 'b', 'c'][index];
    cache.boxes[id] = { id, code, scene_id: 's' };
    cache.entries[id] = { ...row, id, decision: 'keep', pack_status: 'packed', box_id: id };
  }
  const moving = createMoving(send);
  let screen;
  global.getApp = () => ({ moving });
  global.Page = def => { screen = { ...def, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  wx.showActionSheet = ({ success }) => success({ tapIndex: 0 });
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  screen.render();
  const tap = () => screen.onRow({ currentTarget: { dataset: { id: 'a' } } });
  const target = screen.data.scene.groups.find(g => g.rows.some(r => r.id === 'b'));
  screen.chooseBox({ currentTarget: { dataset: { code: target.code } } });
  tap();
  const queue = () => storage.get('moving_v1:alice').queue;
  assert.equal(queue()[0].patch.existing_box, codes[1]);
  assert.deepEqual(screen.data.scene.groups.find(g => g.code === codes[1]).rows.map(r => r.id).sort(), ['a', 'b']);
  screen.inputBox({ detail: { value: ' \uFEFFB02\u3000' } });
  tap();
  assert.equal(queue()[1].patch.box, codes[2]);
  screen.inputBox({ detail: { value: '1'.repeat(25) } });
  assert.throws(tap, /箱号/);
  assert.equal(queue().length, 2);
}

async function staleChoices() {
  const { client, send } = await setup();
  const moving = createMoving(send); // offline, rendered data may lag the durable cache
  let screen, choose, prompts = 0;
  global.getApp = () => ({ moving });
  global.Page = def => { screen = { ...def, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  wx.showToast = () => {};
  wx.showActionSheet = opts => { choose = opts.success; prompts++; };
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  const key = 'moving_v1:alice';
  const cache = storage.get(key);
  const { a, b } = cache.entries;
  const event = { currentTarget: { dataset: { id: 'a', disposed: false } } };
  const tap = () => screen.onRow(event);
  const open = screen.openPanel.bind(screen);
  screen.openPanel = panel => { prompts++; open(panel); };
  const box = () => screen.checkAll({ currentTarget: { dataset: { index: 0 } } });
  const unchanged = () => assert.equal(moving.snapshot().queued, 0);
  screen.render(); tap();
  a.version++; a.decision = 'sell';
  screen.render(); choose({ tapIndex: 0 }); unchanged();
  a.version++; a.decision = 'discard';
  screen.dispose(event); unchanged();
  a.decision = b.decision = 'keep'; screen.render(); screen.advance();
  b.version++; screen.render(); screen.confirmPanel(); unchanged();
  cache.scenes.s.phase = 'packing'; screen.render();
  screen.inputBox({ detail: { value: 'A01' } });
  a.version++; tap(); unchanged();
  a.pack_status = b.pack_status = 'packed'; a.box_id = b.box_id = 'x';
  cache.boxes.x = { code: 'A01', id: 'x', scene_id: 's' };
  screen.render(); tap(); screen.inputBox({ detail: { value: 'A02' } });
  choose({ tapIndex: 0 }); unchanged();
  cache.scenes.s.phase = 'unpacking'; screen.render(); tap();
  a.unpack_status = 'missing'; a.version++; screen.render(); choose({ tapIndex: 0 }); unchanged();
  box(); const count = prompts;
  a.unpack_status = 'damaged'; a.version++; screen.render(); screen.confirmPanel(); unchanged();
  assert.equal(prompts, count + 1, 'ask again with the new box roster');
  cache.boxes.x.code = 'B01'; screen.render(); screen.confirmPanel(); unchanged();
  box(); cache.scenes.s.version++; screen.render(); screen.confirmPanel(); unchanged();
  box(); cache.entries.c = { ...b, id: 'c' }; screen.render(); screen.confirmPanel(); unchanged();
  box(); cache.scenes.s.phase = 'done'; screen.render(); screen.confirmPanel(); unchanged();
  cache.scenes.s.phase = 'unpacking'; screen.render(); box();
  cache.scenes.other = { ...cache.scenes.s, id: 'other' };
  screen.selected = 'other'; screen.render(); screen.confirmPanel(); unchanged();
  screen.selected = 's'; screen.render();
  box(); screen.onHide(); screen.confirmPanel(); unchanged();
  screen.visible = true; screen.render(); box();
  storage.set('moving_v1:bob', structuredClone(cache));
  await moving.connect('other'); screen.render(); screen.confirmPanel(); unchanged();
  assert.equal(client.snapshot().queued, 0);
}

async function renewedPreview() {
  const { client } = await setup(async () => ({ preview_token: 'token', scene: { ...scene, phase: 'packing' } }));
  client.enqueue([...edit('keep'), { id: 'b', patch: { decision: 'keep' } }]);
  client.advance('s', 'sorting');
  const state = storage.get('moving_v1:alice');
  state.queue.splice(0, 2);
  await client.sync();
  const first = client.snapshot().pendingAdvance;
  await client.connect('secret');
  await client.sync();
  assert.throws(() => client.approveAdvance(first.id));
  client.approveAdvance(client.snapshot().pendingAdvance.id);
}

async function retryAndConcurrentEdit() {
  const sent = [];
  let release;
  const { client, send } = await setup(async (path, data) => {
    if (path !== '/sync/push') return page();
    const op = data.operations[0];
    sent.push(op);
    if (sent.length === 1) throw new Error('lost ack');
    if (sent.length === 2) await new Promise(resolve => { release = resolve; });
    return response(op, sent.length === 3 ? ['decision'] : []);
  });
  client.enqueue(edit('keep'));
  await assert.rejects(client.sync(), /lost ack/);
  const again = createMoving(send);
  await again.connect('secret');
  const request = again.sync();
  assert.equal(again.sync(), request);
  again.enqueue(edit('sell'));
  assert.equal(first(again).decision, 'sell');
  release();
  await request;
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(sent[2].base_version, 2);
  assert.notEqual(sent[1].client_op_id, sent[2].client_op_id);
  assert.equal(first(again).decision, 'keep');
  assert.equal(again.snapshot().conflict.local.decision, 'sell');
  assert.equal(again.snapshot().queued, 1);
  assert(again.snapshot().conflict);
  await assert.rejects(again.resetBlocked('local', again.snapshot().blockedID));
  await again.resetBlocked('server', again.snapshot().blockedID);
  assert(!again.snapshot().conflict);
}

async function interruptedPull() {
  let interrupted = true;
  const { client } = await setup(async (path, data) => {
    if (path === '/sync/push') return response(data.operations[0]);
    if (path.endsWith('since=1')) return page([{ entity: 'scene_items', row }], '2', true);
    if (path.endsWith('since=3')) return page([], '3');
    if (interrupted) throw new Error('offline');
    client.enqueue(edit('donate'));
    return page([{ entity: 'scene_items', row: { ...row, decision: 'keep', version: 2 } }], '3');
  });
  client.enqueue(edit('keep'));
  await assert.rejects(client.sync(), /offline/);
  assert.equal(first(client).decision, 'keep');
  assert.equal(storage.get('moving_v1:alice').cursor, '1');
  interrupted = false;
  await client.sync();
  assert.equal(first(client).decision, 'donate');
  assert.equal(client.snapshot().queued, 0);
}

async function largeBoxAndRejected() {
  const sizes = [];
  const { client, send } = await setup(async (path, data) => {
    if (path !== '/sync/push') return page();
    const ops = data.operations;
    sizes.push(ops.length);
    if (ops.length > 200) throw Object.assign(new Error('too large'), { status: 413 });
    const op = ops[0];
    if (op.entity === 'check_box') {
      assert.equal(op.guard.rows.length, 201);
      const checked = op.guard.rows.map(r => ({ id: r.id, version: r.version + 1 }));
      return { results: [{ client_op_id: op.client_op_id, conflicts: [], checked }] };
    }
    assert.equal(op.id, 'other');
    return { results: [{ client_op_id: op.client_op_id, conflicts: [],
      row: { ...cache.entries.other, ...op.patch, version: 2 } }] };
  });
  const cache = storage.get('moving_v1:alice');
  cache.scenes.s.phase = 'unpacking';
  cache.boxes = { xl: { code: 'XL' }, small: { code: 'S' } };
  const packed = { ...row, decision: 'keep', pack_status: 'packed', box_id: 'xl' };
  cache.entries = { other: { ...packed, id: 'other', box_id: 'small' } };
  const rows = Array.from({ length: 201 }, (_, i) => {
    const id = 'item-' + i;
    cache.entries[id] = { ...packed, id, title: id };
    return { id, version: 1, status: 'pending', disposed: false, code: 'XL', box_id: 'xl' };
  });
  const guard = { scene: 's', version: 1, phase: 'unpacking', scope: 'box', target: 'XL', rows };
  const original = structuredClone(cache);
  client.enqueue(null, { owner: 'alice', guard });
  assert.equal(client.snapshot().scene.completed, 201);
  const reboot = createMoving(send);
  await reboot.connect('secret');
  await reboot.sync();
  assert.equal(reboot.snapshot().scene.completed, 201);
  assert.equal(reboot.snapshot().queued, 0);

  // A previous release already persisted one atomic batch of 201 operations.
  original.queue = rows.map(({ id }, i) => ({ id, entity: 'scene_items', base_version: 1,
    client_op_id: 'old-' + i, patch: { unpack_status: 'ok' }, ...(i ? {} : { guard }),
    context: { batch: 'old', scene: 's', sceneTitle: '新家', title: id, box: 'XL' } }));
  storage.set('moving_v1:alice', original);
  reboot.enqueue([{ id: 'item-200', patch: { unpack_status: 'missing' } }]); // dependent
  reboot.enqueue([{ id: 'other', patch: { unpack_status: 'ok' } }]); // independent
  assert.throws(() => reboot.clearTrial('alice'), /未同步/);
  await reboot.sync();
  const again = createMoving(send);
  await again.connect('secret');
  await again.sync();
  assert.deepEqual(sizes, [1, 201, 1]);
  const view = again.snapshot();
  assert.equal(view.blocked, false);
  assert.equal(view.queued, 0);
  assert.equal(view.scene.completed, 1);
  assert.equal(view.rejected.list.length, 202);
  assert.match(view.rejected.list[201], /丢失/);
  assert.throws(() => again.withdrawRejected('alice', 'wrong'), /核对/);
  assert.throws(() => again.clearTrial('alice'), /未同步/);
  again.withdrawRejected('alice', view.rejected.id);
  assert.equal(again.snapshot().rejected, null);
  assert.equal(again.snapshot().scene.completed, 1);
  storage.set('checklists', [{ title: '保留' }]);
  storage.set('moving_v1:bob', { format: 2 });
  assert.throws(() => again.clearTrial('bob'), /核对/);
  again.clearTrial('alice');
  assert(!storage.has('moving_v1:alice'));
  assert(!storage.has('moving_owner_v1'));
  assert(storage.has('moving_v1:bob'));
  assert.equal(storage.get('checklists')[0].title, '保留');
}


async function blockedAndInvalidToken() {
  let attempts = 0;
  const { client } = await setup(async path => {
    if (path !== '/sync/push') return page([{ entity: 'scenes', row: { ...scene, deleted_at: 'now' } }]);
    attempts++;
    throw Object.assign(new Error('failed'), { status: attempts === 1 ? 401 : 409 });
  });
  client.enqueue(edit('keep'));
  await assert.rejects(client.sync());
  assert(!client.snapshot().connected);
  assert.equal(client.snapshot().queued, 1);
  await client.connect('secret');
  await assert.rejects(client.sync());
  assert(client.snapshot().blocked);
  await client.sync();
  assert.equal(attempts, 2);
  assert.throws(() => client.enqueue(edit('sell')), /暂停/);
  await client.resetBlocked('server', client.snapshot().blockedID);
  await client.sync();
  assert.equal(client.snapshot().queued, 0);
  assert.equal(client.snapshot().scene, null);
}

async function existingBoxRecovery() {
  let pushes = 0;
  const { client } = await setup(async (path, data) => {
    if (path.endsWith('since=1')) {
      return page([
        { entity: 'boxes', row: { id: 'gone', scene_id: 's', code: 'GONE', deleted_at: 'now' } },
        { entity: 'boxes', row: { id: 'b01', scene_id: 's', code: 'B01' } },
        { entity: 'boxes', row: { id: 'b02', scene_id: 's', code: 'B02' } },
        { entity: 'boxes', row: { id: 'b03', scene_id: 's', code: 'B03' } },
      ], '2');
    }
    if (path !== '/sync/push') return page();
    pushes++;
    if (pushes === 1) {
      const op = data.operations[0];
      throw Object.assign(new Error('箱号冲突'), { status: 409, details: {
        code: 'sync_conflict', client_op_id: op.client_op_id,
        current: { ...storage.get('moving_v1:alice').entries.a, version: 2, box_id: 'remote', pack_status: 'packed' },
        current_box_code: 'REMOTE',
      } });
    }
    return { results: data.operations.map(op => ({ client_op_id: op.client_op_id, conflicts: [],
      row: { ...storage.get('moving_v1:alice').entries[op.id], ...op.patch, version: op.base_version + 1 } })) };
  });
  const state = storage.get('moving_v1:alice');
  state.scenes.s.phase = 'packing';
  state.boxes.gone = { id: 'gone', scene_id: 's', code: 'GONE' };
  for (const id of ['c', 'd', 'e', 'f']) state.entries[id] = { ...state.entries.a, id, title: id };
  storage.set('moving_v1:alice', state);

  // First undo restores A to a box, the second undo switches B back to that
  // same old box. The final atomic batch represents a merge-row move.
  client.enqueue([{ id: 'a', patch: { pack_status: 'packed', existing_box: 'GONE' } }]);
  client.enqueue([{ id: 'b', patch: { pack_status: 'packed', existing_box: 'GONE' } }]);
  const mergeGuard = { scene: 's', version: 1, phase: 'packing', scope: 'row', target: 'c',
    rows: [{ id: 'c', version: 1, status: 'pending' }, { id: 'd', version: 1, status: 'pending' }] };
  client.enqueue([
    { id: 'c', patch: { pack_status: 'packed', existing_box: 'GONE' } },
    { id: 'd', patch: { pack_status: 'packed', existing_box: 'GONE' } },
  ], { owner: 'alice', box: 'GONE', existingBox: true, guard: mergeGuard });
  // A queued new box and a later reference to it are valid and must not be
  // mistaken for a missing server box.
  client.enqueue([{ id: 'e', patch: { pack_status: 'packed', box: 'QUEUED' } }]);
  client.enqueue([{ id: 'f', patch: { pack_status: 'packed', existing_box: 'QUEUED' } }]);
  assert.equal(storage.get('moving_v1:alice').queue.length, 6);

  await assert.rejects(client.sync(), /箱号冲突/);
  const blocked = client.snapshot();
  assert(blocked.blocked);
  await client.resetBlocked('server', blocked.blockedID);
  const recovered = client.snapshot();
  assert.equal(pushes, 1, 'server choice must not retry stale box references');
  assert.equal(recovered.queued, 5);
  assert.deepEqual(recovered.boxRecovery.map(item => item.code), ['GONE', 'GONE', 'GONE']);
  assert.equal(recovered.boxRecovery.length, 3, 'all merge-row and later undo references are listed');

  const ids = recovered.boxRecovery.map(item => item.id);
  client.reselectBox('alice', ids[0], 'B01');
  assert.equal(client.snapshot().boxRecovery.length, 2);
  client.reselectBox('alice', ids[1], 'B02');
  assert.equal(client.snapshot().boxRecovery.length, 1);
  client.reselectBox('alice', ids[2], 'B03');
  assert.equal(client.snapshot().blocked, false);
  assert.equal(client.snapshot().boxRecovery, null);
  await client.sync();
  assert.equal(pushes, 5);
  assert.equal(client.snapshot().queued, 0);
}

async function migration() {
  let count = 0;
  const { client } = await setup(async (path, data) => {
    assert.equal(path, '/import/local');
    assert.deepEqual(storage.get('legacy_backup_v2:alice:' + batch.batch), data);
    assert.equal(data.checklists[0].title, '购物');
    if (!count++) throw new Error('offline');
    return { scenes: [{}] };
  });
  storage.set('checklists', [{ title: '购物' }]);
  const batch = client.previewMigration();
  await assert.rejects(client.migrate(batch), /offline/);
  assert(!client.snapshot().migrated);
  storage.set('checklists', [{ title: '本机修改' }]);
  assert.equal(await client.migrate(batch), 1);
  assert(client.snapshot().migrated);
  assert.equal(storage.get('checklists')[0].title, '本机修改');
}

async function environments() {
  const { apiRoot } = require('../utils/api-config');
  let envVersion = 'develop', platform = 'devtools';
  wx.getAccountInfoSync = () => ({ miniProgram: { envVersion } });
  wx.getDeviceInfo = () => ({ platform });
  assert.equal(apiRoot(), 'http://127.0.0.1:18771/qingdan/api/v1');
  let sent = 0;
  wx.request = () => { sent++; };
  for (const env of ['develop', 'trial', 'release', 'unknown']) {
    envVersion = env;
    platform = env === 'develop' ? 'ios' : 'devtools';
    await assert.rejects(createMoving().connect('test'), /未配置/);
  }
  assert.equal(sent, 0);
}

(async () => {
  for (const run of [environments, offlinePage, literalBoxSelection, renewedPreview, staleChoices, retryAndConcurrentEdit, interruptedPull, largeBoxAndRejected, blockedAndInvalidToken, existingBoxRecovery, migration]) {
    await run();
    console.log('PASS', run.name);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
