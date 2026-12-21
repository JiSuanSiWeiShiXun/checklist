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
  screen.advance();
  assert.throws(() => reboot.advance('s', 'sorting'), /阶段已变化/);
  screen.inputBox({ detail: { value: ' A01 ' } });
  tap('a');
  tap('b');
  screen.advance();
  assert.equal(screen.data.scene.groups[0].code, 'A01');
  tap('a', 1); // damaged
  screen.checkAll({ currentTarget: { dataset: { index: 0 } } });
  assert.deepEqual(screen.data.scene.groups[0].rows.map(r => r.unpack_status), ['damaged', 'ok']);
  screen.advance();
  screen.onUnload();
  const again = createMoving(send);
  assert.equal(again.snapshot().scene.phase, 'done');
  assert.equal(again.snapshot().queued, 11);
  again.disconnect();
  assert.equal(again.snapshot().scene, null);
  await again.connect('other');
  await again.sync();
  assert.equal(again.snapshot().scene, null);
  assert.equal(again.snapshot().queued, 0);
  await again.connect('secret');
  assert.equal(again.snapshot().queued, 11);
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

(async () => {
  for (const run of [offlinePage, retryAndConcurrentEdit, interruptedPull, blockedAndInvalidToken, migration]) {
    await run();
    console.log('PASS', run.name);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
