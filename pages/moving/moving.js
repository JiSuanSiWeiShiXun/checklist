const { boxLayout } = require('./layout');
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
function parseLocalItemLine(raw) {
  const line = String(raw || '').trim();
  if (!line) return null;
  let value = line;
  let fragile = false, valuable = false;
  const flag = /(?:\s+|\|\s*)(易碎|贵重)$/;
  while (flag.test(value)) {
    const match = value.match(flag);
    if (match.index === 0) break;
    if (match[1] === '易碎') fragile = true;
    else valuable = true;
    value = value.slice(0, match.index).trim();
  }
  const parts = value.split(/[|\t]/).map(item => item.trim());
  let [name, count, unit, spec, room] = parts;
  if (parts.length === 1) {
    // Bare numbers may be part of a model name, e.g. iPhone 15.
    const match = value.match(/^(.+?)\s+[xX×](\d+)$/) || value.match(/^(.+?)\s+(\d+)\s*(件|个|盒|本|台|条|只|套|张|瓶|包|箱)$/);
    if (match) [, name, count, unit] = match;
  }
  if (!name || parts.length > 5 || (count && (!/^\d+$/.test(count) || +count < 1 || +count > 100000))) {
    return { name: line, quantity: 1, unit: '件' };
  }
  return { name, quantity: Number(count || 1), unit: unit || '件', spec, room, fragile, valuable };
}
function parseLocalDraft(text) {
  return String(text || '').split(/\r?\n/).map(parseLocalItemLine).filter(Boolean);
}
function boxDisplay(box) {
  const chars = Array.from(box || '');
  return chars.length > 10 ? chars.slice(0, 5).join('') + '…' + chars.slice(-4).join('') : box;
}
Page({
  data: {
    settings: false, syncing: false, error: '', scene: null, scenes: [],
    phases, phaseNames, box: '', existingBox: false, hasLegacy: false, connecting: false,
    localMode: false, draftTitle: '', draftItems: '', decisionUndo: null, localItemsPlaceholder: '杯子 3个 易碎\n充电器 | 2 | 个 | 65W 白色 | 书房',
  },
  onLoad(options) {
    this.setData({ settings: !!options.settings, localMode: !!app.moving.localMode, hasLegacy: !!(store.get('checklists') || []).length });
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
    this.cancelPanel();
    clearTimeout(this.pulseTimer);
    if (!this.unloaded) this.setData({ pulse: false, keyboard: 0 });
    this.clearUndo();
    this.visible = false;
    this.pat = '';
    app.movingRefresh = null;
    app.movingNetwork = null;
  },
  async pullItems() {
    this.setData({ refreshing: true });
    try { await this.refresh(); }
    finally { if (!this.unloaded) this.setData({ refreshing: false }); }
  },
  trackScroll(e) { this.scrollTop = e.detail.scrollTop; },
  scrollStart() {
    this.setData({ itemsTop: this.scrollTop || 0 }, () => this.setData({ itemsTop: 0 }));
  },
  render() {
    if (!this.visible) return;
    const view = app.moving.snapshot(this.selected);
    const scene = view.scene;
    const changed = this.data.owner !== view.owner || (this.data.scene && this.data.scene.id) !== (scene && scene.id);
    this.selected = scene && scene.id;
    if (changed || view.blocked || !scene || (scene.phase !== 'packing' && !this.data.decisionUndo)) {
      this.clearUndo();
    } else if ((this.data.undo && !this.canUndo(view)) || (this.data.decisionUndo && !this.canUndoDecision(view))) this.clearUndo();
    if (view.blocked) {
      if (!this.data.blocked || this.data.blockedID !== view.blockedID ||
          (view.conflict && view.conflict.key !== (this.data.conflict || {}).key)) {
        this.setData({ deferred: false, detailsOpen: true });
      }
      this.setData({ error: '' });
    }
    const reset = changed || !scene || this.data.scene.phase !== scene.phase;
    if (reset || view.blocked) this.cancelPanel();
    if (reset) this.scrollStart();
    const list = scene ? filterList(scene, reset ? {} : this.data.list) : null;
    const layout = scene ? boxLayout(scene, list, reset || view.blocked ? '' : this.data.box) : null;
    const title = scene && !this.data.settings ? scene.title + ' · ' + scene.phaseName : '搬家清单';
    const displayBox = reset || view.blocked ? '' : boxDisplay(this.data.box);
    if (wx.setNavigationBarTitle && this.navTitle !== title) {
      wx.setNavigationBarTitle({ title });
      this.navTitle = title;
    }
    const autoSelect = scene && scene.phase === 'unpacking' && layout.current;
    const center = autoSelect && this.data.box !== autoSelect.code;
    this.setData({ ...view, list, layout, ...(reset || view.blocked ? { box: '', existingBox: false, needBox: false, railTop: 0 } : {}),
      ...(autoSelect ? { box: autoSelect.code } : {}), shortID: view.owner.slice(0, 8), boxDisplay: autoSelect ? boxDisplay(autoSelect.code) : displayBox,
      phaseIndex: scene ? phases.indexOf(scene.phase) : 0, localMode: !!view.localMode }, () => {
      if (center) this.centerBox(autoSelect.code);
    });
  },
  async refresh() {
    if (this.data.syncing || this.unloaded) return;
    this.setData({ syncing: true, error: '' });
    try {
      await app.moving.sync();
      if (this.visible) this.setData({ unreachable: false });
    } catch (err) {
      if (this.visible) this.setData({ error: err.message, unreachable: !!err.offline });
    }
    finally {
      if (!this.unloaded) this.setData({ syncing: false });
      this.render();
      const preview = this.data.pendingAdvance;
      if (this.visible && !this.data.settings && !this.data.panel && preview && preview.id !== this.shownPreview) this.confirmAdvance();
    }
  },
  toggleDetails() { this.setData({ detailsOpen: !this.data.detailsOpen }); },
  continueAdvance() {
    if (this.data.syncing || this.data.connecting) return;
    if (!this.data.connected) {
      this.setData({ settings: true });
      this.render();
    } else if (this.data.pendingAdvance) this.confirmAdvance();
    else this.refresh();
  },
  toggleSettings() {
    this.pat = '';
    this.setData({ settings: !this.data.settings, detailsOpen: false });
    this.render();
  },
  inputToken(e) { this.pat = e.detail.value; },
  enterServerMode() {
    if (this.data.syncing || this.data.connecting) return;
    try {
      app.moving.switchMode('server');
      this.selected = null;
      this.setData({ localMode: false, settings: true, box: '', existingBox: false, error: '' });
      this.render();
    } catch (err) { toast(err.message); }
  },
  enterLocalMode() {
    if (this.data.syncing || this.data.connecting) return;
    try {
      app.moving.switchMode('local');
      this.selected = null;
      this.setData({ localMode: true, settings: false, box: '', existingBox: false, error: '' });
      this.render();
    } catch (err) { toast(err.message); }
  },
  inputLocalTitle(e) { this.setData({ draftTitle: e.detail.value }); },
  inputLocalItems(e) { this.setData({ draftItems: e.detail.value }); },
  createLocalScene() {
    const title = (this.data.draftTitle || '').trim();
    const text = (this.data.draftItems || '').trim();
    if (!title || !text) return toast('请输入搬家名称和物品');
    const items = parseLocalDraft(text);
    if (!items.length) return toast('至少录入一件物品');
    const lines = items.map(item => `${item.name} ×${item.quantity}${item.unit}${item.spec ? ' · ' + item.spec : ''}${item.room ? ' · ' + item.room : ''}${item.fragile ? ' · 易碎' : ''}${item.valuable ? ' · 贵重' : ''}`);
    this.pendingDraft = { title, items };
    this.setData({ draftPreview: { lines, total: items.reduce((n, item) => n + item.quantity, 0) } });
  },
  cancelDraft() {
    this.pendingDraft = null;
    this.setData({ draftPreview: null });
  },
  confirmDraft() {
    if (!this.pendingDraft || !this.visible || !this.data.localMode) return;
    try {
      const { title, items } = this.pendingDraft;
      this.selected = app.moving.createLocalScene(title, items);
      this.cancelDraft();
      this.setData({ settings: false, draftTitle: '', draftItems: '', box: '', existingBox: false });
      this.render();
      toast('已保存到这台手机');
    } catch (err) { toast(err.message); }
  },
  retryLocalInit() {
    try {
      app.moving.retryLocalInit();
      this.render();
      toast('本机搬家已准备好');
    } catch (err) { toast(err.message); }
  },
  backupText() {
    const backup = app.moving.localBackup();
    return JSON.stringify(backup);
  },
  exportBackup() {
    let text;
    try { text = this.backupText(); }
    catch (err) { return toast(err.message); }
    if (!wx.env || !wx.env.USER_DATA_PATH || typeof wx.getFileSystemManager !== 'function' || typeof wx.shareFileMessage !== 'function') {
      return toast('文件备份不可用，请使用复制备份备用');
    }
    // Keep one sandbox file. shareFileMessage (2.16.1) must be called from
    // a user tap, not from an asynchronous writeFile completion callback.
    const filePath = wx.env.USER_DATA_PATH + '/qingdan-moving-backup.json';
    this.setData({ writingBackup: true });
    const fail = () => {
      this.setData({ writingBackup: false });
      toast('备份文件写入失败，请检查本机空间');
    };
    try {
      wx.getFileSystemManager().writeFile({ filePath, data: text, encoding: 'utf8', success: () => {
        if (!this.unloaded) this.setData({ writingBackup: false, backupFile: filePath });
      }, fail });
    } catch (err) { fail(); }
  },
  closeBackup() { this.setData({ backupFile: '' }); },
  backupSaved(message) {
    try { app.moving.markLocalBackup(); }
    catch (err) { return toast('已导出，但备份时间未保存'); }
    this.render();
    toast(message);
  },
  shareBackup() {
    if (!this.data.backupFile || !app.moving.localMode) return;
    const fail = () => toast('转发失败或已取消，请重试或用剪贴板备份');
    try {
      wx.shareFileMessage({ filePath: this.data.backupFile, fileName: `qingdan-moving-${Date.now()}.json`,
        success: () => { this.closeBackup(); this.backupSaved('请在微信聊天中确认备份已保存'); }, fail });
    } catch (err) { fail(); }
  },
  copyBackup() {
    let text;
    try { text = this.backupText(); }
    catch (err) { return toast(err.message); }
    if (typeof wx.setClipboardData !== 'function' || typeof wx.getClipboardData !== 'function') return toast('剪贴板不可用，请使用文件备份');
    wx.setClipboardData({ data: text, success: () => wx.getClipboardData({ success: ({ data }) => {
      if (typeof data !== 'string' || data.length !== text.length || data !== text) return toast('复制内容不完整，请改用文件备份');
      this.backupSaved('备份已复制，可粘贴保存');
    }, fail: () => toast('无法核对复制内容，请改用文件备份') }), fail: () => toast('备份复制失败，请使用文件备份') });
  },
  parseBackupText(text, source) {
    let backup;
    try { backup = JSON.parse(text || ''); } catch (err) { return toast(source + '不是有效备份'); }
    let incoming;
    try { incoming = app.moving.previewLocalRestore(backup); }
    catch (err) { return wx.showModal({ title: '无法恢复', content: err.message, showCancel: false }); }
    const current = app.moving.snapshot().localSummary;
    const incomingIDs = new Set(incoming.ids);
    const disappearing = current.titles.filter((title, i) => !incomingIDs.has(current.ids[i]));
    const disappearedText = disappearing.length ? '\n将消失的清单：' + disappearing.join('、') : '';
    const content = `当前手机：${current.scenes} 份清单、${current.entries} 件物品\n恢复后：${incoming.scenes} 份清单、${incoming.entries} 件物品${disappearedText}\n箱子 ${incoming.boxes} 个 · 待处理操作 ${incoming.queued} 项。普通清单不会改变。`;
    wx.showModal({ title: '恢复本机搬家备份', content, confirmText: '覆盖恢复', success: ({ confirm }) => {
      if (!confirm || !this.visible) return;
      try {
        const result = app.moving.localRestore(backup);
        this.afterRestore();
        toast(`已恢复 ${result.scenes} 份清单，可撤销一次`);
      } catch (err) { toast('未恢复，请检查本机剩余空间'); }
    } });
  },
  afterRestore() {
    this.clearUndo();
    this.selected = null;
    this.setData({ settings: false, box: '', existingBox: false });
    this.render();
    this.refresh();
  },
  restoreBackup() {
    // chooseMessageFile 2.5.0, extension filtering 2.6.0.
    if (typeof wx.chooseMessageFile !== 'function' || typeof wx.getFileSystemManager !== 'function') return toast('文件选择不可用，请使用复制备份备用');
    try {
      wx.chooseMessageFile({ count: 1, type: 'file', extension: ['json'], success: ({ tempFiles }) => {
        const file = tempFiles && tempFiles[0];
        if (!file || !file.path) return toast('没有选择备份文件');
        try {
          wx.getFileSystemManager().readFile({ filePath: file.path, encoding: 'utf8', success: ({ data }) => this.parseBackupText(data, '文件'), fail: () => toast('读取备份文件失败') });
        } catch (err) { toast('读取备份文件失败'); }
      }, fail: () => toast('选择文件失败或已取消，请重试') });
    } catch (err) { toast('打开备份文件失败'); }
  },
  restoreClipboardBackup() {
    if (typeof wx.getClipboardData !== 'function') return toast('剪贴板不可用，请选择备份文件');
    wx.getClipboardData({ success: ({ data }) => this.parseBackupText(data, '剪贴板'), fail: () => toast('读取备份失败，请选择备份文件') });
  },
  undoRestore() {
    wx.showModal({ title: '撤销恢复？', content: '将回到上次恢复前的搬家清单，恢复后新做的修改也会撤销。', confirmText: '撤销恢复',
      success: ({ confirm }) => {
        if (!confirm || !this.visible) return;
        try {
          const result = app.moving.localUndoRestore();
          this.afterRestore();
          toast(`已撤销恢复，回到 ${result.scenes} 份清单`);
        } catch (err) { toast(err.message); }
      } });
  },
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
    try {
      if (!this.data.localMode) app.moving.disconnect();
      app.moving.switchMode('local');
      this.selected = null;
      this.setData({ localMode: true, settings: false, box: '', existingBox: false, error: '' });
      this.render();
    } catch (err) { toast(err.message); }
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
    this.openPanel({ title: '确认服务器预览', confirmText: '确认同步', content: '「' + preview.title + '」将进入「' + preview.next + '」。' + summary + '确认同步？',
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
    this.setData({ box: '', existingBox: false, detailsOpen: false });
    this.render();
  },
  filter(changes) {
    const { scene, box } = this.data;
    if (!scene) return;
    const list = filterList(scene, changes);
    this.setData({ list, layout: boxLayout(scene, list, box) });
  },
  search(e) { this.filter({ ...this.data.list, query: e.detail.value }); },
  chooseRoom(e) { this.filter({ ...this.data.list, room: this.data.list.options[Number(e.detail.value)] }); },
  clearFilters() { this.filter({}); },
  toggleFilter(e) {
    const key = e.currentTarget.dataset.key;
    this.filter({ ...this.data.list, [key]: !this.data.list[key] });
  },
  openPanel({ success, ...panel }) {
    if (!this.visible) return;
    this.panelAction = success;
    this.draft = '';
    this.setData({ panel, keyboard: 0 });
  },
  cancelPanel() {
    this.panelAction = null;
    if (this.data.panel && !this.unloaded) this.setData({ panel: null, keyboard: 0 });
  },
  confirmPanel() {
    const action = this.panelAction;
    this.cancelPanel();
    if (action && this.visible) action({ confirm: true, content: this.draft });
  },
  moveToBox(e) {
    this.draft = e.currentTarget.dataset.code;
    this.confirmPanel();
  },
  editDraft(e) { this.draft = e.detail.value; },
  keyboardClosed() { this.setData({ keyboard: 0 }); },
  keyboardChanged(e) { this.setData({ keyboard: e.detail.height }); },
  inputBox(e) { this.selectCode(e.detail.value.trim(), false); },
  newBox() {
    const { owner, scene } = this.data;
    this.openPanel({ title: '新箱', editable: true, confirmText: '使用新箱', placeholderText: '输入箱号，如 A01，首次装入时创建',
      success: ({ confirm, content }) => {
        if (!confirm || !this.visible || this.data.owner !== owner || this.data.blocked || !this.data.scene ||
            this.data.scene.id !== scene.id || this.data.scene.phase !== 'packing') return;
        const code = (content || '').trim();
        if (!code || code.length > 24) return toast('请输入 1 至 24 个字符的箱号');
        if (this.data.scene.boxList.some(b => b.code === code)) return toast('箱号已存在，请直接选箱');
        this.inputBox({ detail: { value: code } });
      } });
  },
  chooseBox(e) { this.selectCode(e.currentTarget.dataset.code, true); },
  showBoxName() {
    if (this.data.box) wx.showModal({ title: '当前箱号', content: this.data.box, showCancel: false, confirmText: '知道了' });
  },
  selectCode(box, existingBox) {
    const { scene, list } = this.data;
    const layout = boxLayout(scene, list, box);
    this.setData({ box, boxDisplay: boxDisplay(box), existingBox, layout, needBox: false });
    if (scene.phase === 'unpacking') this.scrollStart();
    this.centerBox(box);
  },
  centerBox(box) {
    if (!this.visible || !this.data.layout) return;
    const index = this.data.layout.rail.findIndex(item => item.code === box);
    if (index < 0 || !this.createSelectorQuery) return;
    this.createSelectorQuery().select('.rail').boundingClientRect(rect => {
      if (rect && this.visible && this.data.box === box) this.setData({ railTop: Math.max(0, 64 * index + 32 - rect.height / 2) });
    }).exec();
  },
  clearUndo() {
    if ((this.data.undo || this.data.decisionUndo) && !this.unloaded) this.setData({ undo: null, decisionUndo: null });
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
  },
  canUndo(view) {
    const undo = this.data.undo;
    if (!undo || view.blocked || view.owner !== undo.owner || !view.scene || view.scene.id !== undo.scene) return false;
    return undo.members.every(({ id, version }) => {
      const row = packedRow(view.scene, id, undo.code);
      return row && (row.projectedVersion || row.version) === version;
    });
  },
  canUndoDecision(view) {
    const undo = this.data.decisionUndo;
    if (!undo || !view.localMode || view.blocked || view.owner !== undo.owner || !view.scene ||
        view.scene.id !== undo.scene || view.scene.phase !== 'sorting') return false;
    const rows = new Map();
    for (const group of view.scene.groups) for (const row of group.rows) rows.set(row.id, row);
    return undo.members.every(({ id, version }) => {
      const row = rows.get(id);
      return row && row.decision === 'keep' && (row.projectedVersion || row.version) === version;
    });
  },
  undoDecision() {
    const undo = this.data.decisionUndo;
    if (!this.canUndoDecision(app.moving.snapshot(this.selected))) {
      this.clearUndo();
      return toast('进度已变化，请重新核对');
    }
    this.submit(intent(this.data, 'scene'), undo.members.map(({ id }) => ({ id, patch: { decision: 'undecided' } })));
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
      this.clearUndo();
      this.render();
      if (!undoIds && updates && updates[0].patch.pack_status === 'packed') this.offerUndo(action);
      this.refresh();
      return true;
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
    const title = [row.title, ...new Set([row.spec, row.distinction].filter(Boolean))].join(' ');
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
    wx.showModal({ title: '补充区别（仅本次搬家）', editable: true, content: row.distinction || '', placeholderText: '如：65W 白色或手机用',
      success: ({ confirm, content }) => {
        if (!confirm || !this.visible) return;
        const distinction = (content || '').trim();
        if (!distinction || Array.from(distinction).length > 60) return toast('请输入 1 至 60 个字');
        const latest = find(app.moving.snapshot(this.selected).scene);
        if (!latest || latest.distinction !== row.distinction) return toast('区别已变化，请重新核对');
        if (distinction !== row.distinction) this.submit(action, [{ id, patch: { distinction } }]);
      } });
  },
  longRow(e) {
    const { id } = e.currentTarget.dataset;
    const { scene } = this.data;
    if (!scene) return;
    const group = scene.groups.find(g => g.rows.some(r => r.id === id));
    if (!group) return;
    const row = group.rows.find(r => r.id === id);
    const action = intent(this.data, 'row', id);
    const carry = action && scene.phase === 'packing' && row.pending;
    this.openPanel({ title: row.title, content: [row.spec, row.distinction].filter(Boolean).join(' '),
      confirmText: carry ? '随身带' : '知道了', success: () => {
        if (carry) this.submit(action, [{ id, patch: { pack_status: 'skipped' } }]);
      } });
  },
  quickCheck(e) {
    const { id, outcome } = e.currentTarget.dataset;
    const action = intent(this.data, 'row', id);
    if (!action || action.guard.phase !== 'unpacking' || !['ok', 'damaged', 'missing'].includes(outcome) ||
        !action.guard.rows.length || action.guard.rows.some(r => r.code !== this.data.box || r.status !== 'pending')) return;
    this.submit(action, [{ id, patch: { unpack_status: outcome } }]);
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
      if (!ask && row.status === 'pending') {
        if (box) return pack();
        this.setData({ needBox: true, pulse: true });
        clearTimeout(this.pulseTimer);
        this.pulseTimer = setTimeout(() => { if (this.visible) this.setData({ pulse: false }); }, 400);
        return;
      }
      const choices = scene.boxList.filter(b => b.code !== row.code);
      const options = ['随身带', '放回没装'];
      if (choices.length) options.unshift('装入别的箱');
      if (box && box !== row.code) options.unshift('装入 ' + box);
      wx.showActionSheet({ itemList: options, success: ({ tapIndex }) => {
        if (!this.visible) return;
        const choice = options[tapIndex];
        if (choice === '装入别的箱') {
          this.openPanel({ title: '装入别的箱', choices, success: ({ content }) => {
            if (!choices.some(b => b.code === content) || !this.data.scene ||
                this.data.scene.id !== scene.id || this.data.owner !== action.owner || this.data.blocked ||
                !this.data.scene.boxList.some(b => b.code === content)) return toast('进度已变化，请重新核对');
            this.selectCode(content, true);
            this.submit({ ...action, box: content, existingBox: true }, [{ id, patch: { pack_status: 'packed', existing_box: content } }]);
          } });
        } else if (choice === '随身带' || choice === '放回没装') {
          update({ pack_status: choice === '随身带' ? 'skipped' : 'pending' });
        } else if (box && choice === '装入 ' + box) pack();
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
    this.openPanel({ title: '整箱核对', confirmText: '确定', content: scope + '将 ' + code + ' 剩余 ' + count + ' 件标为完好？已记录的异常会保留。',
      success: ({ confirm }) => { if (confirm) this.submit(action, null, () => this.askBox(code)); } });
  },
  carryRemaining() {
    const scene = this.data.scene;
    if (!this.data.localMode || !scene || scene.phase !== 'sorting' || this.data.blocked) return;
    const rows = [];
    for (const group of scene.groups) for (const row of group.rows) {
      if (row.decision === 'undecided') rows.push(row);
    }
    if (!rows.length) return toast('没有待处理物品');
    const action = intent(this.data, 'scene');
    const members = rows.map(row => ({ id: row.id, version: (row.projectedVersion || row.version) + 1 }));
    if (this.submit(action, rows.map(({ id }) => ({ id, patch: { decision: 'keep' } })))) {
      this.setData({ decisionUndo: { owner: action.owner, scene: scene.id, members } });
    }
  },
  advance() {
    const scene = this.data.scene;
    if (!scene || scene.phase === 'done' || scene.completed < scene.total) return;
    const action = intent(this.data, 'scene');
    const next = phaseNames[this.data.phaseIndex + 1];
    const local = !!this.data.localMode;
    const offline = !this.data.connected || this.data.offline || this.data.unreachable;
    let reminder = '';
    if (local && !this.data.localBackupAt && !this.backupReminderShown) {
      this.backupReminderShown = true;
      reminder = '还没有备份，建议先点页面上的备份；这次仍可继续。';
    }
    this.openPanel({ title: '开始' + next + '？', stats: this.data.layout.stats,
      confirmText: local ? '进入' + next : offline ? '先在本机进入' : '进入' + next,
      content: '进入后不能再改上一阶段记录。' + (local ? '本机模式会继续保存在这台手机。' + reminder : offline ? '先在本机记录，联网后再核对。' : '本机先进入，再核对服务器预览。'),
      success: ({ confirm }) => { if (confirm) this.submit(action, null, () => this.advance()); },
    });
  },
});
