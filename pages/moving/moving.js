const { phases, phaseNames, labels } = require('../../utils/moving');
const store = require('../../utils/store');
const app = getApp();
const decisions = ['keep', 'sell', 'discard', 'donate', 'give_away', 'undecided'];
const outcomes = ['ok', 'damaged', 'missing', 'found_later', 'pending'];

function toast(title) {
  wx.showToast({ title, icon: 'none' });
}

Page({
  data: {
    settings: false, syncing: false, error: '', scene: null, scenes: [],
    phases, phaseNames, box: '', hasLegacy: false, connecting: false,
  },
  onLoad(options) {
    this.setData({ settings: !!options.settings, hasLegacy: !!(store.get('checklists') || []).length });
  },
  onShow() {
    this.visible = true;
    app.movingRefresh = () => this.refresh();
    this.render();
    this.refresh();
  },
  onHide() { this.leave(); },
  onUnload() { this.unloaded = true; this.leave(); },
  leave() {
    this.visible = false;
    this.pat = '';
    app.movingRefresh = null;
  },
  onPullDownRefresh() {
    this.refresh().finally(() => wx.stopPullDownRefresh());
  },
  render() {
    if (!this.visible) return;
    const view = app.moving.snapshot(this.selected);
    const scene = view.scene;
    this.selected = scene && scene.id;
    this.setData({ ...view, shortID: view.owner.slice(0, 8),
      phaseIndex: scene ? phases.indexOf(scene.phase) : 0,
      progress: scene && scene.total ? Math.round(100 * scene.completed / scene.total) : 0 });
  },
  async refresh() {
    if (this.data.syncing || this.unloaded) return;
    this.setData({ syncing: true, error: '' });
    try { await app.moving.sync(); }
    catch (err) { if (this.visible) this.setData({ error: err.message }); }
    finally {
      if (!this.unloaded) this.setData({ syncing: false });
      this.render();
    }
  },
  toggleSettings() {
    this.pat = '';
    this.setData({ settings: !this.data.settings });
  },
  inputToken(e) { this.pat = e.detail.value; },
  async connect() {
    if (this.data.connecting || this.data.syncing) return;
    this.setData({ connecting: true });
    try {
      await app.moving.connect(this.pat || '');
      if (this.unloaded) return;
      this.pat = '';
      this.selected = null;
      this.setData({ settings: false, box: '' });
      this.render();
      await this.refresh();
      if (this.visible && !this.data.obsolete && !this.data.migrated && this.data.hasLegacy && !store.get('moving_prompt:' + this.data.owner)) {
        store.set('moving_prompt:' + this.data.owner, true);
        this.migrate();
      }
    } catch (err) { toast(err.message); }
    finally { if (!this.unloaded) this.setData({ connecting: false }); }
  },
  disconnect() {
    if (this.data.syncing) return;
    app.moving.disconnect();
    this.setData({ box: '', error: '' });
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
    if (!preview) return;
    const report = preview.report;
    const summary = report ? ' 丢失 ' + report.missing.length + '，损坏 ' + report.damaged.length + '，未处理 ' + report.undisposed.length + '。' : '';
    wx.showModal({ title: '确认服务器预览', content: '「' + preview.title + '」将进入「' + preview.next + '」。' + summary + '确认同步？',
      success: ({ confirm }) => {
        if (!confirm || !this.visible) return;
        try { app.moving.approveAdvance(preview.id); this.refresh(); } catch (err) { toast(err.message); }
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
  resolveConflict() {
    const { blockedID, discardList, owner } = this.data;
    wx.showModal({ title: '以服务器为准',
      content: '放弃上方列出的 ' + discardList.length + ' 条操作，重新获取进度？其余操作会保留。请在最新进度上重新勾选。',
      confirmText: '放弃并刷新', cancelText: '稍后', success: async ({ confirm }) => {
        if (!confirm || !this.visible || this.data.owner !== owner || this.data.syncing) return;
        this.setData({ syncing: true });
        try { await app.moving.resetBlocked('server', blockedID); }
        catch (err) { toast(err.message); return; }
        finally { if (!this.unloaded) this.setData({ syncing: false }); }
        if (this.visible) { this.render(); this.refresh(); }
      } });
  },
  chooseScene(e) {
    this.selected = this.data.scenes[Number(e.detail.value)].id;
    this.setData({ box: '' });
    this.render();
  },
  inputBox(e) { this.setData({ box: e.detail.value }); },
  chooseBox(e) { this.setData({ box: e.currentTarget.dataset.code }); },
  change(updates) {
    try { app.moving.enqueue(updates); this.render(); this.refresh(); }
    catch (err) { toast(err.message); }
  },
  onRow(e) {
    const { id } = e.currentTarget.dataset;
    const scene = this.data.scene;
    const phase = scene.phase;
    if (phase === 'done') return;
    const row = scene.groups.reduce((all, g) => all.concat(g.rows), []).find(r => r.id === id);
    const update = patch => this.change([{ id, patch }]);
    if (!row) return;
    if (phase === 'packing') {
      const box = this.data.box.trim();
      if (row.pack_status === 'pending' && box) return update({ pack_status: 'packed', box });
      const options = ['随身带', '恢复待打包'];
      if (box) options.unshift('装入 ' + box);
      wx.showActionSheet({ itemList: options, success: ({ tapIndex }) => {
        if (box && tapIndex === 0) return update({ pack_status: 'packed', box });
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
  dispose(e) {
    const { id, disposed } = e.currentTarget.dataset;
    this.change([{ id, patch: { disposed: !disposed } }]);
  },
  checkAll(e) {
    const group = this.data.scene.groups[e.currentTarget.dataset.index];
    const updates = group.rows.filter(r => r.pending).map(r => ({ id: r.id, patch: { unpack_status: 'ok' } }));
    if (!updates.length) return;
    wx.showModal({ title: '整箱核对', content: '将 ' + group.title + ' 剩余 ' + updates.length + ' 件标为完好？已记录的异常会保留。',
      success: ({ confirm }) => { if (confirm) this.change(updates); } });
  },
  advance() {
    const scene = this.data.scene;
    const next = phaseNames[this.data.phaseIndex + 1];
    wx.showModal({ title: '结束' + scene.phaseName, content: '进入「' + next + '」后，不能再修改上一阶段。确认继续？',
      success: ({ confirm }) => {
        if (!confirm) return;
        try { app.moving.advance(scene.id, scene.phase); this.render(); this.refresh(); }
        catch (err) { toast(err.message); }
      },
    });
  },
});
