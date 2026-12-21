const assert = require('node:assert/strict');
const { createMoving, LOCAL_OWNER } = require('../utils/moving');
const { filterList } = require('../utils/moving-list');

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
  const rows = row ? [row] : view.scene.groups.flatMap(group => group.rows);
  return { owner: view.owner, guard: { scene: view.scene.id, version: view.scene.version, phase, scope,
    target: row ? row.id : '', rows: rows.map(r => ({ id: r.id, version: r.version, disposed: !!r.disposed_at,
      code: r.box || '', box_id: r.box_id || '', status: phase === 'done' ? 'done' : phase === 'sorting' ? r.decision :
        phase === 'packing' ? r.pack_status : r.unpack_status })) }, patch };
}

async function run() {
  storage.clear();
  storage.set('checklists', [{ id: 'old', title: '普通清单', items: [{ title: '不要碰' }] }]);
  storage.set('categories', [{ id: 'default', title: '默认' }]);
  // Regression: a full quota during App.onLaunch must not abort the app or
  // claim that local moving is ready. Clearing space lets the same instance retry.
  const setStorageInit = wx.setStorageSync;
  wx.setStorageSync = () => { throw new Error('quota'); };
  let application;
  global.App = spec => { application = spec; };
  wx.onNetworkStatusChange = () => {};
  require('../app');
  application.onLaunch();
  application.onShow();
  const failedInit = application.moving;
  assert.equal(require('../utils/store').get('checklists')[0].title, '普通清单');
  assert.equal(failedInit.snapshot().localInitFailed, true);
  assert.throws(() => failedInit.createLocalScene('不应创建', [{ name: 'x' }]), /未初始化/);
  wx.setStorageSync = setStorageInit;
  failedInit.retryLocalInit();
  assert.equal(failedInit.snapshot().localInitFailed, false);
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
      rows: action(view, 'sorting', 'scene').guard.rows }
  });
  assert.equal(moving.previewLocalRestore(moving.localBackup()).queued, 2);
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
  moving.enqueue([{ id: row.id, patch: { unpack_status: 'damaged' } }], action(view, 'unpacking', 'row', row));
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

  // The portable format restores only the local owner.
  const backup = reboot.localBackup();
  const empty = clone(backup);
  Object.assign(empty.moving, { scenes: {}, entries: {}, boxes: {} });
  assert.equal(reboot.previewLocalRestore(empty).entries, 0);
  assert.equal(backup.format, 'qingdan-local-moving-v1');
  assert.equal(backup.mapping.entries, 'moving.entries → scene_items + snapshot');
  assert.deepEqual(backup.moving.queue, []);
  assert(backup.moving.scenes[sceneID]);
  assert(Object.values(backup.moving.entries).some(entry => entry.originalName === '充电器'));

  // Regression: local rows used to omit identity, so identical rows never
  // offered a merge while server rows did. Different specs and units stay out.
  const mergeScene = reboot.createLocalScene('同名合并回归', [
    { name: '充电器', quantity: 2, unit: '个', spec: '65W 白色' },
    { name: '充电器', quantity: 3, unit: '个', spec: '65W 白色' },
    { name: '充电器', quantity: 1, unit: '个', spec: '18W 白色' },
    { name: '充电器', quantity: 4, unit: '盒', spec: '65W 白色' },
  ]);
  const mergeView = reboot.snapshot(mergeScene).scene;
  const mergeList = filterList(mergeView, {});
  const candidates = Object.values(mergeList.merges);
  assert.equal(candidates.length, 1, '相同名称、规格、单位才提供合并');
  assert.equal(candidates[0].quantity, 5);
  assert.equal(candidates[0].merged, false);
  reboot.setMerge(LOCAL_OWNER, mergeScene, candidates[0].key, true);
  const merged = filterList(reboot.snapshot(mergeScene).scene, {});
  assert.equal(merged.merges[candidates[0].ids[0]].merged, true);
  assert.equal(Object.values(merged.visible).filter(Boolean).length, 3, '合并后隐藏重复行');
  reboot.setMerge(LOCAL_OWNER, mergeScene, candidates[0].key, false);
  assert.equal(filterList(reboot.snapshot(mergeScene).scene, {}).count, 4, '撤销合并恢复全部行');

  const flaggedScene = reboot.createLocalScene('旗标录入', [{ name: '花瓶', quantity: 2, fragile: true, valuable: true }]);
  const flaggedRow = reboot.snapshot(flaggedScene).scene.groups[0].rows[0];
  assert.equal(flaggedRow.fragile, true);
  assert.equal(flaggedRow.valuable, true);

  const second = reboot.createLocalScene('另一个搬家', [{ name: '杯子' }]);
  assert(reboot.snapshot(second).scene);
  const beforeRestoreSceneCount = reboot.snapshot().localSummary.scenes;
  const restored = reboot.localRestore(backup);
  assert.equal(restored.scenes, 1);
  assert.equal(reboot.snapshot().scene.id, sceneID);
  assert.equal(reboot.snapshot().restoreUndoAvailable, true);
  const unchanged = clone(storage.get('moving_v1:' + LOCAL_OWNER));
  const malformed = clone(backup);
  delete malformed.moving.scenes[sceneID].title;
  assert.throws(() => reboot.localRestore(malformed), /备份内容不完整/);
  assert.deepEqual(storage.get('moving_v1:' + LOCAL_OWNER), unchanged);
  const write = wx.setStorageSync;
  wx.setStorageSync = (key, value) => {
    if (key === 'moving_v1:' + LOCAL_OWNER) throw new Error('primary full');
    write(key, value);
  };
  assert.throws(() => reboot.localRestore(backup), /primary full/);
  wx.setStorageSync = write;
  assert.deepEqual(storage.get('moving_v1:' + LOCAL_OWNER), unchanged);
  const undone = createMoving(undefined, { local: true }).localUndoRestore();
  assert.throws(() => reboot.localUndoRestore(), /没有可撤销/);
  assert.equal(undone.scenes, beforeRestoreSceneCount, '恢复后可撤销一次');
  assert.equal(reboot.snapshot(second).scene.id, second);
  assert.equal(reboot.snapshot().restoreUndoAvailable, false);
  assert.deepEqual(storage.get('checklists'), [{ id: 'old', title: '普通清单', items: [{ title: '不要碰' }] }]);
  assert.deepEqual(storage.get('categories'), [{ id: 'default', title: '默认' }]);

  // A backup taken before the local commit keeps its ordered outbox and can
  // finish the same operation after a restart.
  let pending = reboot.snapshot(sceneID);
  const pendingRow = pending.scene.groups.flatMap(g => g.rows).find(r => r.title === '充电器');
  reboot.enqueue([{ id: pendingRow.id, patch: { damage_choice: 'later' } }], action(pending, 'done', 'row', pendingRow, { damage_choice: 'later' }));
  const queuedBackup = reboot.localBackup();
  assert.equal(queuedBackup.moving.queue.length, 1);
  // The validator rejects malformed records before overwriting storage.
  const beforeInvalid = clone([...storage]);
  const invalidMutations = [
    m => { m.entries = {}; }, m => { m.boxes = {}; }, m => { m.entries[pendingRow.id].box_id = null; },
    m => { m.entries[pendingRow.id].box = 'other'; }, m => { m.entries[pendingRow.id].quantity = 100001; },
    m => { m.entries[pendingRow.id].disposed_at = new Date().toISOString(); },
    m => { m.entries[pendingRow.id].decision = 'other'; }, m => { m.entries[pendingRow.id].scene_id = 'missing'; },
    m => { m.boxes[pendingRow.box_id].scene_id = second; }, m => { m.entries[pendingRow.id] = null; },
    m => { m.queue[0].context.scene = second; }, m => { m.queue[0].guard.rows[0].status = 'bad'; },
    m => { m.queue[0].patch = {}; }, m => { m.queue[0].patch.damage_choice = 'bad'; },
    m => { m.merges[second] = [null]; }, m => { m.queue[0].updated_at = 'bad'; },
  ];
  for (const select of [m => m.entries[pendingRow.id], m => m.scenes[sceneID], m => m.boxes[pendingRow.box_id],
    m => m.queue[0], m => m.queue[0].guard, m => m.queue[0].guard.rows[0], m => m.queue[0].context]) {
    for (const key of Object.keys(select(queuedBackup.moving))) {
      invalidMutations.push(m => { delete select(m)[key]; });
    }
  }
  for (const mutate of invalidMutations) {
    const invalid = clone(queuedBackup);
    mutate(invalid.moving);
    assert.throws(() => reboot.previewLocalRestore(invalid), /备份内容不完整/, String(mutate));
    assert.throws(() => reboot.localRestore(invalid), /备份内容不完整/);
    assert.deepEqual([...storage], beforeInvalid);
  }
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

  console.log('本机模式：创建、四阶段、重启、备份恢复、老数据隔离、写入失败和长箱号通过');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
