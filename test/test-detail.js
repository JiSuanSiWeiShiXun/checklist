const assert = require('node:assert/strict');
const { exportChecklistToCSV, importCSVToChecklist } = require('../utils/csv');
const { locate } = require('../pages/detail/items');

// Exercise the detail page through its events, checking the persisted copy after each action.
const copy = value => JSON.parse(JSON.stringify(value));
const item = (id, children = []) => ({ id, title: id, checked: false, collapsed: false, indeterminate: false, children });
const old = {
  id: 'list', title: '我的东西', description: '旧清单', createdAt: 12, categoryId: 'other', pinned: true,
  items: [item('客厅', [item('显示器'), item('主机'), item('沙发')]), item('厨房', [item('杯子'), item('碗')]), item('台灯')],
};
old.items[0].children[0].checked = true;
old.items[0].indeterminate = true;
let stored = [copy(old), { id: 'other' }];
let toast, dialog, failWrite = false, page;
global.wx = {
  getSystemInfoSync: () => ({ statusBarHeight: 24 }), pageScrollTo() {},
  getStorageSync(key) { if (key === 'cloudEnabled' || key === 'cloudDeletes') return false; assert.equal(key, 'checklists'); return copy(stored); },
  setStorageSync(key, value) {
    assert.equal(key, 'checklists');
    if (failWrite) throw new Error('已满');
    stored = copy(value);
  },
  showToast(options) { toast = options.title; },
  showModal(options) { dialog = options; },
};
global.Page = definition => {
  page = { ...definition, setData(patch) {
    for (const [path, value] of Object.entries(patch)) {
      const parts = path.split('.');
      const key = parts.pop();
      parts.reduce((target, k) => target[k], this.data)[key] = value;
    }
  } };
};
require('../pages/detail/detail');
const open = () => { page.onLoad({ id: old.id }); page.onShow(); };
const node = id => locate(stored[0].items, id)?.node;
const row = id => page.data.rows.find(n => n.id === id);
const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const tap = id => ({ detail: { id } });
const toggle = id => page.onToggle(tap(id));
const tab = tab => page.onTab(event({ tab }));
const add = value => { page.onNewItemInput(event({}, value)); page.onAddItem(); };
const destination = (id, value) => {
  page.onEditItem({ detail: { id, destinationOnly: true } });
  page.onDestination(event({ value }));
};

open();
assert.deepEqual(stored[0], old);
assert.equal(row('客厅').count, '1/3');
toggle('客厅');
assert(node('客厅').checked && node('沙发').checked);
page.onCheckAll(event({ checked: false }));
assert(!node('客厅').checked && !node('显示器').checked);
toggle('显示器');
page.onCollapse(tap('客厅'));
assert(node('客厅').collapsed && !row('沙发'));
page.onAddUnder(tap('客厅'));
add(' A、 B , C，D\r\nE\nE 、 ');
const added = node('客厅').children.slice(3);
assert.deepEqual(added.map(n => n.title), ['A', 'B', 'C', 'D', 'E', 'E']);
assert.equal(new Set(added.map(n => n.id)).size, 6);
assert(row(added[0].id));
page.onCancelUnder();
page.onEditItem(tap(added[0].id));
assert.equal(dialog, undefined);
page.onItemInput(event({ field: 'title' }, '书桌'));
page.onItemInput(event({ field: 'note' }, '原备注'));
page.onRegroup(event({ id: '厨房' }));
assert.equal(node('厨房').children[2].title, '书桌');
assert.equal(node(added[0].id).note, '原备注');
page.onDeleteItem();
assert(!node(added[0].id));
assert.match(page.data.undoToast, /已删除/);
page.onUndoDelete();
assert(node(added[0].id));
page.onDeleteItem();
assert(!node(added[0].id));
page.onEditItem(tap('客厅'));
page.onRegroup(event({ id: '客厅' }));
assert.equal(node('客厅').children.length, 8);
assert.equal(stored[0].createdAt, 12);
assert.equal(stored[0].categoryId, 'other');
assert(stored[0].pinned);
assert.deepEqual(stored[1], { id: 'other' });
failWrite = true;
add('写不进去');
assert.match(toast, /存储失败/);
assert.equal(page.data.newItemTitle, '写不进去');
assert(!page.data.rows.some(n => n.title === '写不进去'));
failWrite = false;
console.log('PASS 旧数据、普通勾选、批量添加、改名、换组、删除确认、写入失败');

stored[0] = copy(old);
open();
page.onMove();
assert.equal(page.data.tab, 'sort');
assert.equal(row('主机').destination, '带走');
page.onAddUnder(tap('厨房'));
add('勺子');
const spoon = node('厨房').children[2].id;
assert.equal(row(spoon).destination, '带走');
destination('沙发', '卖掉');
toggle('沙发');
assert.equal(node('沙发').moveState, 'handled');
assert.equal(page.data.rows.at(-1).id, '沙发');
tab('pack');
toggle('显示器');
assert.equal(node('显示器').box, '单独搬');
page.onBoxInput(event({}, '客厅箱'));
page.onChooseBox(event({}));
toggle('客厅');
assert.equal(node('显示器').box, '单独搬');
assert.equal(node('主机').box, '客厅箱');
assert(!node('沙发').box && !row('沙发'));
add('线材');
assert.equal(toast, '已加入，原来的清单里也有了');
const cable = stored[0].items.at(-1).id;
assert.equal(node(cable).box, '客厅箱');
page.onPause();
assert.equal(page.data.tab, '');
assert(row('显示器').checked && !row('主机').checked);
toggle('主机');
open();
page.onMove();
assert.equal(page.data.tab, 'pack');
assert.equal(page.data.move.box, '客厅箱');
assert.equal(node('主机').moveState, 'packed');
tab('sort');
destination('主机', '送人');
assert(!node('主机').box && !node('主机').moveState);
destination('主机', '带走');
tab('arrive');
toggle('主机');
assert.equal(node('主机').moveState, 'arrived');
toggle('主机');
assert(!node('主机').moveState && !node('主机').box);
toggle('显示器');
page.onCondition(tap('显示器'));
assert.equal(node('显示器').moveState, 'broken');
toggle('显示器');
assert.equal(node('显示器').moveState, 'packed');
toggle('显示器');
tab('pack');
toggle('显示器');
assert(!node('显示器').moveState && !node('显示器').box);
toggle('厨房');
tab('arrive');
add('纸巾');
assert.equal(toast, '已加入，原来的清单里也有了');
assert.equal(stored[0].items.at(-1).moveState, 'arrived');
toggle('显示器');
toggle('杯子');
page.onCondition(tap('杯子'));
page.onCondition(tap('杯子'));
assert.equal(node('杯子').moveState, 'arrived');
page.onCondition(tap('杯子'));
console.log('PASS 去向、同组分箱、三处添加、暂停恢复、未装直达、取消到达和退箱');

tab('sort');
destination('台灯', '扔掉');
for (const id of ['杯子', '主机', '台灯']) {
  page.onEditItem(tap(id));
  page.onItemInput(event({ field: 'note' }, '旧备注'));
  page.onCloseSheet();
}
tab('arrive');
page.onSummary();
assert.deepEqual(page.data.summary.map(s => [s.count, s.names]), [
  [3, '显示器、杯子、纸巾'], [1, '杯子'], [4, '主机、碗、勺子、线材'],
]);
page.onCloseSheet();
assert(stored[0].move);
page.onSummary();
page.onFinish();
assert.equal(page.data.tab, '');
assert(!node('沙发'));
assert.equal(node('杯子').note, '旧备注；搬家时坏了');
assert.equal(node('台灯').note, '旧备注；搬家时没处理完');
assert.equal(node('主机').note, '旧备注；搬家后没找到');
assert.equal(node('碗').note, '搬家后没找到');
assert.equal(node('显示器').note, undefined);
assert(node('主机').checked && node('显示器').checked && !node('杯子').checked);
assert(!/"(move|moveState|box|destination)":/.test(JSON.stringify(stored[0])));
assert.deepEqual(node('厨房').children.map(n => n.title), ['杯子', '碗', '勺子']);
const csv = exportChecklistToCSV(stored[0]);
assert.equal(exportChecklistToCSV(importCSVToChecklist(csv)), csv);
const legacy = 'type,indent,title,checked,createdAt,updatedAt,categoryId,pinned,collapsed,indeterminate\nchecklist_title,0,清单,,,,,,,,\nitem,0,组,false,,,,,,\nitem,1,物件,true,,,,,,';
assert(importCSVToChecklist(legacy).items[0].children[0].checked);
console.log('PASS 搬完小结、备注追加、清理状态、普通勾选独立、原格式 CSV 往返');

// Finishing a move must not turn a cleared nested group into a new missing item.
stored[0] = { ...copy(old), items: [item('外层', [item('内层', [item('纸箱')])])] };
open();
page.onMove();
page.onEditItem(tap('外层'));
assert.deepEqual(page.data.groups.map(g => g.id), ['']);
page.onRegroup(event({ id: '内层' }));
assert.equal(node('外层').children[0].id, '内层');
destination('纸箱', '扔掉');
toggle('纸箱');
toggle('纸箱');
assert(!node('纸箱').moveState);
toggle('纸箱');
tab('arrive');
page.onSummary();
assert.deepEqual(page.data.summary.map(s => s.count), [0, 0, 0]);
page.onFinish();
assert.deepEqual(stored[0].items, []);
console.log('PASS 深层分组防止循环，处理完不留空分组');

// Confirm uses the final IME value and keeps the target/focus for repeated entry.
stored[0] = copy(old);
open();
page.onAddUnder(tap('客厅'));
for (const title of ['桌子', '柜子', '椅子', '凳子', '茶几']) {
  page.onNewItemInput(event({}, '拼音中间值'));
  page.onAddItem({ type: 'confirm', detail: { value: title } });
  assert.equal(node('客厅').children.at(-1).title, title);
  assert.equal(page.data.newItemTitle, '');
  assert.equal(page.data.focusInput, true);
  assert.equal(page.data.addUnder.id, '客厅');
}
page.onBlur();
assert.equal(page.data.focusInput, false);
console.log('PASS 连续确认五次，保存最终输入并留在原组');

// Deletion uses the same persisted write path for direct rows, groups and undo.
const deleteFixture = () => ({ id: 'delete-list', title: '删除测试', description: '', items: [
  item('one'),
  { id: 'empty', title: '空组', isGroup: true, children: [], collapsed: false },
  { id: 'group', title: '组', children: [
    { id: 'nested', title: '内组', children: [item('a'), item('b')] },
    item('c'),
  ], collapsed: false },
  item('after'),
] });
const resetDelete = () => { page.onHide(); page.onCloseSheet(); stored = [deleteFixture()]; page.onLoad({ id: 'delete-list' }); page.onShow(); };
resetDelete();
page.onSwipeOpen(tap('group'));
assert.equal(row('group').swipeX, -80); assert.equal(row('after').swipeX, 0);
page.onSwipeOpen(tap('after'));
assert.equal(row('group').swipeX, 0); assert.equal(row('after').swipeX, -80);
page.onPageScroll(); assert.equal(row('after').swipeX, -80);
page.onSwipeDelete(tap('one')); assert(!node('one')); page.onUndoDelete(); assert(node('one'));

resetDelete();
page.onEditItem(tap('one')); page.onDeleteItem();
assert(!node('one')); assert.match(page.data.undoToast, /已删除/);
page.onUndoDelete(); assert(node('one'));
page.onEditItem(tap('empty')); page.onDeleteItem();
assert(!node('empty')); page.onUndoDelete(); assert(node('empty'));
page.onEditItem(tap('group')); page.onDeleteItem();
assert.equal(page.data.sheet, 'deleteConfirm');
assert.equal(page.data.deleteInfo.title, '组');
assert.match(page.data.deleteInfo.content, /里面的 3 件、1 个小组会一起删掉：a、b、c。/);
page.onConfirmDelete(); assert(!node('group')); page.onUndoDelete();
assert.deepEqual(node('group').children.map(n => n.id), ['nested', 'c']);

resetDelete();
page.onEditItem(tap('one')); page.onDeleteItem();
page.onEditItem(tap('after')); page.onItemInput(event({ field: 'note' }, '保留这项'));
page.onUndoDelete(); assert.equal(node('after').note, '保留这项'); assert(!node('one'));

resetDelete();
page.onEditItem(tap('one')); page.onDeleteItem();
stored[0].description = '同步来的说明'; page.onShow();
page.onUndoDelete(); assert.equal(stored[0].description, '同步来的说明'); assert(node('one'));

resetDelete();
page.onSwipeDelete(tap('one'));
page.onSwipeDelete(tap('after'));
assert(!node('one')); assert(!node('after')); page.onUndoDelete();
assert(!node('one')); assert(node('after'));

resetDelete();
page.onEditItem(tap('a')); page.onDeleteItem();
stored[0].items = stored[0].items.filter(n => n.id !== 'group'); page.onShow();
page.onUndoDelete(); assert(node('a')); assert.equal(stored[0].items[0].id, 'a');

resetDelete();
page.onEditItem(tap('one')); page.onDeleteItem(); page.onUnload(); page.onUndoDelete();
assert(!node('one'));
console.log('PASS 单件、空组、多层计数、撤销位置与并发改动保护');

// The confirmation is refreshed from storage before a changed count can be deleted.
resetDelete();
page.onSwipeDelete(tap('a')); page.onSwipeDelete(tap('group'));
assert.equal(page.data.undoToast, ''); assert.equal(page.data.deleteInfo.count, 2);
page.onUndoDelete(); assert(!node('a'));
node('group').children.push(item('remote'));
page.onConfirmDelete(); assert(node('group')); assert.equal(page.data.deleteInfo.count, 3);
page.onConfirmDelete(); assert(!node('group')); page.onUndoDelete(); assert(node('remote'));

// Every panel and moving transition retires the preceding undo.
for (const open of [p => p.onMore(), p => p.onEditItem(tap('after')), p => p.onEditChecklist(),
  p => p.onSummary(), p => p.onBoxes(), p => p.onSend(), p => p.onMove()]) {
  resetDelete(); page.onSwipeDelete(tap('one')); open(page);
  assert.equal(page.data.undoToast, ''); page.onUndoDelete(); assert(!node('one'));
  page.onCloseEditDialog(); page.closeAccount();
}
resetDelete(); page.onMove(); tab('arrive');
page.onEditItem(tap('one')); page.onDeleteItem(); page.onFinish(); page.onUndoDelete();
assert(!node('one')); page.onMove(); tab('pack');
resetDelete(); page.onSwipeDelete(tap('one')); page.onHide(); page.onUndoDelete(); assert(!node('one'));
resetDelete(); page.onSwipeDelete(tap('one')); page.onToggle(tap('after')); page.onUndoDelete(); assert(!node('one'));
resetDelete(); page.onMove(); tab('arrive'); page.onEditItem(tap('one')); page.onDeleteItem(); tab('pack');
page.onUndoDelete(); assert(!node('one'));

// Horizontal direction stays locked; vertical touches preserve an open row.
let component;
global.Component = definition => { component = definition; };
require('../components/tree-item/tree-item');
resetDelete();
const events = [];
let rowUpdates = 0;
const makeComponent = id => ({ ...component.methods, data: { node: { id }, swipeX: 0 },
  setData(patch) { rowUpdates++; Object.assign(this.data, patch); },
  triggerEvent(name, detail) {
    events.push(name);
    if (name === 'swipeopen') page.onSwipeOpen({ detail });
    if (name === 'swipeclose') page.onSwipeClose();
    if (name === 'toggle') page.onToggle({ detail });
    if (name === 'edit') page.onEditItem({ detail });
    if (name === 'delete') page.onSwipeDelete({ detail });
  } });
const rowComponent = makeComponent('one'), groupComponent = makeComponent('group');
const touch = (clientX, clientY) => ({ touches: [{ clientX, clientY }] });
const end = (clientX, clientY) => ({ changedTouches: [{ clientX, clientY }] });
// Cancellation settles the latest horizontal movement, even inside the update throttle.
const originalNow = Date.now;
try {
  Date.now = () => 10000;
  rowComponent.onSwipeStart(touch(200,550)); rowComponent.onSwipeMove(touch(170,550)); rowComponent.onSwipeCancel();
  assert.equal(row('one').swipeX, 0); assert.equal(rowComponent.data.dragging, false);
  rowComponent.onSwipeStart(touch(200,550)); rowComponent.onSwipeMove(touch(180,550));
  rowComponent.onSwipeMove(touch(140,680)); assert.equal(rowComponent.data.dragX, -20);
  rowComponent.onSwipeCancel();
  assert.equal(row('one').swipeX, -80); assert.equal(rowComponent.data.dragging, false);
  rowComponent.data.swipeX = -80;
  const updatesBeforeCancel = rowUpdates, eventsBeforeCancel = events.length;
  for (const c of [rowComponent, groupComponent]) {
    c.onSwipeStart(touch(200,550)); c.onSwipeMove(touch(200,680)); c.onSwipeCancel();
    c.onSwipeStart(touch(200,550)); c.onSwipeMove(touch(198,550)); c.onSwipeCancel();
  }
  assert.equal(row('one').swipeX, -80);
  assert.equal(rowUpdates, updatesBeforeCancel); assert.equal(events.length, eventsBeforeCancel);
  rowComponent.onSwipeStart(touch(200,550)); rowComponent.onSwipeMove(touch(260,550)); rowComponent.onSwipeCancel();
  assert.equal(row('one').swipeX, 0); rowComponent.data.swipeX = 0;
} finally { Date.now = originalNow; }
rowComponent.onSwipeStart(touch(200, 550)); rowComponent.onSwipeMove(touch(186, 545));
rowComponent.onSwipeMove(touch(156, 270)); page.onPageScroll(); rowComponent.onSwipeEnd(end(156,270));
assert.equal(row('one').swipeX, -80);
rowComponent.data.swipeX = -80;
const updates = rowUpdates;
for (const c of [rowComponent, groupComponent]) {
  c.onSwipeStart(touch(200, 550)); c.onSwipeMove(touch(192, 270)); c.onSwipeEnd(end(192,270));
  c.onSwipeStart(touch(200, 550)); c.onSwipeMove(touch(200, 270)); c.onSwipeCancel();
}
page.onPageScroll(); assert.equal(row('one').swipeX, -80); assert.equal(rowUpdates, updates);
rowComponent.onSwipeStart(touch(200,550)); rowComponent.onSwipeMove(touch(260,540)); rowComponent.onSwipeEnd(end(260,540));
assert.equal(row('one').swipeX, 0); rowComponent.data.swipeX = 0;
groupComponent.onSwipeStart(touch(200,550)); groupComponent.onSwipeMove(touch(120,430)); groupComponent.onSwipeEnd(end(120,430));
assert.equal(row('group').swipeX, 0);
groupComponent.onSwipeStart(touch(200,550)); groupComponent.onSwipeMove(touch(198,520));
groupComponent.onSwipeMove(touch(100,510)); groupComponent.onSwipeEnd(end(100,510));
assert.equal(row('group').swipeX, 0);
rowComponent.onSwipeStart(touch(200, 550)); rowComponent.onSwipeMove(touch(100, 548));
rowComponent.onSwipeEnd(end(100,270)); assert.equal(row('one').swipeX, -80);
groupComponent.onSwipeStart(touch(200,550)); groupComponent.onSwipeMove(touch(100,548)); groupComponent.onSwipeEnd(end(100,548));
assert.equal(row('one').swipeX, 0); assert.equal(row('group').swipeX, -80);
page.onMore(); assert.equal(row('group').swipeX, 0); page.onCloseSheet();
rowComponent.onSwipeStart(touch(200,550)); rowComponent.onTap({currentTarget:{dataset:{action:'toggle'}}});
assert(node('one').checked);
rowComponent.onSwipeStart(touch(200,550)); rowComponent.onEdit(); assert.equal(page.data.sheet, 'item'); page.onCloseSheet();
page.onSwipeOpen(tap('group')); page.onPageTap(); assert.equal(row('group').swipeX,0);
page.onSwipeOpen(tap('group')); page.onMove(); assert.equal(row('group').swipeX,0); page.onPause();
page.onSwipeOpen(tap('group')); page.onHide(); assert.equal(row('group').swipeX,0);
page.onSwipeOpen(tap('group'));
stored[0].items.reverse(); page.onShow(); assert.equal(row('group').swipeX,-80);
groupComponent.onSwipeDelete(); page.onConfirmDelete(); assert(!node('group')); assert(node('one'));
page.onHide();
console.log('PASS 分组重新确认、弹窗作废撤销、搬家切换及斜向滚动');

// Page styles are scoped in WeChat; the friend page needs its own description rule.
const friendStyle = require('node:fs').readFileSync(require('node:path').join(__dirname, '../pages/friend/friend.wxss'), 'utf8');
const desc = friendStyle.match(/\.detail-desc\s*\{([^}]+)\}/)[1];
assert.match(desc, /padding:\s*12px 16px 6px/);
assert.match(desc, /word-break:\s*break-all/);
assert.match(desc, /color:\s*#666/);
