const { phases, phaseNames, labels, damageOptions } = require('../../utils/moving');
const { filterList } = require('../../utils/moving-list');
const store = require('../../utils/store');
const app = getApp();
const decisions = ['keep', 'sell', 'discard', 'donate', 'give_away', 'undecided'];
const outcomes = ['ok', 'damaged', 'missing', 'found_later', 'pending'];

function tokenFormat(value) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const parts = value.trim().split('.');
  return parts.length === 4 && parts[0] === 'qd' && uuid.test(parts[1]) && uuid.test(parts[2]) && /^[0-9a-f]{64}$/i.test(parts[3]);
}

function toast(title) {
  wx.showToast({ title, icon: 'none' });
}

// Capture what the user saw, not whatever version happens to be cached when
// a modal callback runs. Keep account and the input field off the wire.
function intent({ owner, scene, box, existingBox, blocked, list }, scope, target = '', undoIds) {
  if (!scene || blocked) return null;
  const merge = scope === 'row' && list && list.merges[target];
  const selection = new Set(undoIds || (merge && merge.merged ? merge.ids : [target]));
  const rows = [];
  for (const group of scene.groups) {
    if (scope === 'box' && target !== group.code) continue;
    for (const row of group.rows) {
      if (scope === 'row' && !selection.has(row.id)) continue;
      const status = scene.phase === 'done' ? 'done' : scene.phase === 'sorting' ? row.decision :
        scene.phase === 'packing' ? row.pack_status : row.unpack_status;
      rows.push({ id: row.id, version: row.version, status, disposed: !!row.disposed_at,
        code: group.code, box_id: row.box_id || '' });
    }
  }
  const guard = { scene: scene.id, version: scene.version, phase: scene.phase, scope, target, rows };
  return { owner, box: existingBox ? box : (box || '').trim(), existingBox: !!existingBox, guard };
}

function packedRow(scene, id, code) {
  if (!scene || scene.phase !== 'packing') return null;
  const group = scene.groups.find(g => g.code === code);
  return group && group.rows.find(r => r.id === id && r.pack_status === 'packed');
}

Page({
  data: {
    settings: false, syncing: false, error: '', scene: null, scenes: [],
    phases, phaseNames, box: '', existingBox: false, hasLegacy: false, connecting: false,
  },
  onLoad(options) {
    this.setData({ settings: !!options.settings, hasLegacy: !!(store.get('checklists') || []).length });
  },
  onShow() {
    this.visible = true;
    app.movingRefresh = () => this.refresh();
    app.movingNetwork = offline => this.setData({ offline });
    app.movingNetwork(!!app.networkOffline);
    this.render();
    this.refresh();
  },
  onHide() { this.leave(); },
  onUnload() { this.unloaded = true; this.leave(); },
  leave() {
    this.clearUndo();
    this.visible = false;
    this.pat = '';
    app.movingRefresh = null;
    app.movingNetwork = null;
  },
  onPullDownRefresh() {
    this.refresh().finally(() => wx.stopPullDownRefresh());
  },
  render() {
    if (!this.visible) return;
    const view = app.moving.snapshot(this.selected);
    const scene = view.scene;
    const changed = this.data.owner !== view.owner || (this.data.scene && this.data.scene.id) !== (scene && scene.id);
    this.selected = scene && scene.id;
    if (changed || view.blocked || !scene || scene.phase !== 'packing') {
      this.clearUndo();
      this.setData({ switchingBox: false });
    } else if (this.data.undo && !this.canUndo(view)) this.clearUndo();
    if (view.blocked) {
      if (!this.data.blocked || this.data.blockedID !== view.blockedID ||
          (view.conflict && view.conflict.key !== (this.data.conflict || {}).key)) {
        this.setData({ deferred: false });
        wx.pageScrollTo({ scrollTop: 0 });
      }
      this.setData({ error: '' });
    }
    const reset = changed || !scene || this.data.scene.phase !== scene.phase;
    const done = scene && scene.phase === 'done';
    const total = scene && (done ? scene.report.packed : scene.total);
    const completed = scene && (done ? scene.report.checked : scene.completed);
    this.setData({ ...view, list: scene ? filterList(scene, reset ? {} : this.data.list) : null, ...(changed || view.blocked ? { box: '', existingBox: false } : {}), shortID: view.owner.slice(0, 8),
      phaseIndex: scene ? phases.indexOf(scene.phase) : 0,
      progress: total ? Math.round(100 * completed / total) : 0 });
  },
  async refresh() {
    if (this.data.syncing || this.unloaded) return;
    this.setData({ syncing: true, error: '' });
    try {
      await app.moving.sync();
      if (this.visible && !this.data.blocked) this.setData({ unreachable: false });
    } catch (err) {
      if (this.visible) this.setData({ error: err.message, unreachable: !!err.offline });
    }
    finally {
      if (!this.unloaded) this.setData({ syncing: false });
      this.render();
      const preview = this.data.pendingAdvance;
      if (this.visible && !this.data.settings && preview && preview.id !== this.shownPreview) this.confirmAdvance();
    }
  },
  continueAdvance() {
    if (this.data.syncing || this.data.connecting) return;
    if (!this.data.connected) {
      this.setData({ settings: true });
      wx.pageScrollTo({ scrollTop: 0 });
    } else if (this.data.pendingAdvance) this.confirmAdvance();
    else this.refresh();
  },
  toggleSettings() {
    this.pat = '';
    this.setData({ settings: !this.data.settings });
  },
  inputToken(e) { this.pat = e.detail.value; },
  async connect() {
    if (this.data.connecting || this.data.syncing) return;
    if (!tokenFormat(this.pat || '')) return toast('令牌格式不对，请完整粘贴');
    this.setData({ connecting: true });
    try {
      await app.moving.connect(this.pat || '');
      if (this.unloaded) return;
      this.pat = '';
      this.selected = null;
      this.setData({ settings: false, box: '', existingBox: false, unreachable: false });
      this.render();
      await this.refresh();
    } catch (err) { toast(err.message); }
    finally { if (!this.unloaded) this.setData({ connecting: false }); }
  },
  disconnect() {
    if (this.data.syncing) return;
    app.moving.disconnect();
    this.setData({ box: '', existingBox: false, error: '' });
    this.render();
  },
  migrate() {
    let view;
    try { view = app.moving.previewMigration(); } catch (err) { return toast(err.message); }
    const upload = async (approved) => {
      if (!this.visible || this.data.owner !== view.account) return;
      try {
        const count = await app.moving.migrate(view, approved);
        this.render();
        toast('已迁移 ' + count + ' 份清单');
      } catch (err) {
        if (!err.changed || !this.visible || this.data.owner !== view.account) return toast(err.message);
        const reasons = [];
        if (err.deleted && err.deleted.length) reasons.push('服务器已删除：' + err.deleted.join('、'));
        if (err.changed.length) reasons.push('已有其他版本：' + err.changed.join('、'));
        if (!reasons.length) return toast('状态已变化，请重新预览');
        wx.showModal({ title: '另存清单',
          content: '账号 ' + view.account + '\n' + reasons.join('\n') + '\n另存为新副本？不会恢复或覆盖原版。',
          confirmText: '另存副本',
          success: ({ confirm }) => { if (confirm) upload(true); } });
      }
    };
    wx.showModal({ title: '迁移本机清单',
      content: '目标账号：' + view.account + '\n批次：' + view.batch + '\n本机快照（' + view.titles.length + ' 份）：' + view.titles.join('、') + '。原清单保留，后续编辑不会自动上传。',
      confirmText: '备份上传', cancelText: '稍后', success: ({ confirm }) => { if (confirm) upload(false); } });
  },
  confirmAdvance() {
    const preview = this.data.pendingAdvance;
    if (!preview || this.data.syncing || !this.visible) return;
    this.shownPreview = preview.id;
    const report = preview.report;
    const summary = report ? ' 丢失 ' + report.missing.length + '，损坏 ' + report.damaged.length + '，未处理 ' + report.undisposed.length + '。' : '';
    wx.showModal({ title: '确认服务器预览', content: '「' + preview.title + '」将进入「' + preview.next + '」。' + summary + '确认同步？',
      success: ({ confirm }) => {
        if (!confirm || !this.visible) return;
        try { app.moving.approveAdvance(preview.id); this.refresh(); } catch (err) { toast(err.message); }
      } });
  },
  withdrawRejected() {
    const { owner, rejected } = this.data;
    if (!rejected) return;
    wx.showModal({ title: '撤回超限操作', content: '仅移除超限提示中列出的 ' + rejected.list.length + ' 条本机操作。不会修改服务器或其他操作。确认撤回？',
      confirmText: '撤回', success: ({ confirm }) => {
        if (!confirm || !this.visible) return;
        try { app.moving.withdrawRejected(owner, rejected.id); this.render(); } catch (err) { toast(err.message); }
      } });
  },
  clearTrial() {
    const { owner } = this.data;
    wx.showModal({ title: '清理当前账号的搬家缓存', content: '断开并删除账号 ' + owner + ' 在本机的搬家缓存。重新联网并同步前，无法离线查看。保留服务器数据、通用清单、分类和迁移备份。确认清理？',
      confirmText: '清理', success: ({ confirm }) => {
        if (!confirm || !this.visible) return;
        try { app.moving.clearTrial(owner); this.pat = ''; this.render(); } catch (err) { toast(err.message); }
      } });
  },
  resetTrial() {
    const { owner } = this.data;
    wx.showModal({ title: '重置旧版搬家缓存',
      content: '仅移除账号 ' + owner + ' 的旧版搬家数据和未同步操作。保留通用清单、分类和迁移备份。确认重置？',
      confirmText: '重置', success: ({ confirm }) => {
        if (!confirm || !this.visible || this.data.owner !== owner) return;
        try { app.moving.resetTrial(owner); this.render(); this.refresh(); } catch (err) { toast(err.message); }
      } });
  },
  reselectBox() {
    const { owner, boxRecovery, scene } = this.data;
    if (!boxRecovery || !boxRecovery.length || !scene) return;
    wx.showModal({ title: '重新选择箱号', editable: true, placeholderText: '输入当前已有的精确箱号', success: ({ confirm, content }) => {
      if (!confirm || !this.visible || this.data.owner !== owner) return;
      const code = (content || '').trim();
      if (!scene.boxList.some(box => box.code === code)) return toast('请选择已同步的箱号，不能猜测');
      try { app.moving.reselectBox(owner, boxRecovery[0].id, code); this.render(); this.refresh(); }
      catch (err) { toast(err.message); }
    } });
  },
  deferConflict() { this.setData({ deferred: !this.data.deferred }); },
  resolveConflict(e) {
    const { blockedID, discardList, owner, conflict } = this.data;
    const local = e.currentTarget.dataset.choice === 'local';
    wx.showModal({ title: local ? '重新提交本机记录' : '以服务器为准',
      content: local ? `本机：${conflict.localText}\n服务器：${conflict.serverText}\n按此版本重试本机操作？同批和后续操作会继续同步。` :
        '放弃上方列出的 ' + discardList.length + ' 条操作，重新获取进度？其余操作会保留。请在最新进度上重新勾选。',
      confirmText: local ? '重新提交' : '放弃并刷新', cancelText: '稍后', success: async ({ confirm }) => {
        if (!confirm || !this.visible || this.data.owner !== owner || this.data.syncing) return;
        this.setData({ syncing: true });
        try { await app.moving.resetBlocked(local ? 'local' : 'server', blockedID, conflict && conflict.key); }
        catch (err) { toast(err.message); return; }
        finally { if (!this.unloaded) this.setData({ syncing: false }); }
        if (this.visible) { this.render(); this.refresh(); }
      } });
  },
  chooseScene(e) {
    this.selected = this.data.scenes[Number(e.detail.value)].id;
    this.setData({ box: '', existingBox: false });
    this.render();
  },
  filter(changes) {
    if (this.data.scene) this.setData({ list: filterList(this.data.scene, changes) });
  },
  search(e) { this.filter({ ...this.data.list, query: e.detail.value }); },
  chooseRoom(e) { this.filter({ ...this.data.list, room: this.data.list.options[Number(e.detail.value)] }); },
  showPending(e) { this.filter({ ...this.data.list, pendingOnly: e.detail.value }); },
  clearFilters() { this.filter({}); },
  switchBox() { this.setData({ switchingBox: !this.data.switchingBox }); },
  inputBox(e) { this.setData({ box: e.detail.value.trim(), existingBox: false, switchingBox: false }); },
  newBox() {
    const { owner, scene } = this.data;
    wx.showModal({ title: '新箱', editable: true, placeholderText: '输入箱号，如 A01，首次装入时创建',
      success: ({ confirm, content }) => {
        if (!confirm || !this.visible || this.data.owner !== owner || this.data.blocked || !this.data.scene ||
            this.data.scene.id !== scene.id || this.data.scene.phase !== 'packing') return;
        const code = (content || '').trim();
        if (!code || code.length > 24) return toast('请输入 1 至 24 个字符的箱号');
        if (this.data.scene.boxList.some(b => b.code === code)) return toast('箱号已存在，请直接选箱');
        this.inputBox({ detail: { value: code } });
      } });
  },
  chooseBox(e) { this.setData({ box: e.currentTarget.dataset.code, existingBox: !!e.currentTarget.dataset.code, switchingBox: false }); },
  clearUndo() {
    clearTimeout(this.undoTimer);
    if (this.data.undo && !this.unloaded) this.setData({ undo: null });
  },
  offerUndo(action) {
    const before = action.guard.rows[0];
    const row = packedRow(this.data.scene, before.id, action.box);
    if (!row || (before.status === 'packed' && before.code === action.box)) return;
    const patch = { pack_status: before.status };
    if (before.status === 'packed') patch.existing_box = before.code;
    this.clearUndo();
    const members = action.guard.rows.map(({ id }) => ({ id, version: packedRow(this.data.scene, id, action.box).projectedVersion }));
    this.setData({ undo: { owner: action.owner, scene: action.guard.scene, id: row.id, title: row.title,
      code: action.box, members, patch } });
    this.undoTimer = setTimeout(() => this.clearUndo(), 4500);
  },
  canUndo(view) {
    const undo = this.data.undo;
    if (!undo || view.blocked || view.owner !== undo.owner || !view.scene || view.scene.id !== undo.scene) return false;
    return undo.members.every(({ id, version }) => {
      const row = packedRow(view.scene, id, undo.code);
      return row && (row.projectedVersion || row.version) === version;
    });
  },
  undoPack() {
    if (!this.canUndo(this.data) || !this.canUndo(app.moving.snapshot(this.selected))) {
      this.clearUndo();
      return toast('进度已变化，请重新核对');
    }
    const { id, patch, members } = this.data.undo;
    const ids = members.map(m => m.id);
    this.submit(intent(this.data, 'row', id, ids), [{ id, patch }], null, ids);
  },
  submit(action, updates, askAgain, undoIds) {
    if (!action || !this.visible) return;
    const { scene, phase, scope, target } = action.guard;
    try {
      // Refresh from the durable projection as well: a sync can have published
      // changes before its page callback has had a chance to render them.
      const current = intent(this.data, scope, target, undoIds);
      const view = app.moving.snapshot(this.selected);
      const list = view.scene && scope === 'row' && filterList(view.scene, this.data.list);
      const latest = intent({ ...view, list, box: this.data.box, existingBox: this.data.existingBox }, scope, target, undoIds);
      const expected = JSON.stringify(action);
      if (expected !== JSON.stringify(current) || expected !== JSON.stringify(latest)) {
        this.render();
        toast('进度已变化，请重新核对');
        if (askAgain && latest && latest.owner === action.owner && latest.guard.scene === scene &&
            latest.guard.phase === phase && current && current.owner === action.owner && current.guard.scene === scene) askAgain();
        return;
      }
      if (updates && scope === 'row' && action.guard.rows.length > 1) {
        updates = action.guard.rows.map(({ id }) => ({ id, patch: updates[0].patch }));
      }
      if (updates || scope === 'box') app.moving.enqueue(updates, action);
      else app.moving.advance(scene, phase, action);
      this.render();
      if (!undoIds && updates && updates[0].patch.pack_status === 'packed') this.offerUndo(action);
      this.refresh();
    } catch (err) { toast(err.message); }
  },
  toggleMerge(e) {
    const { id } = e.currentTarget.dataset;
    const { owner, scene, list } = this.data;
    const merge = list.merges[id];
    if (!merge) return;
    const apply = () => {
      if (!this.visible) return;
      const latest = app.moving.snapshot(this.selected);
      const current = latest.scene && filterList(latest.scene, this.data.list).merges[id];
      if (owner !== latest.owner || !current || latest.scene.id !== scene.id || scene.phase !== latest.scene.phase ||
          merge.key !== current.key || merge.merged !== current.merged) {
        this.render();
        return toast('清单已变化，请重新预览');
      }
      try { app.moving.setMerge(owner, scene.id, merge.key, !merge.merged); this.render(); }
      catch (err) { toast(err.message); }
    };
    if (merge.merged) return apply();
    const group = scene.groups.find(g => g.rows.some(r => r.id === id));
    const row = group.rows.find(r => r.id === id);
    const title = [row.title, row.spec, row.distinction].filter(Boolean).join(' ');
    const usage = merge.ids.length > 200 ? '超过 200 条，操作前需撤销合并。' : '点这一行将一起操作。';
    wx.showModal({ title: '合并预览', confirmText: '合并显示',
      content: `${group.title} · ${row.label}\n${merge.ids.length} 条 → ${title} ×${merge.quantity}${row.unit || ''}\n确认是无需区分的相同物品？仅在本机合并显示，不删除原记录，可随时撤销。${usage}`,
      success: ({ confirm }) => { if (confirm) apply(); } });
  },
  editDistinction(e) {
    const { id } = e.currentTarget.dataset;
    const action = intent(this.data, 'row', id);
    if (!action || action.guard.rows.length !== 1 || action.guard.phase === 'done') return;
    const find = scene => scene && scene.groups.reduce((found, g) => found || g.rows.find(r => r.id === id), null);
    const row = find(this.data.scene);
    wx.showModal({ title: '补充区别', editable: true, content: row.distinction || '', placeholderText: '如：65W 白色、手机用（仅本次搬家）',
      success: ({ confirm, content }) => {
        if (!confirm || !this.visible) return;
        const distinction = (content || '').trim();
        if (!distinction || Array.from(distinction).length > 60) return toast('请输入 1 至 60 个字');
        const latest = find(app.moving.snapshot(this.selected).scene);
        if (!latest || latest.distinction !== row.distinction) return toast('区别已变化，请重新核对');
        if (distinction !== row.distinction) this.submit(action, [{ id, patch: { distinction } }]);
      } });
  },
  onRow(e, ask = false) {
    const { id } = e.currentTarget.dataset;
    const scene = this.data.scene;
    if (!scene || scene.phase === 'done') return;
    const phase = scene.phase;
    const action = intent(this.data, 'row', id);
    if (!action || !action.guard.rows.length) return;
    const row = action.guard.rows[0];
    const update = patch => this.submit(action, [{ id, patch }], () => this.onRow(e, true));
    if (phase === 'packing') {
      const box = action.box;
      if (!action.existingBox && box.length > 24) return toast('箱号最多 24 个字符');
      const pack = () => update({ pack_status: 'packed', [action.existingBox ? 'existing_box' : 'box']: box });
      if (!ask && row.status === 'pending' && box) return pack();
      const options = ['随身带', '恢复待打包'];
      if (box) options.unshift('装入 ' + box);
      wx.showActionSheet({ itemList: options, success: ({ tapIndex }) => {
        if (box && tapIndex === 0) return pack();
        update({ pack_status: tapIndex === options.length - 1 ? 'pending' : 'skipped' });
      } });
      return;
    }
    const sorting = phase === 'sorting';
    const values = sorting ? decisions : outcomes;
    wx.showActionSheet({
      itemList: values.map(v => labels[v] || '待核对'),
      success: ({ tapIndex }) => update({ [sorting ? 'decision' : 'unpack_status']: values[tapIndex] }),
    });
  },
  chooseDamage(e) {
    const { id } = e.currentTarget.dataset;
    const action = intent(this.data, 'row', id);
    if (!action || action.guard.phase !== 'done' || this.data.scene.finalized_at) return;
    const keys = Object.keys(damageOptions);
    wx.showActionSheet({ itemList: keys.map(k => damageOptions[k]), success: ({ tapIndex }) => {
      this.submit(action, [{ id, patch: { damage_choice: keys[tapIndex] } }]);
    } });
  },
  dispose(e) {
    const { id, disposed } = e.currentTarget.dataset;
    const action = intent(this.data, 'row', id);
    const row = action && action.guard.rows[0];
    if (!row || !['sorting', 'done'].includes(action.guard.phase) || row.disposed !== disposed) return;
    if (!this.data.scene.groups.some(group => group.rows.some(r => r.id === id && r.disposal))) return;
    this.submit(action, [{ id, patch: { disposed: !disposed } }]);
  },
  checkAll(e) {
    const scene = this.data.scene;
    if (!scene || scene.phase !== 'unpacking') return;
    const { code, index } = e.currentTarget.dataset;
    const group = code ? scene.groups.find(g => g.code === code) : scene.groups[index];
    if (group && group.code) this.askBox(group.code);
  },
  askBox(code) {
    const action = intent(this.data, 'box', code);
    if (!action) return;
    const group = this.data.scene.groups.find(g => g.code === code);
    const count = group && group.pending;
    if (!count) return;
    if (action.guard.rows.length > 2000) return toast('整箱超过 2000 件，请逐件核对');
    const scope = this.data.list.active ? '核对整箱，包括筛选隐藏的物品。' : '';
    wx.showModal({ title: '整箱核对', content: scope + '将 ' + code + ' 剩余 ' + count + ' 件标为完好？已记录的异常会保留。',
      success: ({ confirm }) => { if (confirm) this.submit(action, null, () => this.askBox(code)); } });
  },
  advance() {
    const scene = this.data.scene;
    if (!scene || scene.phase === 'done' || scene.completed < scene.total) return;
    const action = intent(this.data, 'scene');
    const next = phaseNames[this.data.phaseIndex + 1];
    wx.showModal({ title: '结束' + scene.phaseName, content: '进入「' + next + '」后，不能再修改上一阶段。确认继续？',
      success: ({ confirm }) => { if (confirm) this.submit(action, null, () => this.advance()); },
    });
  },
});
