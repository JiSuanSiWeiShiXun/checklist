const assert = require('node:assert/strict');
const fs = require('fs');
const { createMoving, LOCAL_OWNER } = require('../utils/moving');

const storage = new Map();
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
let toast = '';
global.wx = {
  getStorageInfoSync: () => ({ keys: [...storage.keys()] }),
  getStorageSync: key => clone(storage.get(key)),
  setStorageSync: (key, value) => storage.set(key, clone(value)),
  removeStorageSync: key => storage.delete(key),
  showToast: ({ title }) => { toast = title; },
};

function action(view, phase, scope, row, patch) {
  const status = row && (phase === 'sorting' ? row.decision : phase === 'packing' ? row.pack_status : row.unpack_status);
  return { owner: view.owner, guard: { scene: view.scene.id, version: view.scene.version, phase, scope,
    target: row && row.id, rows: row ? [{ id: row.id, version: row.version, status }] : [] }, patch };
}

async function run() {
  storage.clear();
  storage.set('checklists', [{ id: 'old', title: '普通清单', items: [{ title: '不要碰' }] }]);
  storage.set('categories', [{ id: 'default', title: '默认' }]);
  let networkCalls = 0;
  const moving = createMoving(() => { networkCalls++; throw new Error('本机模式不应请求网络'); }, { local: true });
  const sceneID = moving.createLocalScene('本机搬家', [
    { name: '充电器', quantity: 1, unit: '个', spec: '65W 白色', room: '书房' },
    { name: '纸箱', quantity: 2, unit: '个', room: '客厅' },
  ]);
  let view = moving.snapshot(sceneID);
  assert.equal(view.localMode, true);
  assert.equal(view.owner, LOCAL_OWNER);
  assert.equal(view.scene.phase, 'sorting');
  assert.equal(view.scene.groups[0].rows[0].spec, '65W 白色');
  assert.equal(networkCalls, 0);

  // Four phases stay usable without a server or network.
  const first = () => moving.snapshot(sceneID).scene.groups.flatMap(g => g.rows).find(r => r.title === '充电器');
  view = moving.snapshot(sceneID); let row = first();
  const discard = view.scene.groups.flatMap(g => g.rows).find(r => r.title === '纸箱');
  moving.enqueue([{ id: row.id, patch: { decision: 'keep' } }, { id: discard.id, patch: { decision: 'discard' } }], {
    owner: view.owner, guard: { scene: sceneID, version: view.scene.version, phase: 'sorting', scope: 'row', target: row.id,
      rows: [{ id: row.id, version: row.version, status: row.decision }, { id: discard.id, version: discard.version, status: discard.decision }] }
  });
  await moving.sync();
  view = moving.snapshot(sceneID);
  assert.equal(view.scene.phase, 'sorting');
  moving.advance(sceneID, 'sorting', action(view, 'sorting', 'scene'));
  await moving.sync();
  view = moving.snapshot(sceneID); assert.equal(view.scene.phase, 'packing');
  row = first();
  moving.enqueue([{ id: row.id, patch: { pack_status: 'packed', box: 'LivingRoom-Long-06' } }], action(view, 'packing', 'row', row));
  await moving.sync();
  view = moving.snapshot(sceneID); assert.equal(view.scene.boxList[0].code, 'LivingRoom-Long-06');
  moving.advance(sceneID, 'packing', action(view, 'packing', 'scene'));
  await moving.sync();
  view = moving.snapshot(sceneID); assert.equal(view.scene.phase, 'unpacking');
  row = first();
  moving.enqueue([{ id: row.id, patch: { unpack_status: 'ok' } }], action(view, 'unpacking', 'row', row));
  await moving.sync();
  view = moving.snapshot(sceneID); assert.equal(view.scene.phase, 'unpacking');
  // The second row is not kept and therefore does not block the unpack phase.
  moving.advance(sceneID, 'unpacking', action(view, 'unpacking', 'scene'));
  await moving.sync();
  view = moving.snapshot(sceneID); assert.equal(view.scene.phase, 'done');
  assert.equal(view.scene.report.checked, 1);

  // A new client instance is a restart, not a reset.
  const reboot = createMoving(() => { throw new Error('network'); }, { local: true });
  assert.equal(reboot.snapshot(sceneID).scene.phase, 'done');
  assert.equal(reboot.snapshot(sceneID).queued, 0);

  // Clipboard backup data is server-importable shape and restores only local owner.
  const backup = reboot.localBackup();
  assert.equal(backup.format, 'qingdan-local-moving-v1');
  assert.equal(backup.mapping.entries, 'moving.entries → scene_items + snapshot');
  assert.deepEqual(backup.moving.queue, []);
  assert(backup.moving.scenes[sceneID]);
  assert(Object.values(backup.moving.entries).some(entry => entry.originalName === '充电器'));
  const second = reboot.createLocalScene('另一个搬家', [{ name: '杯子' }]);
  assert(reboot.snapshot(second).scene);
  const restored = reboot.localRestore(backup);
  assert.equal(restored.scenes, 1);
  assert.equal(reboot.snapshot().scene.id, sceneID);
  assert.deepEqual(storage.get('checklists'), [{ id: 'old', title: '普通清单', items: [{ title: '不要碰' }] }]);
  assert.deepEqual(storage.get('categories'), [{ id: 'default', title: '默认' }]);

  // A backup taken before the local commit keeps its ordered outbox and can
  // finish the same operation after a restart.
  let pending = reboot.snapshot(sceneID);
  const pendingRow = pending.scene.groups.flatMap(g => g.rows).find(r => r.title === '充电器');
  reboot.enqueue([{ id: pendingRow.id, patch: { damage_choice: 'later' } }], action(pending, 'done', 'row', pendingRow, { damage_choice: 'later' }));
  const queuedBackup = reboot.localBackup();
  assert.equal(queuedBackup.moving.queue.length, 1);
  const restoreWithQueue = createMoving(() => { throw new Error('network'); }, { local: true });
  restoreWithQueue.localRestore(queuedBackup);
  assert.equal(restoreWithQueue.snapshot(sceneID).queued, 1);
  await restoreWithQueue.sync();
  assert.equal(restoreWithQueue.snapshot(sceneID).queued, 0);
  assert.equal(restoreWithQueue.snapshot(sceneID).scene.groups.flatMap(g => g.rows).find(r => r.id === pendingRow.id).damage_choice, 'later');

  // A failed storage write propagates and does not claim success or change the old value.
  const before = clone(storage.get('moving_v1:' + LOCAL_OWNER));
  const setStorage = wx.setStorageSync;
  wx.setStorageSync = () => { throw new Error('quota'); };
  assert.throws(() => reboot.localRestore(backup), /quota/);
  wx.setStorageSync = setStorage;
  assert.deepEqual(storage.get('moving_v1:' + LOCAL_OWNER), before);
  assert.equal(toast, '未保存，请检查本机空间');

  const page = fs.readFileSync(require.resolve('../pages/moving/moving.wxml'), 'utf8');
  const style = fs.readFileSync(require.resolve('../pages/moving/moving.wxss'), 'utf8');
  const logic = fs.readFileSync(require.resolve('../pages/moving/moving.js'), 'utf8');
  assert(page.includes('bindtap="showBoxName"'));
  assert(style.includes('text-overflow: ellipsis'));
  assert(logic.includes('showBoxName()'));
  assert(page.includes('本机模式 · 数据保存在这台手机'));
  assert(logic.includes('本机模式会继续保存在这台手机'));
  console.log('本机模式：创建、四阶段、重启、备份恢复、老数据隔离、写入失败和长箱号通过');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
