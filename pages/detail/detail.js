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
    if (changed && this._undoDelete) {
      try {
        if (!this._sameUndoMove(this._findList(readChecklists()))) this._clearUndo();
      } catch (_) {} // Undo reports a failed read when clicked.
    }
    if (changed) this._refreshList();
  },
  onSend() {
    this.onCloseSheet();
    if (!cloud.enabled()) return this._openPanel({ account: 'login' });
    this.afterLogin();
  },
  afterLogin() {
    let name = '';
    try { name = String(wx.getStorageSync('shareSenderName') || ''); } catch (_) {}
    const sdk = (wx.getAppBaseInfo && wx.getAppBaseInfo().SDKVersion) || wx.getSystemInfoSync().SDKVersion || '';
    const [major, minor, patch] = sdk.split('.').map(Number);
    const nicknameInput = major > 2 || major === 2 && (minor > 21 || minor === 21 && patch >= 2);
    this._openPanel({ sheet: 'share', notes: false, senderName: name, nameInputType: nicknameInput ? 'nickname' : 'text', shareCount: items.leaves(this.list.items).length });
    this.prepareCard();
  },
  onNameInput(e) {
    this._invalidateCard();
    this.setData({ senderName: e.detail.value || '' });
  },
  onNameBlur(e) {
    const value = e && e.detail && e.detail.value;
    const name = String(typeof value === 'string' ? value : this.data.senderName || '').trim();
    this.setData({ senderName: name });
    try { wx.setStorageSync('shareSenderName', name); } catch (_) {}
    this.prepareCard();
  },
  onNicknameReview(e) {
    if (!e || !e.detail || e.detail.pass !== false) return;
    this.onClearName();
  },
  onClearName() {
    this.setData({ senderName: '' });
    try { wx.setStorageSync('shareSenderName', ''); } catch (_) {}
    this.prepareCard();
  },
  toggleNotes(e) { this.setData({ notes: e.detail.value }); this.prepareCard(); },
  _invalidateCard() {
    this.cardRequest = null;
    this.card = null;
    this.setData({ ready: false, preparing: false, shareError: '' });
  },
  // WeChat falls back to the default card after three seconds. Never enable
  // the native picker until the exact note selection has passed review.
  async prepareCard() {
    this._invalidateCard();
    if (this.data.sheet !== 'share') return;
    const request = this.cardRequest = {};
    const list = this.list, notes = this.data.notes, name = this.data.senderName.trim();
    this.setData({ preparing: true, senderName: name });
    try {
      const { copy, path } = await share.create(list, notes, name);
      const leaves = items.leaves(copy.items);
      const imageUrl = await share.preview(leaves, { title: copy.title, count: leaves.length });
      if (request !== this.cardRequest || this.data.sheet !== 'share') return;
      this.card = { title: share.cardTitle(copy.title, leaves.length, copy.name), path, imageUrl };
      this.cardOptions = { notes, name };
      this.setData({ ready: true, preparing: false });
    } catch (e) {
      const errors = { 413: '内容太长，暂时发不了', 507: '分享空间已满，请稍后再试' };
      if (request === this.cardRequest) this.setData({ preparing: false, shareError: errors[e.statusCode] || '未生成副本，点此重试' });
    }
  },
  onShareAppMessage({ from } = {}) {
    const current = this.data.ready && this.card && this.cardOptions.name === this.data.senderName && this.cardOptions.notes === this.data.notes;
    this._sharePending = !!(from === 'button' && this.data.sheet === 'share' && current);
    return this._sharePending ? this.card : onShareAppMessage();
  },

  data: {
    title: '', description: '', rows: [], statusBarHeight: 0,
    tab: '', move: null, sheet: '', destinations: items.destinations,
    newItemTitle: '', addUnder: null, focusInput: false, keyboardHeight: 0, newBox: '',
    showEditDialog: false, editTitle: '', editDescription: '', senderName: '', nameInputType: 'text', shareNotice: '',
  },

  onLoad({ id }) {
    this.list = null;
    this.listId = id;
    this.folded = [];
    this.setData({ statusBarHeight: wx.getSystemInfoSync().statusBarHeight });
  },

  onShow() {
    // Only the page lifecycle consumes a valid share attempt. WeChat does not
    // distinguish sending from canceling the native picker.
    if (this._sharePending) {
      this.onCloseSheet();
      this._clearShareNotice();
      vibrateOnCheck();
      this.setData({ shareNotice: '好友点开卡片就能保存，30 天内有效' });
      this._shareNoticeTimer = setTimeout(() => this._clearShareNotice(), 2000);
    }
    this._refreshList();
  },

  _refreshList() {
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
    if (!view.rows.some(row => row.id === this._swipeOpenId)) this._swipeOpenId = null;
    view.rows = view.rows.map(row => ({ ...row, swipeX: this._swipeOpenId === row.id ? -80 : 0 }));
    const target = this.data.addUnder && items.locate(list.items, this.data.addUnder.id);
    const addUnder = target && (tab === '' || tab === 'sort') ? {
      id: target.node.id, title: target.node.title, inline: view.rows.some(row => row.id === target.node.id),
    } : null;
    this.setData({
      title: list.title, description: list.description || '', move: list.move || null, tab,
      addUnder,
      ...view,
    });
  },

  _change(edit, tab = this.data.tab, seen = this.list, deleting = false) {
    try {
      const saved = this._saveChange(edit, tab, seen, deleting);
      if (saved && !deleting) this._clearUndo();
      return saved;
    } catch (e) {
      if (deleting) { this.onCloseSheet(); this._refreshList(); }
      showError(e);
      return false;
    }
  },

  _saveChange(edit, tab, seen, deleting) {
    const saved = writeChecklists({ seen: [seen], deleting, edit: ([copy]) => {
      if (!copy.items) copy.items = [];
      if (edit(copy) === false) return false;
      items.updateChecks(copy.items);
      copy.updatedAt = Date.now();
      return [copy];
    }});
    if (!saved) return false;
    this.listId = saved[0].id;
    this._render(saved[0], tab);
    return true;
  },

  onBack() { this._clearUndo(); wx.navigateBack(); },
  onHide() { this._clearUndo(); this._closeSwipe(); this._clearShareNotice(); },
  onUnload() { this._clearUndo(); this._sharePending = false; this._clearShareNotice(); },
  _clearShareNotice() {
    if (this._shareNoticeTimer) clearTimeout(this._shareNoticeTimer);
    this._shareNoticeTimer = null;
    if (this.data.shareNotice) this.setData({ shareNotice: '' });
  },
  onPageScroll() {},
  onPageTap() { this._closeSwipe(); },
  stopPropagation() {},
  onCloseSheet() {
    this._sharePending = false;
    if (this.data.sheet === 'share') this._invalidateCard();
    this.setData({ sheet: '' });
  },
  _openPanel(data) {
    this._clearUndo();
    this._closeSwipe();
    this.setData(data);
  },
  onMore() { this._openPanel({ sheet: 'more' }); },

  onMove() {
    this._clearUndo();
    this._closeSwipe();
    const tab = this.list.move ? this.list.move.tab : 'sort';
    this._change(list => {
      if (!list.move) list.move = { tab, box: '单独搬', boxes: ['单独搬'] };
    }, tab);
  },

  onTab(e) {
    this._clearUndo();
    const { tab } = e.currentTarget.dataset;
    this._closeSwipe();
    if (this._change(list => { list.move.tab = tab; }, tab)) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onPause() {
    this._clearUndo();
    this._closeSwipe();
    this.onCloseSheet();
    this._render(this.list, '');
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onBoxes() { this._openPanel({ sheet: 'box', newBox: '' }); },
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

  onSummary() { this._openPanel({ sheet: 'summary', summary: items.summary(this.list.items) }); },
  onFinish() {
    this._clearUndo();
    if (!this._change(items.finish, '')) return;
    this.folded = [];
    this.onCloseSheet();
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  onNewItemInput(e) { this.setData({ newItemTitle: e.detail.value }); },
  onKeyboard(e) {
    const height = e.detail.height || 0;
    this.setData({ keyboardHeight: height }, () => {
      if (!this.data.addUnder || !this.data.addUnder.inline) return;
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
    this.setData({ addUnder: { id, title: node.title, inline: this.data.rows.some(row => row.id === id) }, sheet: '', focusInput: true });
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

  onSwipeOpen(e) {
    if (this.data.tab || this.data.sheet) return this._closeSwipe();
    const id = e.detail.id;
    this._swipeOpenId = id;
    this.setData({ rows: this.data.rows.map(row => ({ ...row, swipeX: row.id === id ? -80 : 0 })) });
  },
  onSwipeClose() { this._closeSwipe(); },
  onSwipeDelete(e) {
    this._closeSwipe();
    this._requestDelete(e.detail.id);
  },
  _closeSwipe() {
    if (!this._swipeOpenId && !this.data.rows.some(row => row.swipeX)) return;
    this._swipeOpenId = null;
    if (this.data.rows.length) this.setData({ rows: this.data.rows.map(row => ({ ...row, swipeX: 0 })) });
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
    this._openPanel({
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

  onDeleteItem() { this._requestDelete(this.data.editing.id); },
  _requestDelete(id) {
    if (!this.list) return;
    const found = items.locate(this.list.items, id);
    if (!found) return;
    const node = found.node;
    const leaves = items.leaves([node]);
    if (!items.group(node) || !leaves.length) return this._performDelete(id);
    this._openPanel({ sheet: 'deleteConfirm', deleteInfo: this._deleteInfo(node, leaves) });
  },
  _deleteInfo(node, leaves = items.leaves([node])) {
    const countGroups = children => (children || []).reduce((count, child) => count + (items.group(child) ? 1 + countGroups(child.children) : 0), 0);
    const groups = countGroups(node.children);
    const names = leaves.slice(0, 3).map(item => share.truncate(item.title, 16)).join('、') + (leaves.length > 3 ? '等' : '');
    const content = groups ? `里面的 ${leaves.length} 件、${groups} 个小组会一起删掉：${names}。` : `里面的 ${leaves.length} 件会一起删掉：${names}。`;
    return { id: node.id, title: share.truncate(node.title, 20), content, count: leaves.length, groups, button: `删除 ${leaves.length} 件` };
  },
  onConfirmDelete() {
    const info = this.data.deleteInfo;
    if (this.data.sheet !== 'deleteConfirm' || !info) return;
    try {
      const latest = readChecklists().find(list => list.id === this.listId);
      if (!latest) {
        this.onCloseSheet();
        const success = () => wx.showToast({ title: '清单不存在了', icon: 'none' });
        const home = () => wx.switchTab({ url: '/pages/index/index', success });
        if (getCurrentPages().length > 1) wx.navigateBack({ success, fail: home });
        else home();
        return;
      }
      const found = items.locate(latest.items || [], info.id);
      if (found) {
        const current = this._deleteInfo(found.node);
        if (current.count !== info.count || current.groups !== info.groups) {
          this._render(latest, latest.move ? this.data.tab : '');
          this.setData({ deleteInfo: current });
          return;
        }
      }
      this._performDelete(info.id);
    } catch (e) { showError(e); }
  },
  _performDelete(id) {
    const seen = this.list;
    const found = seen && items.locate(seen.items, id);
    if (!found) return;
    const removed = JSON.parse(JSON.stringify(found.node));
    const parentId = found.parent ? found.parent.id : '';
    const index = found.siblings.indexOf(found.node);
    if (!this._change(list => { items.detach(items.locate(list.items, id)); }, this.data.tab, seen, true)) return;
    this.onCloseSheet();
    const leaves = items.leaves([removed]);
    const text = items.group(removed) ? `已删除‘${share.truncate(removed.title, 20)}’，共 ${leaves.length} 件` : `已删除‘${share.truncate(removed.title, 20)}’`;
    this._showUndo(text, { node: removed, parentId, index, move: JSON.stringify(seen.move || null) });
  },
  _showUndo(text, undo) {
    if (this._undoTimer) clearTimeout(this._undoTimer);
    this.setData({ undoToast: text });
    this._undoDelete = undo;
    this._undoTimer = setTimeout(() => this._clearUndo(), 6000);
  },
  _clearUndo() {
    if (this._undoTimer) clearTimeout(this._undoTimer);
    this._undoTimer = null;
    this._undoDelete = null;
    if (this.data.undoToast) this.setData({ undoToast: '' });
  },
  onUndoDelete() {
    const undo = this._undoDelete;
    if (!undo || !this.list) return this._clearUndo();
    try {
      const seen = readChecklists().find(list => list.id === this.listId);
      if (!seen) {
        wx.showToast({ title: '清单不存在', icon: 'none' });
        return this._clearUndo();
      }
      if (!this._sameUndoMove(seen)) return this._clearUndo();
      const restored = JSON.parse(JSON.stringify(undo.node));
      const saved = this._saveChange(list => {
        if (items.locate(list.items, restored.id)) return false;
        const parent = undo.parentId && items.locate(list.items, undo.parentId);
        const target = parent && items.group(parent.node) ? (parent.node.children || (parent.node.children = [])) : list.items;
        target.splice(Math.min(undo.index, target.length), 0, restored);
      }, this.data.tab, seen, true);
      if (!saved) this._render(seen, this.data.tab);
    } catch (_) {
      this._showUndo(this.data.undoToast, undo);
      wx.showToast({ title: '没撤销成功，再点一次', icon: 'none' });
      return;
    }
    this._clearUndo();
  },
  _sameUndoMove(list) { return JSON.stringify(list.move || null) === this._undoDelete.move; },

  onEditChecklist() {
    this._openPanel({ sheet: '', showEditDialog: true, editTitle: this.list.title, editDescription: this.list.description || '' });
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
