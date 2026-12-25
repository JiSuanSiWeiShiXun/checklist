const assert = require('node:assert/strict');
const test = require('node:test');
let home;
global.Page = page => { home = page; };
global.getApp = () => ({ globalData: {} });
require('../pages/index/index');
function setup(data) {
  global.wx = {
    getStorageInfoSync: () => ({keys:Object.keys(data)}),
    getStorageSync: k => structuredClone(data[k]),
    setStorageSync: (k,v) => { data[k] = structuredClone(v); },
    removeStorageSync: k => { delete data[k]; }, showToast() {},
  };
  return { ...home, data: structuredClone(home.data), setData(fields) { Object.assign(this.data, fields); } };
}
for (const failure of ['read', 'quota', 'concurrent']) test('home preserves saved trees: ' + failure, () => {
  const original = [{ id: 'old', title: 'old', items: [{ id: 'child', title: 'child' }] }];
  const data = { checklists: structuredClone(original), categories: [{ id: 'default' }] };
  const page = setup(data);
  const read = wx.getStorageSync, write = wx.setStorageSync;
  if (failure === 'read') wx.getStorageSync = k => { if (k === 'checklists') throw Error('read'); return read(k); };
  if (failure === 'quota') wx.setStorageSync = (k,v) => { if (k === 'checklists' && JSON.stringify(v).length > JSON.stringify(original).length) throw Error('quota'); write(k,v); };
  try { page.onShow(); } catch (e) { assert.equal(e.message, failure); }
  wx.getStorageSync = read; wx.setStorageSync = write;
  if (failure === 'concurrent') {
    data.checklists[0].items[0].title = 'latest';
    data.checklists.push({ id: 'another', title: 'another' });
  }
  const create = () => { page.onCreateChecklist(); page.onNewTitleInput({ detail: {value:'new'} }); page.onConfirmCreate(); };
  create();
  if (failure !== 'concurrent') {
    assert.deepEqual(data.checklists, original);
    page.onShow(); create();
  } else {
    assert(data.checklists.some(c => c.id === 'another'));
    assert.equal(data.checklists.find(c => c.id === 'old').items[0].title,'latest');
  }
  assert(data.checklists.some(c => c.id === 'old'));
  assert(data.checklists.some(c => c.title === 'new'));
});

const item = (id, children = []) => ({ id, title: id, children });
const list = (...items) => ({ id: 'old', title: '清单', categoryId: 'default', items });
const event = id => ({ detail: { id }, currentTarget: { dataset: { id } } });
const confirm = options => options.success({ confirm: true });
const create = page => {
  page.onNewTitleInput({ detail: { value: '新清单' } });
  page.onConfirmCreate();
};

test('home locks all writes after a bad load, including a previous good snapshot', () => {
  const data = { checklists: [list(item('杯子'))] };
  const page = setup(data);
  page.onShow();
  data.checklists.push({ id: 'bad', items: [null] });
  const before = structuredClone(data.checklists);
  try { page.onShow(); } catch (_) { /* legacy progress calculation throws */ }
  page.onCreateChecklist();
  create(page);
  page._deleteChecklist('old');
  assert.deepEqual(data.checklists, before);
  assert.equal(page.data.showCreateDialog, false);
});

test('home appends a new list without rewriting a concurrently edited checklist', () => {
  const data = { checklists: [list(item('杯子'))] };
  const page = setup(data);
  page.onShow();
  page.onCreateChecklist();
  data.checklists[0].items[0].note = '保修';
  const before = structuredClone(data.checklists);
  create(page);
  assert.equal(page.data.checklists.find(c=>c.id==='old').items[0].note, '保修');
  assert.deepEqual(data.checklists[0], before[0]);
  assert.equal(data.checklists.length, 2);
});

test('duplicate checklist ids block migration and deletion', () => {
  const data = { checklists: [{ id: 'a', title: '账单' }, { id: 'a', title: '搬家' }, list()] };
  const before = structuredClone(data.checklists);
  const page = setup(data);
  let toast;
  wx.showToast = options => { toast = options.title; };
  wx.showModal = confirm;
  page.onShow();
  page.onDeleteChecklist(event('a'));
  assert.deepEqual(data.checklists, before);
  assert.match(toast, /重复/);
});

test('home swipe uses one open card and blocks accidental taps and long presses', () => {
  const page = setup({ checklists: [list(item('杯子')), { id: 'b', title: '第二张', pinned: true }] });
  page.onShow();
  let navigations = 0, menus = 0;
  wx.navigateTo = () => navigations++;
  wx.showActionSheet = () => menus++;
  const touch = (id, x, y) => ({ ...event(id), touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] });
  const swipe = (id, dx, dy = 0) => {
    page.onSwipeStart(touch(id, 200, 300));
    page.onSwipeMove(touch(id, 200 + dx, 300 + dy));
    page.onSwipeEnd(touch(id, 200 + dx, 300 + dy));
  };
  swipe('old', -39); assert.equal(page.data.swipeOpenId, '');
  page.onChecklistTap(event('old')); page.onCardLongPress(event('old'));
  assert.equal(navigations, 0); assert.equal(menus, 0);
  swipe('old', -40); assert.equal(page.data.swipeOpenId, 'old');
  swipe('b', -100); assert.equal(page.data.swipeOpenId, 'b');
  page.onSwipeStart(touch('old', 200, 300)); page.onChecklistTap(event('old'));
  assert.equal(page.data.swipeOpenId, ''); assert.equal(navigations, 0);
  page.onSwipeStart(touch('old', 200, 300)); page.onChecklistTap(event('old'));
  assert.equal(navigations, 1);
  swipe('old', -80, 120); assert.equal(page.data.swipeOpenId, '');
  swipe('old', -80);
  const set = page.setData; let updates = 0;
  page.setData = function(patch) { updates++; set.call(this, patch); };
  page.onPageScroll(); page.onPageScroll();
  swipe('old', 4, 120); swipe('b', -4, 120);
  page.onSwipeStart(touch('b', 200, 300)); page.onSwipeMove(touch('b', 200, 350)); page.onSwipeCancel();
  assert.equal(page.data.swipeOpenId, 'old'); assert.equal(updates, 0);
  swipe('old', 60); assert.equal(page.data.swipeOpenId, '');
  page.onSwipeStart(touch('old', 200, 300)); page.onSwipeMove(touch('old', 198, 330));
  page.onSwipeMove(touch('old', 100, 340)); page.onSwipeEnd(touch('old', 100, 340));
  assert.equal(page.data.swipeOpenId, '');
  page.onSwipeStart(touch('old', 200, 300)); page.onSwipeMove(touch('old', 184, 295));
  page.onSwipeMove(touch('old', 116, 450)); page.onPageScroll(); page.onSwipeEnd(touch('old', 116, 450));
  assert.equal(page.data.swipeOpenId, 'old');
  page.onCloseSwipe(); assert.equal(page.data.swipeOpenId, '');
  page.onSwipeStart(touch('old', 200, 300)); page.onCardLongPress(event('old')); assert.equal(menus, 1);
  swipe('old', -80); page.onSearchIconTap(); assert.equal(page.data.swipeOpenId, ''); page.onSearchCancel();
  swipe('old', -80); page.onTabTap(event('default')); assert.equal(page.data.swipeOpenId, '');
  swipe('old', -80); page.onEditToggle(); assert.equal(page.data.swipeOpenId, '');
  swipe('old', -80); assert.equal(page.data.swipeOpenId, '');
  page.onEditToggle(); swipe('old', -80); page.onHide(); assert.equal(page.data.swipeOpenId, '');
});

test('home touchcancel settles horizontal drags using the latest movement', t => {
  t.mock.method(Date, 'now', () => 10000);
  const page = setup({ checklists: [list(), { id: 'b', title: '第二张' }] });
  page.onShow();
  const touch = (id, clientX, clientY = 300) => ({ ...event(id), touches: [{ clientX, clientY }] });
  const cancel = (id, x, y = 300) => {
    page.onSwipeStart(touch(id, 200));
    page.onSwipeMove(touch(id, x, y));
    page.onSwipeCancel();
  };
  cancel('old', 170);
  assert.equal(page.data.swipeOpenId, '');
  page.onSwipeStart(touch('old', 200));
  page.onSwipeMove(touch('old', 180));
  page.onSwipeMove(touch('old', 140, 450));
  assert.equal(page.data.swipeDragX, -20);
  page.onSwipeCancel();
  assert.equal(page.data.swipeOpenId, 'old');
  assert.equal(page.data.swipeDragId, '');
  const set = page.setData; let updates = 0;
  page.setData = function(patch) { updates++; set.call(this, patch); };
  cancel('old', 200, 450); cancel('b', 200, 450); cancel('b', 198);
  assert.equal(page.data.swipeOpenId, 'old');
  assert.equal(updates, 0);
  cancel('old', 260);
  assert.equal(page.data.swipeOpenId, '');
});

test('home swipe stays on its checklist ID when cloud refresh reorders the cards', () => {
  const data = {checklists: [{ ...list(item('杯子')), sortAt: 2 }, { id: 'b', title: '第二张', sortAt: 1 }]};
  const page = setup(data); page.onShow();
  const touch = x => ({ ...event('old'), touches: [{ clientX: x, clientY: 100 }], changedTouches: [{ clientX: x, clientY: 100 }] });
  page.onSwipeStart(touch(200)); page.onSwipeMove(touch(100)); page.onSwipeEnd(touch(100));
  data.checklists[1].sortAt = 3; page.onCloud(true);
  assert.deepEqual(page.data.normalChecklists.map(c => c.id), ['b','old']);
  assert.equal(page.data.swipeOpenId, 'old');
  page.onDeleteChecklist(event(page.data.swipeOpenId)); page.onConfirmDelete();
  assert.deepEqual(data.checklists.map(c => c.id), ['b']);
});

test('home swipe and long press share leaf-count confirmation; missing list refreshes', () => {
  const title = '这是一个很长很长很长很长很长很长很长的清单名称';
  const data = { checklists: [{ ...list(item('杯子'), { ...item('空组'), isGroup: true }, item('分组', [item('书')])), title }, { id: 'b', title: '空清单' }] };
  const page = setup(data); page.onShow();
  const toasts = []; wx.showToast = o => toasts.push(o.title);
  page.onDeleteChecklist(event('old'));
  assert.deepEqual(page.data.deleteInfo, { title: require('../utils/share').truncate(title, 20), content: '里面有 2 件，删掉找不回来。', button: '删除' });
  assert.equal(data.checklists.length, 2);
  page.onCloseSheet(); assert.equal(page.data.deleteInfo, null);
  wx.showActionSheet = o => o.success({ tapIndex: 4 });
  page.onCardLongPress(event('b'));
  assert.equal(page.data.deleteInfo.content, '删掉找不回来。');
  data.checklists = data.checklists.filter(c => c.id !== 'b');
  page.onConfirmDelete();
  assert.equal(page.data.deleteInfo, null);
  assert.deepEqual(toasts, ['清单不存在了']);
  assert.deepEqual(page.data.checklists.map(c => c.id), ['old']);
  page.onDeleteChecklist(event('old')); page.onConfirmDelete();
  assert.equal(data.checklists.length, 0); assert.equal(page.data.deleteInfo, null);
});

let detail;
global.Page = page => { detail = page; };
require('../pages/detail/detail');
const { locate } = require('../pages/detail/items');
function moving(...items) {
  const data = { checklists: [{ ...list(...items), move: { tab: 'arrive', box: '箱', boxes: ['箱'] } }] };
  const homePage = setup(data);
  const page = { ...detail, data: structuredClone(detail.data), setData(patch) {
    for (const [path, value] of Object.entries(patch)) {
      const parts = path.split('.');
      const key = parts.pop();
      parts.reduce((target, k) => target[k], this.data)[key] = value;
    }
  } };
  wx.getSystemInfoSync = () => ({ statusBarHeight: 24 });
  wx.showToast = options => { data.toast = options.title; };
  wx.showModal = confirm;
  wx.pageScrollTo = () => {};
  page.onLoad({ id: 'old' });
  page.onShow();
  page.onMove();
  return { data, page, homePage, find: id => locate(data.checklists[0].items, id) };
}

test('a group vibrates once after saving, never on undo, reset or redundant select-all', () => {
  const { page, find } = moving(item('组', [item('甲'), item('乙')]));
  const calls = [];
  wx.vibrateShort = ({ type }) => calls.push([type, find('乙').node.checked]);
  page.onPause();
  page.onToggle(event('组'));
  page.onToggle(event('组'));
  assert.deepEqual(calls, [['light', true]]);
  for (const checked of [true, true, false]) page.onCheckAll({ currentTarget: { dataset: { checked } } });
  assert.equal(calls.length, 2);
});

test('packing and arrival each vibrate once, not when unchecked', () => {
  const { page } = moving(item('组', [item('甲'), item('乙')]));
  let calls = 0;
  wx.vibrateShort = () => calls++;
  page.onTab({ currentTarget: { dataset: { tab: 'pack' } } });
  page.onToggle(event('组'));
  page.onToggle(event('乙'));
  assert.equal(calls, 1);
  page.onTab({ currentTarget: { dataset: { tab: 'arrive' } } });
  page.onToggle(event('甲'));
  page.onToggle(event('甲'));
  assert.equal(calls, 2);
});

test('switching off vibration persists across reopening settings', () => {
  const { page, find } = moving(item('甲'));
  let mine, calls = 0;
  global.Page = definition => { mine = { ...definition, setData(fields) { Object.assign(this.data, fields); } }; };
  require('../pages/mine/mine');
  wx.vibrateShort = () => calls++;
  mine.onShow();
  assert.equal(mine.data.vibrateOnCheck, true);
  mine.onVibrationChange({ detail: { value: false } });
  mine.data = {};
  mine.onShow();
  assert.equal(mine.data.vibrateOnCheck, false);
  page.onToggle(event('甲'));
  assert.equal(find('甲').node.moveState, 'arrived');
  assert.equal(calls, 0);
});

test('failed saves stay silent and a vibration error cannot undo a check', () => {
  const { page, find, data } = moving(item('甲'));
  const save = wx.setStorageSync;
  let calls = 0;
  wx.vibrateShort = () => { calls++; throw Error('unsupported'); };
  wx.setStorageSync = () => { throw Error('quota'); };
  page.onToggle(event('甲'));
  assert.equal(calls, 0);
  wx.setStorageSync = save;
  data.toast = undefined;
  page.onToggle(event('甲'));
  assert.equal(calls, 1);
  assert.equal(data.toast, undefined);
  assert.equal(find('甲').node.moveState, 'arrived');
});

for (const duplicate of ['list', 'item']) test(`detail rechecks duplicate ${duplicate} ids before changing a row`, () => {
  const { data, page } = moving(item('杯子'), item('卧室', [item('台灯')]));
  if (duplicate === 'list') data.checklists.push(list());
  else data.checklists[0].items[1].children[0].id = '杯子';
  const before = structuredClone(data.checklists);
  page.onToggle(event('杯子'));
  assert.deepEqual(data.checklists, before);
  assert.match(data.toast, /重复/);
});

for (const progress of [
  { moveState: 'packed', box: '箱' }, { moveState: 'arrived' }, { moveState: 'broken', box: '箱' },
  { destination: '卖掉' }, { destination: '扔掉', moveState: 'handled' },
]) test(`paused add keeps ${progress.moveState || progress.destination} and notes`, () => {
  const { data, page, find } = moving(item('杯子'));
  page.onPause();
  page.onAddUnder(event('杯子'));
  page.onNewItemInput({ detail: { value: '杯盖' } });
  Object.assign(find('杯子').node, progress, { note: '保修' });
  const before = structuredClone(data.checklists);
  page.onAddItem();
  assert.deepEqual(data.checklists[0], before[0]);
  assert.equal(data.checklists.length, 2);
  const own = data.checklists[1];
  assert.equal(page.listId, own.id);
  assert.equal(own.items[0].children[0].title, '杯盖');
  assert.match(own.title, /另一台手机改的/);
});

const rooms = () => moving(...[['厨房', '杯子'], ['卧室', '台灯']].map(([room, id]) =>
  item(room, [{ ...item(id), moveState: 'arrived', checked: true }])));

test('regroup out and back in one panel keeps 2/2 and highlights only the actual group', () => {
  const { page, find, homePage } = rooms();
  page.onEditItem(event('杯子'));
  page.onRegroup(event('卧室'));
  assert.equal(find('杯子').parent.id, '卧室');
  assert.equal(page.data.editing.parentId, '卧室');
  assert.deepEqual([page.data.received, page.data.total], [2, 2]);
  homePage.onShow();
  assert.equal(homePage.data.checklists[0]._total, 2);
  assert(page.data.groups.some(g => g.id === '厨房'));
  page.onRegroup(event('厨房'));
  assert.equal(find('杯子').parent.id, '厨房');
  assert.equal(page.data.editing.parentId, '厨房');
  page.onRegroup(event('无效'));
  assert.equal(page.data.editing.parentId, '厨房');
  assert.equal(find('杯子').parent.id, '厨房');
});

test('deleting the last child leaves no missing item or empty group at finish', () => {
  const { page, find } = rooms();
  page.onEditItem(event('杯子'));
  page.onDeleteItem();
  page.onSummary();
  assert.deepEqual(page.data.summary.map(s => s.count), [1, 0, 0]);
  page.onFinish();
  assert(!find('厨房'));
  assert(find('台灯'));
});

test('replaying finish on a stale page does not write twice', () => {
  const { data, page } = rooms();
  const stale = page.list;
  page.onFinish();
  const before = structuredClone(data.checklists);
  page.list = stale;
  let writes = 0;
  const write = wx.setStorageSync;
  wx.setStorageSync = (k, v) => { writes++; write(k, v); };
  page.onFinish();
  assert.deepEqual(data.checklists, before);
  assert.equal(writes, 0);
});

test('a failed view build locks creation even when the raw tree is valid', () => {
  const data = { checklists: [list(item('杯子'))] };
  const page = setup(data);
  page.onShow();
  const before = structuredClone(data.checklists);
  page._computeProgress = () => { throw Error('render'); };
  page.onShow();
  page.onCreateChecklist();
  create(page);
  assert.deepEqual(data.checklists, before);
  assert.equal(page.data.showCreateDialog, false);
});

test('home edits fresh raw records and accepts the same item id in separate lists', () => {
  const data = { checklists: [list(item('杯子')), { ...list(item('杯子')), id: 'other' }] };
  const page = setup(data);
  page.onShow();
  page._reorderChecklists('normal', 0, 1);
  assert.deepEqual(data.checklists.map(c => c.id), ['other', 'old']);
  page._togglePin('old');
  page._moveToCategory('old', 'other-category');
  page.onEditChecklist(event('old'));
  page.onEditTitleInput({ detail: { value: '改名' } });
  page.onConfirmEdit();
  const changed = data.checklists.find(c => c.id === 'old');
  assert.equal(changed.pinned, true);
  assert.equal(changed.categoryId, 'other-category');
  assert.equal(changed.title, '改名');
  assert(!Object.keys(changed).some(k => k.startsWith('_')));
  assert.deepEqual(data.checklists[0], { ...list(item('杯子')), id: 'other' });
});

test('group identity survives reopening and empty subgroups do not affect parent checks', () => {
  const { page, find } = moving(item('家', [item('厨房', [item('杯子')]), { ...item('台灯'), checked: true }]));
  page.onEditItem(event('杯子'));
  page.onRegroup(event(''));
  page.onCloseSheet();
  page.onPause();
  page.onShow();
  assert.equal(find('家').node.checked, true);
  assert.equal(page.data.rows.find(row => row.id === '家').count, '1/1');
  page.onEditItem(event('杯子'));
  assert(page.data.groups.some(g => g.id === '厨房'));
  page.onRegroup(event('厨房'));
  assert.equal(find('杯子').parent.id, '厨房');
});

test('an older empty checklist opens without a storage rewrite', () => {
  const data = { checklists: [{ id: 'old', title: '清单' }] };
  setup(data);
  const page = { ...detail, listId: 'old', folded: [], data: {}, setData(patch) { Object.assign(this.data, patch); } };
  page.onShow();
  assert.deepEqual(page.data.rows, []);
  assert(!('items' in data.checklists[0]));
});

test('drag uses measured card positions and survives reopening without changing dates', () => {
  const data = { checklists: [{ ...list(), updatedAt: 10 }, { ...list(), id: 'new', updatedAt: 20 }] };
  const page = setup(data);
  page.onShow();
  page.createSelectorQuery = () => ({
    selectAll() { return this; }, boundingClientRect() {},
    exec(done) { done([[{ bottom: 220 }, { bottom: 340 }]]); },
  });
  page.onDragStart();
  page.onDragEnd({ currentTarget: { dataset: { id: 'new', section: 'normal', index: 0 } }, changedTouches: [{ clientY: 280 }] });
  page.onShow();
  assert.deepEqual(page.data.normalChecklists.map(c => [c.id, c.updatedAt]), [['old', 10], ['new', 20]]);
});

test('mobile CSV export never copies on cancel or without confirmation', () => {
  const exportFile = require('../utils/export-file');
  let share, ask, copied, removed;
  global.wx = {
    env: { USER_DATA_PATH: '/mock' }, getSystemInfoSync: () => ({ platform: 'android' }),
    getFileSystemManager: () => ({ writeFileSync() {}, unlinkSync(path) { removed = path; } }),
    shareFileMessage(opts) { share = opts; }, showModal(opts) { ask = opts; },
    setClipboardData(opts) { copied = opts.data; },
  };
  exportFile(list());
  share.fail({ errMsg: 'fail cancel' });
  share.complete();
  assert.equal(removed, share.filePath);
  assert(!ask && !copied);
  exportFile(list());
  share.fail({ errMsg: 'fail' });
  ask.success({ confirm: false });
  assert(!copied);
  ask.success({ confirm: true });
  assert.match(copied, /checklist_title/);
});
