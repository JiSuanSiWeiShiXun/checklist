const assert = require('node:assert/strict');
const { createMoving } = require('../utils/moving');
const { boxLayout } = require('../pages/moving/layout');
const storage = new Map();
let modal, sheet, message;
global.wx = {
  getStorageInfoSync: () => ({ keys: [...storage.keys()] }),
  getStorageSync: key => structuredClone(storage.get(key)),
  setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
  removeStorageSync: key => storage.delete(key),
  showToast: ({ title }) => { message = title; },
  showModal: options => { modal = options; },
  showActionSheet: options => { sheet = options; },
};
const tap = dataset => ({ currentTarget: { dataset } });
const input = value => ({ detail: { value } });
const cache = () => storage.get('moving_v1:alice');
const turn = () => new Promise(resolve => setImmediate(resolve));
function open(moving, app = { moving }) {
  let screen;
  global.getApp = () => app;
  global.Page = def => { screen = { ...def, visible: true, setData(v) { Object.assign(this.data, v); } }; };
  delete require.cache[require.resolve('../pages/moving/moving')];
  require('../pages/moving/moving');
  screen.onLoad({});
  screen.render();
  return screen;
}
function seed(count = 60, phase = 'packing') {
  storage.clear();
  modal = sheet = message = null;
  storage.set('moving_owner_v1', 'alice');
  const scene = { id: 's', title: '搬家', phase, version: 1 };
  const boxes = {};
  for (let i = 1; i <= 8; i++) boxes[i] = { scene_id: 's', code: 'A0' + i, target_room: '房间' + i };
  boxes.other = { scene_id: 'other', code: '别的场景' };
  const entries = {};
  for (let i = 1; i <= count; i++) {
    entries[i] = { id: String(i), scene_id: 's', version: 1, title: '物品' + i, quantity: 1,
      decision: 'keep', pack_status: 'pending', unpack_status: 'pending' };
  }
  storage.set('moving_v1:alice', { format: 2, scenes: { s: scene }, entries, boxes, queue: [], cursor: '1' });
}
function boxLabelStyles() {
  const read = file => require('node:fs').readFileSync(require.resolve('../pages/moving/' + file), 'utf8');
  const css = read('moving.wxss');
  const wxml = read('moving.wxml');
  assert.equal(JSON.parse(read('moving.json')).navigationBarBackgroundColor, '#FFD21F');
  assert.match(css, /^\.moving\s*\{[^}]*--mark: #FFD21F/);
  assert.match(css, /\.rail \{ width: 88px/);
  assert.match(css, /\.slot \{[^}]*height: 64px/);
  assert.match(css, /\.tri > view \{[^}]*min-height: 46px/);
  assert.match(css, /\.panel \{ position: absolute; bottom: 0/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(wxml, /等待联网确认/);
  assert.match(wxml, /bindlongpress="longRow"/);
  assert.equal((wxml.match(/bindtap="quickCheck"/g) || []).length, 3);
  const colors = Object.fromEntries([...css.matchAll(/--([a-z0-9-]+): #([A-F0-9]{6});/g)].map(([, key, hex]) => {
    const linear = hex.match(/../g).map(x => parseInt(x, 16) / 255).map(c =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return [key, linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722];
  }));
  for (const light of ['bg', 'section', 'rail', 'mark']) {
    for (const dark of ['ink', 'ink-2', 'bad']) {
      assert((colors[light] + 0.05) / (colors[dark] + 0.05) >= 4.5, `${dark} on ${light}`);
    }
  }
}
function boxCountLabels() {
  const scene = { phase: 'packing', boxList: [{ code: 'A01', room: '书房' }], groups: [{ code: 'A01', key: 'box:A01', title: 'A01', pending: 5, rows: [
    { id: '1', quantity: 3, unit: '件', pending: true, pack_status: 'packed' },
    { id: '2', quantity: 2, unit: '盒', pending: true, pack_status: 'packed' },
  ] }] };
  const list = { visible: { 1: true, 2: true } };
  const rail = boxLayout(scene, list, 'A01').rail[0];
  assert.equal(rail.countLabel, '3 件、2 盒（2 条记录）');
  assert.equal(rail.piecesLabel, '3 件、2 盒');
}

function movingTemplateContracts() {
  const wxml = require('node:fs').readFileSync(require.resolve('../pages/moving/moving.wxml'), 'utf8');
  const contracts = [
    ['phase remains visible', /class="stage"[^>]*>\{\{scene\.phaseName\}\}/],
    ['completion counts', /拆箱已核对 \{\{scene\.report\.checked\}\}\/\{\{scene\.report\.packed\}\}/],
    ['completion breakdown', /待处理 \{\{scene\.report\.outstanding\}\} · 损坏 \{\{scene\.report\.damaged\}\} · 丢失 \{\{scene\.report\.missing\}\}/],
    ['writeback breakdown', /写回结果：\{\{scene\.report\.writebackWritten\}\} 件已写回 · \{\{scene\.report\.writebackSkipped\}\} 件未写回/],
    ['damage destination action', /(?:bind|catch)tap="chooseDamage"/],
    ['disposal action', /(?:bind|catch)tap="dispose"/],
    ['conflict local value', /本机<view>\{\{conflict\.localText\}\}<\/view>/],
    ['conflict server value', /服务器<view>\{\{conflict\.serverText\}\}<\/view>/],
    ['conflict list name', /\{\{blockedTitle\}\}/],
    ['pending phase list name', /class="scene-title"[^>]*>「\{\{awaitingPhase\.title\}\}」/],
    ['box recovery action', /bindtap="reselectBox"/],
    ['offline confirmation banner', /等待联网确认/],
    ['box unit count', /\{\{item\.countLabel\}\}/],
  ];
  const check = source => {
    for (const [name, pattern] of contracts) assert.match(source, pattern, `moving.wxml contract missing: ${name}`);
  };
  check(wxml);
  // Each critical binding is guarded independently so a template-only deletion
  // cannot be hidden by view-model tests.
  for (const [name, pattern] of contracts) {
    const mutated = wxml.replace(pattern, '');
    assert.notEqual(mutated, wxml, `contract pattern did not match: ${name}`);
    assert.throws(() => check(mutated), /moving\.wxml contract missing/, `deleting ${name} must fail`);
  }
}

async function packingLayout() {
  for (const count of [60, 300]) {
    seed(count);
    const code = 'Z' + '箱'.repeat(23);
    for (let i = 9; i <= 12; i++) cache().boxes[i] = {
      scene_id: 's', code: i === 12 ? code : 'A' + i, target_room: '卧室衣帽间',
    };
    for (const row of Object.values(cache().entries)) {
      row.room = Number(row.id) % 2 ? '书房' : '卧室';
      row.title += '超长物品名'.repeat(12);
    }
    cache().entries[1].fragile = cache().entries[2].fragile = cache().entries[2].valuable = true;
    let title;
    wx.setNavigationBarTitle = opts => { title = opts.title; };
    const page = open(createMoving());
    delete wx.setNavigationBarTitle;
    const layout = () => page.data.layout;
    assert.equal(title, '搬家 · 打包');
    assert.deepEqual(layout().sections.map(s => [s.title, s.rows.length]), [['书房', count / 2], ['卧室', count / 2]]);
    assert(Buffer.byteLength(JSON.stringify(page.data)) < 1024 * 1024);
    assert.equal(layout().rail.length, 12);
    assert(layout().rail.every(b => !b.total));
    page.onRow(tap({ id: '1' }));
    assert(page.data.needBox && page.data.pulse);
    assert.equal(cache().queue.length, 0);
    page.createSelectorQuery = () => ({ select: () => ({ boundingClientRect: cb => ({ exec: () => cb({ height: 320 }) }) }) });
    page.chooseBox(tap({ code }));
    assert.equal(page.data.railTop, 64 * layout().rail.indexOf(layout().current) + 32 - 160);
    assert(layout().current.compact);
    assert.equal(layout().current.roomShort, '卧室衣');
    assert.equal(layout().current.room, '卧室衣帽间');
    for (const key of ['fragile', 'valuable']) page.toggleFilter(tap({ key }));
    assert.equal(page.data.list.count, 1);
    page.onRow(tap({ id: '2' }));
    assert.equal(cache().queue[0].patch.existing_box, code);
    assert.equal(layout().current.total, 1);
    page.clearFilters();
    page.longRow(tap({ id: '1' }));
    assert.equal(page.data.panel.title, cache().entries[1].title);
    assert.equal(page.data.panel.confirmText, '随身带');
    page.confirmPanel();
    assert.equal(cache().queue[1].patch.pack_status, 'skipped');
    assert(!page.data.undo);
    assert.deepEqual(layout().stats.map(s => s.count), [1, 1, count - 2]);
    page.onRow(tap({ id: '2' }));
    sheet.success({ tapIndex: sheet.itemList.indexOf('装入别的箱') });
    assert.equal(page.data.panel.choices.length, 11);
    page.moveToBox(tap({ code: 'A01' }));
    assert.equal(cache().queue[2].patch.existing_box, 'A01');
    page.undoPack();
    assert.equal(cache().queue[3].patch.existing_box, code);
    page.newBox();
    page.keyboardChanged({ detail: { height: 278 } });
    assert.equal(page.data.keyboard, 278);
    page.cancelPanel();
    assert.equal(page.data.keyboard, 0);
    page.onUnload();
  }
}
async function unpackingLayout() {
  seed(6, 'unpacking');
  for (const row of Object.values(cache().entries)) {
    Object.assign(row, { pack_status: 'packed', box_id: row.id === '1' ? '1' : '2' });
  }
  const page = open(createMoving());
  const layout = () => page.data.layout;
  assert.equal(page.data.box, 'A01');
  assert.equal(layout().sections[0].rows.length, 1);
  page.chooseBox(tap({ code: 'A02' }));
  for (const [i, outcome] of ['ok', 'damaged', 'missing'].entries()) {
    page.quickCheck(tap({ id: String(i + 2), outcome }));
  }
  page.quickCheck(tap({ id: '3', outcome: 'ok' }));
  page.quickCheck(tap({ id: '1', outcome: 'ok' })); // delayed tap from the previous box
  assert.equal(cache().queue.length, 3);
  assert.equal(layout().current.exceptions, 2);
  assert.deepEqual(layout().sections.map(s => [s.key, s.rows.length]), [['todo', 2], ['review', 3]]);
  page.toggleFilter(tap({ key: 'fragile' }));
  assert.equal(layout().sections.length, 0);
  page.checkAll(tap({ code: 'A02' }));
  assert.match(page.data.panel.content, /隐藏.*A02.*2 件/);
  page.cancelPanel();
  assert.equal(cache().queue.length, 3);
  page.checkAll(tap({ code: 'A02' }));
  page.confirmPanel();
  assert.equal(layout().current.exceptions, 2);
  assert.equal(layout().current.checked, 5);
  assert.equal(layout().rail[0].pending, 1);
  page.clearFilters();
  assert.equal(layout().sections[0].key, 'review');
  page.onUnload();
}
async function boxes() {
  seed();
  cache().entries[60].quantity = 12;
  const literal = '\uFEFFA01';
  cache().boxes[2].code = literal;
  const page = open(createMoving());
  const list = () => page.data.scene.boxList;
  assert.equal(list().length, 8);
  assert(list().every(b => b.count === 0 && b.room));
  page.chooseBox(tap({ code: literal }));
  page.onRow(tap({ id: '60' }));
  assert.equal(cache().queue[0].patch.existing_box, literal);
  assert.equal(list().find(b => b.code === literal).count, 12);
  page.newBox();
  page.editDraft(input(' A01 '));
  page.confirmPanel();
  assert.match(message, /已存在/);
  page.newBox();
  page.editDraft(input(' B09 '));
  page.confirmPanel();
  page.onRow(tap({ id: '60' }));
  sheet.success({ tapIndex: 0 });
  assert.equal(cache().queue[1].patch.box, 'B09');
  assert.equal(list().find(b => b.code === literal).count, 0);
  assert.equal(list().length, 9);
  page.onUnload();
}
async function emptyOfflineBox() {
  seed(2);
  const page = open(createMoving());
  page.inputBox(input('A09'));
  page.onRow(tap({ id: '1' }));
  page.undoPack();
  assert.equal(page.data.scene.boxList.find(b => b.code === 'A09').count, 0);
  page.onUnload();
  const next = open(createMoving());
  assert.equal(next.data.scene.boxList.find(b => b.code === 'A09').count, 0);
  next.chooseBox(tap({ code: 'A09' }));
  next.onRow(tap({ id: '2' }));
  assert.equal(cache().queue[2].patch.existing_box, 'A09');
  assert.equal(next.data.scene.boxList.find(b => b.code === 'A09').count, 1);
  next.onUnload();
}
async function undoPack() {
  seed(300);
  const page = open(createMoving());
  const row = tap({ id: '300' });
  page.chooseBox(tap({ code: 'A01' }));
  assert.equal(page.data.layout.current.code, 'A01');
  page.onRow(row);
  assert.equal(page.data.undo.title, '物品300');
  assert.equal(page.data.queued, 1);
  page.chooseBox(tap({ code: 'A02' }));
  page.undoPack();
  assert.equal(cache().queue[1].patch.pack_status, 'pending');
  assert.equal(page.data.scene.completed, 0);
  assert(!page.data.undo);
  page.onRow(row);
  page.chooseBox(tap({ code: 'A03' }));
  page.onRow(row);
  sheet.success({ tapIndex: 0 });
  page.undoPack();
  assert.equal(cache().queue[4].patch.existing_box, 'A02');
  assert(!page.data.undo);
  page.onRow(tap({ id: '1' }));
  cache().entries[1].version++;
  page.undoPack();
  assert.match(message, /进度已变化/);
  assert.equal(cache().queue.length, 6);
  page.onUnload();
  assert.equal(createMoving().snapshot().scene.completed, 2);
}
async function remainingPieces() {
  seed(5, 'unpacking');
  const rows = Object.values(cache().entries);
  rows.forEach(r => Object.assign(r, { pack_status: 'packed', box_id: '1' }));
  rows[0].unpack_status = 'ok';
  rows[1].unpack_status = 'damaged';
  rows[2].unpack_status = 'missing';
  rows[3].quantity = 3;
  const page = open(createMoving());
  const box = () => page.data.scene.groups[0];
  assert.equal(box().pending, 4);
  assert.deepEqual(box().rows.filter(r => r.warning).map(r => r.label), ['损坏', '丢失']);
  page.search(input('物品5'));
  page.checkAll(tap({ code: 'A01' }));
  assert.match(page.data.panel.content, /隐藏.*剩余 4 件/);
  page.confirmPanel();
  assert.equal(box().pending, 0);
  assert.deepEqual(box().rows.map(r => r.unpack_status), ['ok', 'damaged', 'missing', 'ok', 'ok']);
  page.onUnload();
  const read = file => require('node:fs').readFileSync(require.resolve(file), 'utf8');
  assert.match(read('../pages/moving/moving.wxml'), /class="link check-all" bindtap="checkAll"[^>]+>其余 {{layout.current.piecesLabel}}完好/);
  assert.match(read('../pages/moving/moving.wxss'), /\.link\s*\{[^}]*min-height: var\(--tap-min\)/);
  assert.match(read('../pages/moving/moving.wxss'), /\.moving\s*\{[^}]*--tap-min:\s*44px/);
}
async function filters() {
  for (const count of [60, 300]) {
    seed(count, 'unpacking');
    for (const r of Object.values(cache().entries)) {
      Object.assign(r, { room: Number(r.id) % 2 ? '书房' : '主卧', pack_status: 'packed', box_id: '1' });
    }
    cache().entries[1].unpack_status = 'damaged';
    const page = open(createMoving());
    page.chooseRoom(input(page.data.list.options.indexOf('主卧')));
    assert.equal(page.data.list.count, count / 2);
    page.search(input(' 物品' + count));
    page.toggleFilter(tap({ key: 'pendingOnly' }));
    assert.equal(page.data.list.count, 1);
    assert.equal(page.data.scene.total, count);
    assert.equal(page.data.scene.completed, 1);
    page.checkAll(tap({ code: 'A01' }));
    assert.match(page.data.panel.content, /包含|包括筛选隐藏/);
    assert(page.data.panel.content.includes('剩余 ' + (count - 1) + ' 件'));
    page.confirmPanel();
    assert.equal(cache().queue[0].guard.rows.length, count);
    assert.equal(page.data.list.count, 0);
    assert.equal(page.data.scene.completed, count);
    page.clearFilters();
    assert.equal(page.data.list.count, count);
    assert.equal(page.data.scene.groups[0].rows[0].unpack_status, 'damaged');
    page.onUnload();
  }
  seed(1);
  const client = createMoving(async (_, path) => {
    if (path === '/me') return { sub: 'alice' };
    assert(path.endsWith('since=0'));
    return { cursor: '2', changes: [{ entity: 'scene_items', row: { ...cache().entries[1], snapshot: { location: '书房' } } }] };
  });
  await client.connect('test');
  await client.sync();
  assert.equal(cache().entries[1].room, '书房');
}
async function phases() {
  seed(60, 'sorting');
  let online = false, previews = 0, commits = 0;
  const send = async (_, path, data) => {
    if (path === '/me') return { sub: 'alice' };
    if (!online) throw new Error('暂时离线');
    if (path.startsWith('/sync/changes')) return { changes: [], cursor: '2' };
    const scene = { ...cache().scenes.s, phase: data.to_phase, type: 'move', version: 2 };
    if (data.dry_run) {
      previews++;
      return { scene, preview_token: 'preview' };
    }
    assert.equal(data.preview_token, 'preview');
    commits++;
    return { scene };
  };
  const client = createMoving(send);
  await client.connect('test');
  const page = open(client);
  page.advance();
  page.confirmPanel();
  await turn();
  assert.equal(page.data.scene.phase, 'packing');
  assert.equal(page.data.awaitingPhase.next, '打包');
  page.onUnload();
  const reboot = createMoving(send);
  const next = open(reboot);
  assert.equal(next.data.awaitingPhase.next, '打包');
  next.continueAdvance();
  assert(next.data.settings);
  online = true;
  await reboot.connect('test');
  next.toggleSettings();
  next.newBox();
  next.editDraft(input('A09'));
  await next.refresh();
  assert.equal(next.data.panel.title, '新箱'); // incoming preview must not replace typed input
  next.confirmPanel();
  assert.equal(next.data.box, 'A09');
  next.continueAdvance();
  assert.equal(next.data.panel.title, '确认服务器预览');
  next.cancelPanel();
  modal = null;
  await next.refresh();
  assert.equal(next.data.panel, null);
  next.continueAdvance();
  next.confirmPanel();
  await turn();
  assert.equal(next.data.awaitingPhase, null);
  assert.equal(next.data.queued, 0);
  assert.equal(previews, 1);
  assert.equal(commits, 1);
  next.onUnload();
}
async function twoPreviews() {
  seed(0);
  cache().scenes.s.title = '第一张';
  cache().scenes.b = { id: 'b', title: '第二张', phase: 'packing', version: 1 };
  const client = createMoving(async (_, path, data) => {
    if (path === '/me') return { sub: 'alice' };
    assert(path.endsWith('/advance'));
    const scene = cache().scenes[path.split('/')[2]];
    return { scene: { ...scene, type: 'move', phase: data.to_phase, version: scene.version + 1 }, preview_token: 'preview' };
  });
  client.advance('s', 'packing');
  client.advance('b', 'packing');
  client.advance('b', 'unpacking');
  const page = open(client);
  page.chooseScene(input(1));
  assert.equal(page.data.awaitingPhase.next, '核对结果');
  await client.connect('test');
  await page.refresh();
  page.cancelPanel();
  assert.equal(page.data.awaitingPhase.title, '第二张');
  assert.match(page.data.awaitingPhase.review, /第一张.*拆箱核对/);
  page.continueAdvance();
  assert.match(page.data.panel.content, /第一张.*拆箱核对/);
  page.confirmPanel();
  await turn();
  assert.match(page.data.awaitingPhase.review, /第二张.*拆箱核对/);
  page.onUnload();
}
async function offlineUnpacking() {
  seed(1, 'sorting');
  const page = open(createMoving());
  page.advance();
  assert.equal(page.data.panel.confirmText, '先在本机进入');
  page.confirmPanel();
  page.chooseBox(tap({ code: 'A01' }));
  page.onRow(tap({ id: '1' }));
  page.advance();
  page.confirmPanel();
  assert.equal(page.data.awaitingPhase.next, '拆箱核对');
  page.onUnload();
  const next = open(createMoving());
  assert.equal(next.data.scene.phase, 'unpacking');
  next.onRow(tap({ id: '1' }));
  sheet.success({ tapIndex: 1 });
  assert.equal(next.data.scene.groups[0].rows[0].unpack_status, 'damaged');
  assert.equal(next.data.awaitingPhase.next, '拆箱核对');
  assert.deepEqual(cache().queue.map(op => op.to_phase || op.patch.pack_status || op.patch.unpack_status),
    ['packing', 'packed', 'unpacking', 'damaged']);
  next.onUnload();
}
async function distinctions() {
  seed(4);
  const snapshots = [{ brand: '安', model: '65W', tags: ['白色'], location: '客厅' }, { model: '20W' }, {}, {}];
  const rows = Object.values(cache().entries).map((row, i) => ({ ...row, title: '充电器', snapshot: snapshots[i] }));
  const send = async (_, path, data) => {
    if (path === '/me') return { sub: 'alice' };
    if (path === '/sync/push') {
      const [op] = data.operations;
      assert.deepEqual(op.patch, { distinction: '手机用' });
      assert.equal(op.guard.target, '3');
      assert.equal(op.base_version, 1);
      assert(!op.context);
      rows[2].snapshot = op.patch;
      rows[2].version++;
      return { results: [{ client_op_id: op.client_op_id, row: rows[2], conflicts: [] }] };
    }
    return { cursor: '3', changes: rows.map(row => ({ entity: 'scene_items', row })) };
  };
  const client = createMoving(send);
  await client.connect('test');
  await client.sync();
  const page = open(createMoving());
  assert.deepEqual(page.data.list.ambiguous, { 3: true, 4: true });
  page.search(input('65w 白色'));
  assert.deepEqual(page.data.list.visible, { 1: true });
  page.search(input('客厅'));
  assert.equal(page.data.list.count, 0);
  page.clearFilters();
  page.editDistinction(tap({ id: '3' }));
  assert.equal(modal.title, '补充区别（仅本次搬家）');
  assert.equal(modal.placeholderText, '如：65W 白色或手机用');
  modal.success({ confirm: true, content: ' 手机用 ' });
  assert.equal(cache().queue.length, 1);
  assert.equal(page.data.scene.completed, 0);
  page.onUnload();
  const reboot = createMoving(send);
  const next = open(reboot);
  next.search(input('手机用'));
  assert.deepEqual(next.data.list.visible, { 3: true });
  await reboot.connect('test');
  await next.refresh();
  assert.equal(cache().queue.length, 0);
  assert.equal(cache().entries[3].distinction, '手机用');
  assert.deepEqual(next.data.list.visible, { 3: true });
  next.onUnload();
}
async function resolvedConflict() {
  seed(4);
  const rows = Object.values(cache().entries);
  cache().hasNamedIdentityProjection = true;
  for (const r of rows.slice(0, 3)) Object.assign(r, { originalName: '杯子', title: '杯子', identity: [null, null, null, [], null, false, false] });
  const offline = open(createMoving());
  offline.toggleMerge(tap({ id: '1' }));
  modal.success({ confirm: true });
  offline.chooseBox(tap({ code: 'A01' }));
  offline.onRow(tap({ id: '1' }));
  offline.onRow(tap({ id: '4' }));
  offline.onUnload();
  const before = structuredClone(cache().queue);
  let calls = 0;
  const send = async (_, path, data) => {
    if (path === '/me') return { sub: 'alice' };
    if (path !== '/sync/push') return { cursor: '5', changes: [] };
    const ops = data.operations;
    if (++calls <= 2) {
      assert.equal(ops.length, 3);
      assert.equal(ops[2].base_version, calls);
      if (calls === 2) {
        assert.notEqual(ops[2].client_op_id, before[2].client_op_id);
        assert.equal(ops[2].guard.rows[0].code, 'B02');
        assert.equal(ops[2].patch.existing_box, 'A01');
      }
      throw Object.assign(new Error('同步失败'), { status: 409, details: { code: 'sync_conflict', client_op_id: ops[2].client_op_id,
        current: { ...rows[2], version: calls + 1, box_id: 'remote', pack_status: 'packed' }, current_box_code: 'B02' } });
    }
    return { results: ops.map(op => ({ client_op_id: op.client_op_id, conflicts: [], row: {
      ...rows[op.id - 1], version: op.base_version + 1, pack_status: 'packed', box_id: '1' } })) };
  };
  const client = createMoving(send);
  await client.connect('test');
  const page = open(client);
  await page.refresh();
  const { conflict, blockedID } = page.data;
  assert.equal(page.data.error, '');
  assert(page.data.connected && !page.data.unreachable);
  assert.match(conflict.title, /杯子.*第 3 条.*箱号冲突，等待选择/);
  assert.match(conflict.serverText, /箱号 B02/);
  assert.match(conflict.localText, /箱号 A01/);
  assert.equal(page.data.discardList.length, 3);
  page.deferConflict();
  assert(page.data.deferred);
  assert.deepEqual(cache().queue, before);
  assert.equal(createMoving().snapshot().conflict.key, conflict.key);
  page.deferConflict();
  page.resolveConflict(tap({ choice: 'local' }));
  await modal.success({ confirm: true });
  await turn();
  assert(page.data.blocked);
  assert.equal(page.data.queued, 4);
  await assert.rejects(client.resetBlocked('local', blockedID, conflict.key));
  await assert.rejects(client.resetBlocked('server', blockedID, conflict.key));
  page.resolveConflict(tap({ choice: 'local' }));
  await modal.success({ confirm: true });
  await turn();
  assert.equal(page.data.queued, 0);
  assert.equal(page.data.scene.completed, 4);
  page.onUnload();
}
async function refreshFinalization() {
  seed(1, 'done');
  cache().hasNamedIdentityProjection = true;
  const client = createMoving(async (_, path) => {
    if (path === '/me') return { sub: 'alice' };
    assert(path.endsWith('since=0'));
    return { cursor: '2', changes: [{ entity: 'scenes', row: { ...cache().scenes.s,
      type: 'move', to_location_id: 'new', finalized_at: 'today' } }] };
  });
  await client.connect('test');
  await client.sync();
  assert.equal(client.snapshot().scene.finalized_at, 'today');
  assert.equal(client.snapshot().scene.to_location_id, 'new');
}
async function reconciliation() {
  seed(60, 'done');
  const rows = Object.values(cache().entries);
  rows.slice(0, 56).forEach(r => Object.assign(r, { pack_status: 'packed', box_id: '1', unpack_status: 'ok' }));
  rows[0].unpack_status = 'missing';
  rows[1].unpack_status = 'damaged';
  rows[56].decision = 'donate';
  rows[57].decision = 'discard';
  rows[58].decision = 'sell';
  Object.assign(rows[59], { decision: 'discard', disposed_at: 'yesterday' });
  const page = open(createMoving());
  const scene = page.data.scene;
  assert.equal(scene.phaseName, '核对结果');
  assert.deepEqual(scene.report, { packed: 56, checked: 56, outstanding: 3, damaged: 1, missing: 1, undecidedDamage: 1, writebackWritten: 0, writebackSkipped: 0, writebackUnknown: 0 });
  assert.deepEqual(scene.groups.flatMap(g => g.rows.filter(r => r.pending).map(r => r.label)), ['待捐赠', '待丢弃', '待出售']);
  page.dispose(tap({ id: '57', disposed: false }));
  assert.equal(cache().queue[0].guard.rows[0].status, 'done');
  assert.equal(createMoving().snapshot().scene.report.outstanding, 2);
  page.dispose(tap({ id: '57', disposed: true }));
  assert.deepEqual(page.data.scene.report, scene.report);
  cache().scenes.s.to_location_id = 'home';
  page.chooseDamage(tap({ id: '2' }));
  assert.deepEqual(sheet.itemList, ['已搬到新家，待维修', '留在原处', '稍后决定']);
  sheet.success({ tapIndex: 2 });
  assert.equal(createMoving().snapshot().scene.report.undecidedDamage, 1);
  page.chooseDamage(tap({ id: '2' }));
  sheet.success({ tapIndex: 0 });
  assert.equal(createMoving().snapshot().scene.report.undecidedDamage, 0);
  assert.deepEqual(cache().queue[3].patch, { damage_choice: 'repair' });
  page.onUnload();
}
async function reliableIdentity() {
  seed(4);
  const known = { name: '同名', brand: null, model: null, size_hint: null, tags: [], unit: null, fragile: false, valuable: false };
  const rows = Object.values(cache().entries);
  rows.forEach(row => { row.title = '同名'; });
  // The previous projection kept specs but omitted the inventory name.
  cache().hasIdentityProjection = true;
  const legacy = [null, null, null, [], null, false, false];
  rows.forEach(row => { row.identity = legacy; });
  const old = createMoving();
  old.enqueue([{ id: '4', patch: { pack_status: 'packed', box: 'A01' } }]);
  const firstID = cache().queue[0].client_op_id;
  const offline = open(createMoving());
  assert.deepEqual(offline.data.list.merges, {});
  offline.toggleMerge(tap({ id: '1' }));
  assert.equal(modal, null);
  offline.chooseBox(tap({ code: 'A01' }));
  offline.onRow(tap({ id: '3' }));
  assert.equal(cache().queue.length, 2);
  assert.equal(cache().queue[0].client_op_id, firstID);
  offline.onUnload();
  let interrupt = true;
  let specs = [{ model: '65W' }, { model: '18W' }];
  const client = createMoving(async (_, path, data) => {
    if (path === '/me') return { sub: 'alice' };
    if (path === '/sync/push') {
      const [op] = data.operations;
      return { results: [{ client_op_id: op.client_op_id, conflicts: [], row: { ...rows[op.id - 1], version: 2, pack_status: 'packed', box_id: '1' } }] };
    }
    if (path.endsWith('since=half')) throw new Error('断开');
    if (!cache().hasNamedIdentityProjection) assert(path.endsWith('since=0'));
    return { cursor: interrupt ? 'half' : 'full', has_more: interrupt, changes: specs.map((fields, i) => ({
      entity: 'scene_items', row: { ...rows[i], snapshot: { ...known, ...fields } }
    })) };
  });
  await client.connect('test');
  await assert.rejects(client.sync(), /断开/);
  assert.deepEqual(cache().entries[1].identity, legacy);
  // Even individually refreshed rows cannot offer a merge before a full replay.
  cache().entries[1].originalName = cache().entries[2].originalName = '同名';
  assert.deepEqual(open(client).data.list.merges, {});
  assert.equal(cache().cursor, '1');
  assert.equal(client.snapshot().scene.completed, 2);
  interrupt = false;
  const page = open(client);
  await page.refresh();
  assert.equal(cache().entries[1].spec, '65W');
  assert.deepEqual(page.data.list.merges, {});
  for (specs of [[{ model: 'M' }, { size_hint: 'm' }], [{ model: 'Pro Max' }, { model: 'Pro', tags: ['Max'] }],
    [{ brand: 'M' }, { model: 'M' }], [{ unit: '盒' }, { unit: '个' }], [{ unit: undefined }, { unit: undefined }]]) {
    await page.refresh();
    assert.equal(cache().entries[1].spec, cache().entries[2].spec);
    assert.deepEqual(page.data.list.merges, {});
  }
  specs = [{ name: 'adapter 65W' }, { name: 'adapter 18W' }];
  await page.refresh();
  assert.deepEqual(page.data.list.merges, {});
  assert.equal(cache().entries[1].spec, 'adapter 65W');
  assert.equal(cache().entries[2].spec, 'adapter 18W');
  specs = [{ name: 'adapter' }, { name: 'adapter' }];
  await page.refresh();
  page.toggleMerge(tap({ id: '1' }));
  specs = [{}, {}];
  await page.refresh();
  modal.success({ confirm: true });
  assert.match(message, /重新预览/);
  specs = [{}, {}];
  await page.refresh();
  page.toggleMerge(tap({ id: '1' }));
  specs = [{ unit: '盒' }, { unit: '盒' }];
  await page.refresh();
  modal.success({ confirm: true });
  assert.match(message, /重新预览/);
  page.toggleMerge(tap({ id: '1' }));
  assert.match(modal.content, /×2盒/);
  page.onUnload();

  seed(2, 'sorting');
  cache().entries[1].title = cache().entries[2].title;
  const waiting = createMoving(async (_, path) => {
    if (path === '/me') return { sub: 'alice' };
    assert(path.endsWith('/advance'));
    return { preview_token: 'proof', scene: { id: 's', phase: 'packing' } };
  });
  waiting.advance('s', 'sorting');
  await waiting.connect('test');
  await waiting.sync();
  assert(waiting.snapshot().pendingAdvance);
  assert.equal(cache().queue.length, 1);
  assert.deepEqual(open(waiting).data.list.merges, {});
}
async function mergeRows() {
  seed(3);
  cache().hasNamedIdentityProjection = true;
  for (const row of Object.values(cache().entries)) {
    row.originalName = '杯子';
    row.identity = [null, null, null, [], null, false, false];
  }
  cache().entries[3].identity[3] = ['蓝色'];
  Object.assign(cache().entries[1], { title: '杯子', room: '书房', quantity: 2 });
  Object.assign(cache().entries[2], { title: '杯子', room: '客厅' });
  Object.assign(cache().entries[3], { title: '杯子', spec: '蓝色' });
  const page = open(createMoving());
  const first = tap({ id: '1' });
  page.toggleMerge(first);
  assert.match(modal.content, /2 条 → 杯子 ×3/);
  modal.success({ confirm: false });
  assert.equal(page.data.list.merges[1].merged, false);
  page.toggleMerge(first);
  cache().entries[2].quantity++;
  modal.success({ confirm: true });
  assert.match(message, /重新预览/);
  assert.equal(page.data.list.merges[1].merged, false);
  page.toggleMerge(first);
  modal.success({ confirm: true });
  assert.deepEqual(page.data.list.visible, { 1: true, 3: true });
  assert.equal(cache().queue.length, 0);
  page.onUnload();
  const reboot = open(createMoving());
  assert.equal(reboot.data.list.merges[1].quantity, 4);
  assert.equal(reboot.data.list.merges[1].merged, true);
  reboot.chooseRoom(input(reboot.data.list.options.indexOf('客厅')));
  assert.deepEqual(reboot.data.list.visible, { 2: true });
  assert.deepEqual(reboot.data.list.merges, {});
  reboot.clearFilters();
  reboot.chooseBox(tap({ code: 'A01' }));
  reboot.onRow(first);
  const ops = cache().queue;
  assert.equal(ops.length, 2);
  assert(ops[0].context.batch && ops[1].context.batch === ops[0].context.batch);
  for (const op of ops) {
    assert.equal(op.guard.target, op.id);
    assert.equal(op.guard.rows.length, 1);
    assert.equal(op.guard.rows[0].id, op.id);
    assert.deepEqual(op.patch, { pack_status: 'packed', existing_box: 'A01' });
  }
  assert.equal(reboot.data.scene.completed, 2);
  assert.equal(reboot.data.scene.boxList[0].count, 4);
  reboot.undoPack();
  assert.equal(cache().queue.length, 4);
  assert.equal(reboot.data.scene.completed, 0);
  reboot.toggleMerge(first);
  assert.equal(reboot.data.list.merges[1].merged, false);
  assert.equal(reboot.data.scene.total, 3);
  reboot.onUnload();
  let pushes = 0;
  const client = createMoving(async (_, path, data) => {
    if (path === '/me') return { sub: 'alice' };
    if (path !== '/sync/push') return { cursor: '5', changes: [] };
    pushes++;
    assert.equal(data.operations.length, 2);
    return { results: data.operations.map(op => {
      assert.equal(op.guard.rows[0].version, pushes);
      assert.equal(op.base_version, pushes);
      return { client_op_id: op.client_op_id, conflicts: [], row: { ...cache().entries[op.id],
        pack_status: op.patch.pack_status, box_id: pushes === 1 ? '1' : null, version: pushes + 1 } };
    }) };
  });
  await client.connect('test');
  await client.sync();
  assert.equal(pushes, 2);
  assert.equal(client.snapshot().queued, 0);
  assert.equal(client.snapshot().scene.completed, 0);
  assert.equal(cache().entries[1].quantity + cache().entries[2].quantity, 4);
  const resumed = open(client);
  resumed.toggleMerge(first);
  client.disconnect();
  modal.success({ confirm: true });
  assert.equal(cache().merges.s.length, 0);
  resumed.onUnload();
}
async function networkStatus() {
  seed(60);
  let app, change;
  global.App = config => { app = config; };
  wx.onNetworkStatusChange = fn => { change = fn; };
  require('../app');
  app.onLaunch();
  const page = open(app.moving, app);
  page.onShow();
  change({ isConnected: false });
  assert.equal(page.data.offline, true);
  page.onHide();
  assert.equal(app.movingNetwork, null);
  page.onShow();
  assert.equal(page.data.offline, true);
  change({ isConnected: true });
  assert.equal(page.data.offline, false);
  await turn();
  page.onUnload();
}
async function account() {
  seed(1);
  storage.set('checklists', [{ id: 'old', title: '旧清单' }]);
  let calls = 0;
  const client = createMoving(async (_, path) => {
    calls++;
    if (calls === 1) throw new Error('令牌已失效，请重新连接');
    if (path === '/me') return { sub: 'alice' };
    return { cursor: '2', changes: [] };
  });
  const page = open(client);
  page.inputToken(input('bad'));
  await page.connect();
  assert.equal(calls, 0);
  assert.match(message, /格式不对/);
  const id = require('node:crypto').randomUUID();
  page.inputToken(input(['qd', id, id, '0'.repeat(64)].join('.')));
  await page.connect();
  assert.match(message, /已失效/);
  await page.connect();
  assert(page.data.scene && !page.data.settings);
  assert.equal(modal, null);
  assert(!JSON.stringify([...storage]).includes(id));
  page.toggleSettings();
  page.migrate();
  assert.equal(modal.title, '迁移本机清单');
  page.clearTrial();
  assert.match(modal.content, /无法离线查看/);
  modal.success({ confirm: true });
  assert(!cache());
  assert(storage.has('checklists'));
  page.onUnload();
}
(async () => {
  boxLabelStyles();
  movingTemplateContracts();
  boxCountLabels();
  await packingLayout();
  await unpackingLayout();
  await boxes();
  await emptyOfflineBox();
  await undoPack();
  await remainingPieces();
  await filters();
  await phases();
  await twoPreviews();
  await offlineUnpacking();
  await distinctions();
  await resolvedConflict();
  await refreshFinalization();
  await reconciliation();
  await reliableIdentity();
  await mergeRows();
  await networkStatus();
  await account();
  console.log('PASS moving flow');
})().catch(err => { console.error(err); process.exitCode = 1; });
