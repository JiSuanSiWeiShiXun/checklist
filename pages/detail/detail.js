const items = require('./items');
const { exportChecklistToCSV } = require('../../utils/csv');

Page({
  data: {
    title: '', description: '', rows: [], statusBarHeight: 0,
    tab: '', move: null, sheet: '', destinations: items.destinations,
    newItemTitle: '', addUnder: null, focusInput: false, newBox: '',
    showEditDialog: false, editTitle: '', editDescription: '',
  },

  onLoad({ id }) {
    this.listId = id;
    this.folded = [];
    this.setData({ statusBarHeight: wx.getSystemInfoSync().statusBarHeight });
  },

  onShow() {
    try {
      const list = this._findList(wx.getStorageSync('checklists') || []);
      this._render(list, list.move ? this.data.tab : '');
    } catch (e) {
      wx.showToast({ title: e.message || '加载失败', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
    }
  },

  _findList(lists) {
    const list = lists.find(c => c.id === this.listId);
    if (!list) throw new Error('清单不存在');
    return list;
  },

  _render(list, tab) {
    this.list = list;
    const target = this.data.addUnder && items.locate(list.items, this.data.addUnder.id);
    this.setData({
      title: list.title, description: list.description || '', move: list.move || null, tab,
      addUnder: target && (tab === '' || tab === 'sort') ? { id: target.node.id, title: target.node.title } : null,
      ...items.view(list, tab, this.folded),
    });
  },

  // Change a fresh storage snapshot, not the visible list. Failed writes leave it intact.
  _change(edit, tab = this.data.tab) {
    let list;
    try {
      const lists = wx.getStorageSync('checklists') || [];
      list = this._findList(lists);
      edit(list);
      items.updateChecks(list.items);
      list.updatedAt = Date.now();
      wx.setStorageSync('checklists', lists);
    } catch (e) {
      wx.showToast({ title: '存储失败: ' + (e.errMsg || e.message || '未知'), icon: 'none', duration: 3000 });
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
  onBlur() { this.setData({ focusInput: false }); },
  onCancelUnder() { this.setData({ addUnder: null }); },
  onAddUnder(e) {
    const id = e.detail.id || this.data.editing.id;
    const { node } = items.locate(this.list.items, id);
    const tab = this.data.tab ? 'sort' : '';
    if (tab !== this.data.tab && !this._change(list => { list.move.tab = tab; }, tab)) return;
    this.setData({ addUnder: { id, title: node.title }, sheet: '', focusInput: true });
  },

  onAddItem() {
    const { newItemTitle, addUnder, tab } = this.data;
    const titles = newItemTitle.split(/[、，,\r\n]/).map(s => s.trim()).filter(Boolean);
    if (!titles.length) return wx.showToast({ title: '请输入内容', icon: 'none' });
    if (!this._change(list => items.add(list, titles, addUnder && addUnder.id, tab))) return;
    this.setData({ newItemTitle: '', focusInput: true });
    if (tab === 'pack' || tab === 'arrive') {
      wx.showToast({ title: '已加入，原来的清单里也有了', icon: 'none' });
    }
  },

  onToggle(e) {
    this._change(list => {
      const { node } = items.locate(list.items, e.detail.id);
      items.toggle(node, this.data.tab, list.move && list.move.box);
    });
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
    if (this._change(list => items.regroup(list.items, this.data.editing.id, id))) {
      this.setData({ 'editing.parentId': id });
    }
  },

  onDeleteItem() {
    const { id } = this.data.editing;
    const { node } = items.locate(this.list.items, id);
    wx.showModal({
      title: '删除项目',
      content: `删除「${node.title}」${items.group(node) ? '和下面的所有项目' : ''}？`,
      confirmText: '删除',
      success: res => {
        if (res.confirm && this._change(list => {
          const { siblings, node } = items.locate(list.items, id);
          siblings.splice(siblings.indexOf(node), 1);
        })) this.onCloseSheet();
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
    if (this._change(list => {
      items.leaves(list.items).forEach(node => { node.checked = checked; });
    })) wx.showToast({ title: checked ? '已全部勾选' : '已全部重置', icon: 'success' });
  },

  onExportCSV() {
    this.onCloseSheet();
    const checklist = this.list;
    if (!checklist) return;
    const csvContent = exportChecklistToCSV(checklist);
    const fileName = checklist.title.replace(/[/\\:*?"<>|]/g, '_').replace(/\.\./g, '_') + '.csv';
    const fs = wx.getFileSystemManager();
    const tempPath = wx.env.USER_DATA_PATH + '/' + fileName;
    try {
      fs.writeFileSync(tempPath, csvContent, 'utf8');
    } catch (e) {
      console.error('Write temp file failed:', e);
      wx.showToast({ title: '写入失败: ' + (e.errMsg || e.message || '未知'), icon: 'none', duration: 3000 });
      return;
    }

    const systemInfo = wx.getSystemInfoSync();
    const platform = systemInfo.platform;

    if (platform === 'ios') {
      // iOS: use shareFileMessage as fallback (openDocument doesn't support CSV)
      wx.shareFileMessage({
        filePath: tempPath,
        fileName: fileName,
        success: () => {
          wx.showToast({ title: '请选择「存储到文件」', icon: 'success' });
        },
        fail: (err) => {
          console.error('shareFileMessage failed:', err);
          // Fallback to clipboard
          wx.showModal({
            title: '导出 CSV',
            content: '分享失败，是否复制到剪贴板？',
            confirmText: '复制内容',
            cancelText: '取消',
            success: (res) => {
              if (res.confirm) {
                wx.setClipboardData({
                  data: csvContent,
                  success: () => wx.showToast({ title: '已复制到剪贴板', icon: 'success' })
                });
              }
            }
          });
          try { fs.unlinkSync(tempPath); } catch(e) { console.warn('Failed to cleanup temp file:', tempPath, e); }
        }
      });
    } else {
      // Android and others: use saveFileToDisk
      wx.saveFileToDisk({
        filePath: tempPath,
        success: () => {
          wx.showToast({ title: '已保存到手机。', icon: 'success' });
          try { fs.unlinkSync(tempPath); } catch(e) { console.warn('Failed to cleanup temp file:', tempPath, e); }
        },
        fail: (err) => {
          console.error('saveFileToDisk failed:', err);
          // Developer tools doesn't support saveFileToDisk, provide fallback
          if (err.errMsg && err.errMsg.includes('开发者工具')) {
            wx.showModal({
              title: '导出 CSV',
              content: '开发者工具不支持直接保存文件。请在真机上测试此功能，或使用「复制到剪贴板」功能。',
              confirmText: '复制内容',
              cancelText: '取消',
              success: (res) => {
                if (res.confirm) {
                  wx.setClipboardData({
                    data: csvContent,
                    success: () => wx.showToast({ title: '已复制到剪贴板', icon: 'success' })
                  });
                }
              }
            });
          } else {
            wx.showToast({ title: '保存失败: ' + (err.errMsg || err.message || '未知'), icon: 'none', duration: 3000 });
          }
          try { fs.unlinkSync(tempPath); } catch(e) { console.warn('Failed to cleanup temp file:', tempPath, e); }
        }
      });
    }
  },
});
