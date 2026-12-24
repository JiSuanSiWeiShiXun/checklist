const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const items = require('./items');
const exportFile = require('../../utils/export-file');
const { vibrateOnCheck } = require('../../utils/haptics');
const { onShareAppMessage } = require('../../utils/recommend');

const cloud = require('../../utils/cloud');
const share = require('../../utils/share');
const { methods } = require('../../utils/account');

Page({
  ...methods,
  onCloud(changed, forks) {
    const copy = forks.get(this.listId);
    if (copy) this.listId = copy.id;
    if (changed) this.onShow();
  },
  onSend() {
    this.onCloseSheet();
    if (!cloud.enabled()) return this.setData({ account: 'login' });
    this.afterLogin();
  },
  afterLogin() {
    let name = '';
    try { name = wx.getStorageSync('shareSenderName') || ''; } catch (_) {}
    const sdk = (wx.getDeviceInfo && wx.getDeviceInfo().SDKVersion) || '';
    const parts = sdk.split('.').map(Number);
    const nicknameInput = parts.length >= 2 && (parts[0] > 2 || parts[0] === 2 && parts[1] >= 21);
    this.setData({ sheet: 'share', notes: false, senderName: name, nameInputType: nicknameInput ? 'nickname' : 'text', shareCount: items.leaves(this.list.items).length });
    this.prepareCard();
  },
  onNameInput(e) { this.setData({ senderName: e.detail.value || '' }); },
  onNameBlur(e) {
    const name = String((e && e.detail && e.detail.value) || this.data.senderName || '').trim();
    this.setData({ senderName: name });
    try { wx.setStorageSync('shareSenderName', name); } catch (_) {}
    if (this._namePrepared !== name) { this._namePrepared = name; this.prepareCard(); }
  },
  onNicknameReview(e) {
    if (!e || !e.detail || e.detail.pass !== false) return;
    this.setData({ senderName: '' });
    try { wx.setStorageSync('shareSenderName', ''); } catch (_) {}
    if (this._namePrepared !== '') { this._namePrepared = ''; this.prepareCard(); }
  },
  onClearName() {
    this.setData({ senderName: '' });
    try { wx.setStorageSync('shareSenderName', ''); } catch (_) {}
    if (this._namePrepared !== '') { this._namePrepared = ''; this.prepareCard(); }
  },
  toggleNotes(e) { this.setData({ notes: e.detail.value }); this.prepareCard(); },
  // WeChat falls back to the default card after three seconds. Never enable
  // the native picker until the exact note selection has passed review.
  async prepareCard() {
    const request = this.cardRequest = {};
    const list = this.list, notes = this.data.notes;
    this.card = null;
    this.setData({ ready: false, shareError: '' });
    try {
      const { copy, path } = await share.create(list, notes, this.data.senderName);
      const leaves = items.leaves(copy.items);
      const imageUrl = await share.preview(leaves, { title: copy.title, count: leaves.length });
      if (request !== this.cardRequest || this.data.sheet !== 'share') return;
      this.card = { title: share.cardTitle(copy.title, leaves.length, copy.name), path, imageUrl };
      this.setData({ ready: true });
    } catch (e) {
      const errors = { 413: '内容太长，暂时发不了', 507: '分享空间已满，请稍后再试' };
      if (request === this.cardRequest) this.setData({ shareError: errors[e.statusCode] || '未生成副本，点此重试' });
    }
  },
  onShareAppMessage({ from } = {}) {
    return from === 'button' && this.data.sheet === 'share' && this.card ? this.card : onShareAppMessage();
  },

  data: {
    title: '', description: '', rows: [], statusBarHeight: 0,
    tab: '', move: null, sheet: '', destinations: items.destinations,
    newItemTitle: '', addUnder: null, focusInput: false, keyboardHeight: 0, newBox: '',
    showEditDialog: false, editTitle: '', editDescription: '', senderName: '', nameInputType: 'text',
  },

  onLoad({ id }) {
    this.list = null;
    this.listId = id;
    this.folded = [];
    this.setData({ statusBarHeight: wx.getSystemInfoSync().statusBarHeight });
  },

  onShow() {
    if (this.list && (this.data.sheet || this.data.showEditDialog || this.data.newItemTitle || this.data.addUnder)) return;
    try {
      const list = this._findList(readChecklists());
      this._render(list, list.move ? this.data.tab : '');
    } catch (e) {
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
    }
  },

  _findList(lists) {
    const list = lists.find(c => c.id === this.listId);
    if (!list) throw new Error('清单不存在');
    if (list.items === undefined) list.items = []; // Older empty lists can omit items.
    return list;
  },

  _render(list, tab) {
    this.list = list;
    const view = items.view(list, tab, this.folded);
    const target = this.data.addUnder && view.rows.find(row => row.id === this.data.addUnder.id);
    this.setData({
      title: list.title, description: list.description || '', move: list.move || null, tab,
      addUnder: target && (tab === '' || tab === 'sort') ? { id: target.id, title: target.title } : null,
      ...view,
    });
  },

  _change(edit, tab = this.data.tab, seen = this.list, deleting = false) {
    let list;
    try {
      const saved = writeChecklists({ seen: [seen], deleting, edit: ([copy]) => {
        if (!copy.items) copy.items = [];
        if (edit(copy) === false) return false;
        items.updateChecks(copy.items);
        copy.updatedAt = Date.now();
        return [copy];
      }});
      if (!saved) return false;
      list = saved[0];
      this.listId = list.id;
    } catch (e) {
      if (deleting) { this.onCloseSheet(); this.onShow(); }
      showError(e);
      return false;
    }
    this._render(list, tab);
    return true;
  },

  onBack() { wx.navigateBack(); },
  stopPropagation() {},
  onCloseSheet() { this.setData({ sheet: '' }); },
  onMore() { this.setData({ sheet: 'more' }); },

  onMove() {
    const tab = this.list.move ? this.list.move.tab : 'sort';
    this._change(list => {
      if (!list.move) list.move = { tab, box: '单独搬', boxes: ['单独搬'] };
    }, tab);
  },

  onTab(e) {
    const { tab } = e.currentTarget.dataset;
    if (this._change(list => { list.move.tab = tab; }, tab)) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onPause() {
    this.onCloseSheet();
    this._render(this.list, '');
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onBoxes() { this.setData({ sheet: 'box', newBox: '' }); },
  onBoxInput(e) { this.setData({ newBox: e.detail.value }); },
  onChooseBox(e) {
    const name = e.currentTarget.dataset.name || this.data.newBox.trim();
    if (!name) return wx.showToast({ title: '请输入箱子名称', icon: 'none' });
    if (this._change(({ move }) => {
      if (!move.boxes.includes(name)) move.boxes.push(name);
      move.box = name;
    })) this.onCloseSheet();
  },

  onFoldBox(e) {
    const { name } = e.currentTarget.dataset;
    if (this.folded.includes(name)) this.folded = this.folded.filter(x => x !== name);
    else this.folded.push(name);
    this._render(this.list, this.data.tab);
  },

  onSummary() { this.setData({ sheet: 'summary', summary: items.summary(this.list.items) }); },
  onFinish() {
    if (!this._change(items.finish, '')) return;
    this.folded = [];
    this.onCloseSheet();
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onNewItemInput(e) { this.setData({ newItemTitle: e.detail.value }); },
  onKeyboard(e) {
    const height = e.detail.height || 0;
    this.setData({ keyboardHeight: height }, () => {
      if (!this.data.addUnder) return;
      // Only reveal the inline field if it would actually be covered.
      const query = wx.createSelectorQuery();
      query.select('.inline-input').boundingClientRect();
      query.selectViewport().scrollOffset();
      query.exec(([field, viewport]) => {
        if (!field || this.data.keyboardHeight !== height) return;
        const covered = field.bottom + height - wx.getWindowInfo().windowHeight;
        if (covered > 0) wx.pageScrollTo({ scrollTop: viewport.scrollTop + covered, duration: 0 });
      });
    });
  },
  onBlur() { this.setData({ focusInput: false, keyboardHeight: 0 }); },
  onCancelUnder() { this.setData({ addUnder: null, focusInput: false, keyboardHeight: 0 }); },
  onAddUnder(e) {
    const id = e.detail.id || this.data.editing.id;
    const { node } = items.locate(this.list.items, id);
    const tab = this.data.tab ? 'sort' : '';
    if (tab !== this.data.tab && !this._change(list => { list.move.tab = tab; }, tab)) return;
    this.setData({ addUnder: { id, title: node.title }, sheet: '', focusInput: true });
  },

  onAddItem(e) {
    const { newItemTitle, addUnder, tab } = this.data;
    const value = e && e.type === 'confirm' && typeof e.detail.value === 'string' ? e.detail.value : newItemTitle;
    const titles = value.split(/[、，,\r\n]/).map(s => s.trim()).filter(Boolean);
    if (!titles.length) return wx.showToast({ title: '请输入内容', icon: 'none' });
    if (!this._change(list => items.add(list, titles, addUnder && addUnder.id, tab))) return;
    this.setData({ newItemTitle: '', focusInput: true });
    if (tab === 'pack' || tab === 'arrive') {
      wx.showToast({ title: '已加入，原来的清单里也有了', icon: 'none' });
    }
  },

  onToggle(e) {
    let checked;
    const saved = this._change(list => {
      const { node } = items.locate(list.items, e.detail.id);
      checked = items.toggle(node, this.data.tab, list.move && list.move.box);
    });
    if (saved && checked) vibrateOnCheck();
  },

  onCollapse(e) {
    this._change(list => {
      const { node } = items.locate(list.items, e.detail.id);
      node.collapsed = !node.collapsed;
    });
  },

  onCondition(e) {
    this._change(list => {
      const { node } = items.locate(list.items, e.detail.id);
      items.toggleCondition(node);
    });
  },

  onEditItem(e) {
    const { id, destinationOnly } = e.detail;
    const { node, parent } = items.locate(this.list.items, id);
    this.setData({
      sheet: destinationOnly ? 'destination' : 'item',
      editing: { id, title: node.title, note: node.note || '', group: items.group(node),
        parentId: parent ? parent.id : '', destination: node.destination || '带走' },
      groups: items.groupsFor(this.list.items, id),
    });
  },

  onItemInput(e) {
    const { field } = e.currentTarget.dataset;
    const value = e.detail.value.trim();
    if (field === 'title' && !value) return;
    this._change(list => { items.locate(list.items, this.data.editing.id).node[field] = value; });
  },

  onDestination(e) {
    const { value } = e.currentTarget.dataset;
    if (!this._change(list => items.setDestination(items.locate(list.items, this.data.editing.id).node, value))) return;
    this.setData({ 'editing.destination': value });
    if (this.data.sheet === 'destination') this.onCloseSheet();
  },

  onRegroup(e) {
    const { id } = e.currentTarget.dataset;
    const itemId = this.data.editing.id;
    if (this._change(list => items.regroup(list.items, itemId, id))) {
      this.onEditItem({ detail: { id: itemId } });
    }
  },

  onDeleteItem() {
    const seen = this.list;
    const { id } = this.data.editing;
    const { node } = items.locate(this.list.items, id);
    wx.showModal({
      confirmColor: '#111111',
      title: '删除项目',
      content: `删除「${node.title}」${items.group(node) ? '和下面的所有项目' : ''}？`,
      confirmText: '删除',
      success: res => {
        if (res.confirm && this._change(list => {
          items.detach(items.locate(list.items, id));
        }, this.data.tab, seen, true)) this.onCloseSheet();
      },
    });
  },

  onEditChecklist() {
    this.setData({ sheet: '', showEditDialog: true, editTitle: this.list.title, editDescription: this.list.description || '' });
  },
  onEditTitleInput(e) { this.setData({ editTitle: e.detail.value }); },
  onEditDescInput(e) { this.setData({ editDescription: e.detail.value }); },
  onCloseEditDialog() { this.setData({ showEditDialog: false }); },

  onConfirmEdit() {
    const title = this.data.editTitle.trim();
    if (!title) return wx.showToast({ title: '请输入清单名称', icon: 'none' });
    if (this._change(list => {
      list.title = title;
      list.description = this.data.editDescription.trim();
    })) this.onCloseEditDialog();
  },

  onCheckAll(e) {
    this.onCloseSheet();
    if (!this.list.items.length) return wx.showToast({ title: '没有可操作的项目', icon: 'none' });
    const checked = e.currentTarget.dataset.checked;
    let newlyChecked = false;
    if (!this._change(list => {
      items.leaves(list.items).forEach(node => {
        if (checked && !node.checked) newlyChecked = true;
        node.checked = checked;
      });
    })) return;
    if (newlyChecked) vibrateOnCheck();
    wx.showToast({ title: checked ? '已全部勾选' : '已全部重置', icon: 'success' });
  },

  onExportCSV() {
    this.onCloseSheet();
    if (this.list) exportFile(this.list);
  },
});
