const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createMoving, LOCAL_OWNER } = require('../utils/moving');
const store = new Map();
let toast, modal, page, sheet, file, shared, clipboard;
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const event = dataset => ({ currentTarget: { dataset } });
const tick = () => new Promise(resolve => setImmediate(resolve));
const key = 'moving_v1:' + LOCAL_OWNER;
global.wx = {
  getStorageSync: name => clone(store.get(name)),
  setStorageSync: (name, value) => store.set(name, clone(value)),
  removeStorageSync: name => store.delete(name),
  showToast: ({ title }) => { toast = title; },
  showModal: options => { modal = options; },
  showActionSheet: options => { sheet = options; },
  env: { USER_DATA_PATH: '/sandbox' },
  getFileSystemManager: () => ({
    writeFile(options) { file = options; options.success(); },
    readFile(options) { assert.equal(options.filePath, '/chat/file.json'); options.success({ data: file.data }); },
  }),
  shareFileMessage(options) { shared = options; options.success(); },
  chooseMessageFile(options) {
    assert.equal(options.count, 1);
    assert.equal(options.type, 'file');
    assert.deepEqual(options.extension, ['json']);
    options.success({ tempFiles: [{ path: '/chat/file.json' }] });
  },
  setClipboardData({ data, success }) { clipboard = data; success(); },
  getClipboardData({ success }) { success({ data: clipboard }); },
};
const app = { moving: createMoving(undefined, { local: true }) };
global.getApp = () => app;
global.Page = spec => { page = spec; };
require('../pages/moving/moving');
page.setData = (patch, cb) => { Object.assign(page.data, patch); if (cb) cb(); };
page.visible = true;
page.onLoad({});
page.render();
const rows = () => page.data.layout.sections.flatMap(section => section.rows);
const verifyQueue = () => app.moving.previewLocalRestore(app.moving.localBackup());

async function run() {
  const template = fs.readFileSync(require.resolve('../pages/moving/moving.wxml'), 'utf8');
  for (const handler of ['exportBackup', 'restoreBackup', 'shareBackup', 'undoRestore', 'retryLocalInit',
    'confirmDraft', 'showBoxName', 'carryRemaining', 'undoDecision', 'copyBackup', 'restoreClipboardBackup']) {
    assert(template.includes(`bindtap="${handler}"`), handler);
  }
  assert.match(template, /class="backup-actions">\s*<button[^>]*bindtap="exportBackup"[^>]*>备份<\/button>\s*<button[^>]*bindtap="restoreBackup"[^>]*>恢复/);
  assert(template.includes('微信文件传输助手'));
  assert(template.includes('{{item.shortCode}}') && template.includes('data-code="{{item.code}}"'));
  assert(!template.includes('&#10;') && page.data.localItemsPlaceholder.includes('\n'));
  assert(template.includes("scene.phase === 'done' && !scene.finalized_at && !localMode"));
  assert(template.includes("localMode ? '请在下方选择去向。'"));
  assert(template.includes('{{!localMode && scene.finalized_at}}'));
  page.inputLocalTitle({ detail: { value: '第一份' } });
  const draft = '杯子 x3 易碎 贵重\n杯子 3个\n书\niPhone 15\n电线 x0\n花瓶 | 2 | 个 | 白色 | 书房 | 易碎\n杯子 2个';
  page.inputLocalItems({ detail: { value: draft } });
  page.createLocalScene();
  assert.equal(page.data.draftPreview.total, 13);
  assert.equal(page.data.scene, null);
  page.cancelDraft();
  assert.equal(page.data.draftItems, draft);
  assert.equal(app.moving.snapshot().scenes.length, 0);
  page.createLocalScene();
  page.confirmDraft();
  const first = page.selected;
  assert.deepEqual(rows().map(r => [r.title, r.quantity, r.unit]), [['杯子', 3, '件'], ['杯子', 3, '个'], ['书', 1, '件'],
    ['iPhone 15', 1, '件'], ['电线 x0', 1, '件'], ['花瓶', 2, '个'], ['杯子', 2, '个']]);
  assert.equal(rows()[5].specText, '白色');
  const legacy = clone(page.data.scene);
  legacy.groups[0].rows[5].distinction = '白色';
  const { boxLayout } = require('../pages/moving/layout');
  assert.equal(boxLayout(legacy, page.data.list).sections[0].rows[5].specText, '白色');
  page.toggleFilter(event({ key: 'fragile' }));
  assert.equal(rows().length, 2);
  page.toggleFilter(event({ key: 'valuable' }));
  assert.equal(rows().length, 1);
  page.clearFilters();
  const id = rows()[1].id;
  page.toggleMerge(event({ id }));
  assert.match(modal.content, /×5个/);
  assert.equal(rows().length, 7);
  modal.success({ confirm: true });
  assert.equal(rows().length, 6);
  page.toggleMerge(event({ id }));
  assert.equal(rows().length, 7);

  page.onRow(event({ id }));
  sheet.success({ tapIndex: 2 }); // discard, not part of bulk or undo
  await tick();
  page.carryRemaining();
  await tick();
  page.undoDecision();
  await tick();
  assert.equal(page.data.scene.completed, 1);
  assert.equal(store.get(key).entries[id].decision, 'discard');
  page.carryRemaining();
  await tick();
  page.advance();
  assert.match(page.data.panel.content, /还没有备份/);
  page.cancelPanel();
  page.advance();
  assert.doesNotMatch(page.data.panel.content, /还没有备份/);
  page.confirmPanel();
  verifyQueue();
  const brokenPhase = clone(app.moving.localBackup());
  brokenPhase.moving.queue[0].guard.rows.pop();
  assert.throws(() => app.moving.previewLocalRestore(brokenPhase), /缺少物品/);
  await tick();
  const code = '客厅玻璃杯及相机配件-请轻放-20270104';
  page.inputBox({ detail: { value: code } });
  for (const row of rows()) {
    page.onRow(event({ id: row.id }));
    verifyQueue();
    const brokenPack = clone(app.moving.localBackup());
    brokenPack.moving.queue[0].patch = { pack_status: 'packed', existing_box: 'B404' };
    assert.throws(() => app.moving.previewLocalRestore(brokenPack), /B404/);
    await tick();
  }
  assert(page.data.boxDisplay.endsWith('0104'));
  assert(page.data.layout.rail[0].shortCode.endsWith('0104'));
  page.showBoxName();
  assert.equal(modal.content, code);
  page.advance(); page.confirmPanel(); await tick();
  const damaged = rows()[0].id;
  page.quickCheck(event({ id: damaged, outcome: 'damaged' }));
  await tick();
  page.askBox(code); page.confirmPanel();
  verifyQueue();
  await tick();
  page.advance(); page.confirmPanel(); await tick();
  assert.equal(page.data.scene.report.undecidedDamage, 3);
  for (const [tapIndex, label] of ['已搬到新家，待维修', '留在原处', '稍后决定'].entries()) {
    page.chooseDamage(event({ id: damaged }));
    sheet.success({ tapIndex });
    verifyQueue();
    await tick();
    app.moving = createMoving(undefined, { local: true });
    page.render();
    assert.equal(page.data.scene.report.undecidedDamage, 0);
    assert.equal(rows().find(r => r.id === damaged).damageLabel, label);
  }

  page.exportBackup();
  assert(!shared, '转发需另一次点按');
  assert.equal(file.encoding, 'utf8');
  assert.equal(page.data.backupFile, file.filePath);
  page.shareBackup();
  assert.equal(shared.filePath, file.filePath);
  assert(page.data.localBackupAt);
  const goodFile = file.data;
  const second = app.moving.createLocalScene('第二份', Array.from({ length: 300 }, (_, i) => ({ name: '物品' + i })));
  page.selected = second; page.render();
  page.search({ detail: { value: '物品293' } });
  assert.equal(rows().length, 1);
  page.carryRemaining();
  assert(Buffer.byteLength(JSON.stringify(store.get(key))) < 1024 * 1024);
  assert.equal(verifyQueue().queued, 300);
  await tick();
  assert.equal(page.data.scene.completed, 300);
  page.undoDecision();
  assert.equal(verifyQueue().queued, 300);
  await tick();
  assert.equal(page.data.scene.completed, 0);
  assert.equal(page.data.decisionUndo, null);
  const before = clone(store.get(key));
  const bad = JSON.parse(goodFile);
  bad.moving.boxes = {};
  file.data = JSON.stringify(bad);
  page.restoreBackup();
  assert.equal(modal.showCancel, false);
  assert(modal.content.includes(code));
  assert(!modal.success, '坏文件不能进入覆盖确认');
  assert.deepEqual(store.get(key), before);
  file.data = goodFile;
  page.restoreBackup();
  assert.match(modal.content, /当前手机：2 份清单、313 件物品\n恢复后：1 份清单、13 件物品\n将消失的清单：第二份/);
  assert.doesNotMatch(modal.content, /同步/);
  modal.success({ confirm: false });
  assert.deepEqual(store.get(key), before);
  page.restoreBackup(); modal.success({ confirm: true }); await tick();
  assert.equal(page.selected, first);
  assert.deepEqual(app.moving.localBackup().moving, JSON.parse(goodFile).moving);
  page.undoRestore(); modal.success({ confirm: false });
  assert.deepEqual(app.moving.localBackup().moving, JSON.parse(goodFile).moving);
  page.undoRestore(); modal.success({ confirm: true }); await tick();
  assert.deepEqual(store.get(key), before);
  page.exportBackup();
  assert(Object.keys(JSON.parse(file.data).moving.entries).length > 300);
  const share = wx.shareFileMessage;
  wx.shareFileMessage = ({ fail }) => fail();
  page.shareBackup(); assert.match(toast, /转发失败/);
  wx.shareFileMessage = share;
  page.closeBackup();
  const manager = wx.getFileSystemManager;
  wx.getFileSystemManager = () => ({ writeFile: ({ fail }) => fail(), readFile: ({ fail }) => fail() });
  page.exportBackup(); assert.match(toast, /写入失败/);
  page.restoreBackup(); assert.match(toast, /读取备份文件失败/);
  wx.getFileSystemManager = manager;
  const read = wx.getClipboardData;
  wx.getClipboardData = ({ success }) => success({ data: clipboard.slice(0, -1) });
  page.copyBackup(); assert.match(toast, /不完整，请改用文件/);
  wx.getClipboardData = read;
  page.copyBackup(); assert.match(toast, /已复制/);
  page.restoreClipboardBackup(); assert.equal(modal.confirmText, '覆盖恢复');
  console.log('PASS 本机页面：录入、标记、合并、损坏去向、300 条取舍撤销、文件与剪贴板备份恢复');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
