const { generateUUID } = require('../../utils/uuid');
const { exportChecklistToCSV } = require('../../utils/csv');

Page({
  data: {
    checklist: null,
    newItemTitle: '',
    allComplete: false,
    statusBarHeight: 0,
    showEditDialog: false,
    editTitle: '',
    editDescription: '',
  },

  onLoad(options) {
    const systemInfo = wx.getSystemInfoSync();
    this.setData({ statusBarHeight: systemInfo.statusBarHeight });
    const { id } = options;
    const checklists = wx.getStorageSync('checklists') || [];
    const checklist = checklists.find((c) => c.id === id);
    if (!checklist) {
      wx.showToast({ title: '清单不存在', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    this.setData({ checklist });
    this._updateAllComplete(checklist.items);
  },

  onToggleItem(e) {
    const { id } = e.detail;
    const { checklist } = this.data;
    const toggleNode = (nodes) => {
      return nodes.map((node) => {
        if (node.id === id) {
          return { ...node, checked: !node.checked };
        }
        if (node.children && node.children.length > 0) {
          return { ...node, children: toggleNode(node.children) };
        }
        return node;
      });
    };
    checklist.items = this._computeParentState(toggleNode(checklist.items));
    checklist.updatedAt = Date.now();
    this._saveChecklist(checklist);
    this._updateAllComplete(checklist.items);
  },

  onCollapseItem(e) {
    const { id } = e.detail;
    const { checklist } = this.data;
    const collapseNode = (nodes) => {
      return nodes.map((node) => {
        if (node.id === id) {
          return { ...node, collapsed: !node.collapsed };
        }
        if (node.children && node.children.length > 0) {
          return { ...node, children: collapseNode(node.children) };
        }
        return node;
      });
    };
    checklist.items = collapseNode(checklist.items);
    this.setData({ checklist });
  },

  onDeleteItem(e) {
    const { id } = e.detail;
    this._deleteItem(id);
  },

  // Input handler
  onNewItemInput(e) {
    this.setData({ newItemTitle: e.detail.value });
  },

  // Add item handler
  onAddItem() {
    const title = this.data.newItemTitle.trim();
    if (!title) {
      wx.showToast({ title: '请输入内容', icon: 'none' });
      return;
    }
    this._addItem(title);
    this.setData({ newItemTitle: '' });
  },

  // Add item to root level of tree
  _addItem(title) {
    const { checklist } = this.data;

    const newNode = {
      id: generateUUID(),
      title,
      checked: false,
      indeterminate: false,
      children: [],
      collapsed: false,
    };

    const updatedItems = [...checklist.items, newNode];
    checklist.items = updatedItems;
    checklist.updatedAt = Date.now();

    this._saveChecklist(checklist);
    this._updateAllComplete(updatedItems);
  },

  // Delete node from tree by ID
  _deleteItem(nodeId) {
    const { checklist } = this.data;

    const removeFromTree = (nodes) => {
      return nodes
        .filter((node) => node.id !== nodeId)
        .map((node) => {
          if (node.children && node.children.length > 0) {
            return {
              ...node,
              children: removeFromTree(node.children),
            };
          }
          return node;
        });
    };

    const updatedItems = removeFromTree(checklist.items);
    checklist.items = this._computeParentState(updatedItems);
    checklist.updatedAt = Date.now();

    this._saveChecklist(checklist);
    this._updateAllComplete(updatedItems);
  },

  // Check if all leaf items are complete
  _checkAllComplete(items) {
    if (!items || items.length === 0) return false;

    const check = (nodes) => {
      for (const node of nodes) {
        if (!node.children || node.children.length === 0) {
          if (!node.checked) return false;
        } else {
          if (!check(node.children)) return false;
        }
      }
      return true;
    };

    return check(items);
  },

  _updateAllComplete(items) {
    const allComplete = this._checkAllComplete(items);
    this.setData({ allComplete });
  },

  // Recompute parent indeterminate/checked states
  _computeParentState(items) {
    const compute = (nodes) => {
      return nodes.map((node) => {
        if (node.children && node.children.length > 0) {
          const updatedChildren = compute(node.children);
          let checkedCount = 0;
          let totalLeaves = 0;
          const countLeaves = (children) => {
            for (const child of children) {
              if (child.children && child.children.length > 0) {
                countLeaves(child.children);
              } else {
                totalLeaves++;
                if (child.checked) checkedCount++;
              }
            }
          };
          countLeaves(updatedChildren);

          let computedChecked = false;
          let computedIndeterminate = false;
          if (checkedCount === totalLeaves && totalLeaves > 0) {
            computedChecked = true;
          } else if (checkedCount > 0) {
            computedIndeterminate = true;
          }

          return {
            ...node,
            children: updatedChildren,
            checked: computedChecked,
            indeterminate: computedIndeterminate,
          };
        }
        return node;
      });
    };
    return compute(items);
  },

  _saveChecklist(checklist) {
    const checklists = wx.getStorageSync('checklists') || [];
    const updated = checklists.map((c) => (c.id === checklist.id ? checklist : c));
    wx.setStorageSync('checklists', updated);
    this.setData({ checklist });
  },

  onShow() {
    // Reload checklist from storage to reflect any changes made on other pages
    const { checklist } = this.data;
    if (!checklist || !checklist.id) return;
    const checklists = wx.getStorageSync('checklists') || [];
    const updated = checklists.find((c) => c.id === checklist.id);
    if (updated) {
      this.setData({ checklist: updated });
      this._updateAllComplete(updated.items);
    }
  },

  onEditChecklist() {
    const { checklist } = this.data;
    this.setData({
      showEditDialog: true,
      editTitle: checklist.title,
      editDescription: checklist.description || '',
    });
  },

  onBack() {
    wx.navigateBack();
  },

  onEditTitleInput(e) {
    this.setData({ editTitle: e.detail.value });
  },

  onEditDescInput(e) {
    this.setData({ editDescription: e.detail.value });
  },

  onConfirmEdit() {
    const title = this.data.editTitle.trim();
    if (!title) {
      wx.showToast({ title: '请输入清单名称', icon: 'none' });
      return;
    }
    const { checklist } = this.data;
    checklist.title = title;
    checklist.description = this.data.editDescription.trim();
    checklist.updatedAt = Date.now();
    this._saveChecklist(checklist);
    this.setData({
      showEditDialog: false,
      editTitle: '',
      editDescription: '',
    });
  },

  onCloseEditDialog() {
    this.setData({ showEditDialog: false });
  },

  onExportCSV() {
    const { checklist } = this.data;
    if (!checklist) return;
    const csvContent = exportChecklistToCSV(checklist);
    const fileName = checklist.title.replace(/[/\\:*?"<>|]/g, '_').replace(/\.\./g, '_') + '.csv';
    const fs = wx.getFileSystemManager();
    const tempPath = wx.env.USER_DATA_PATH + '/' + fileName;
    fs.writeFileSync(tempPath, csvContent, 'utf8');
    wx.saveFileToDisk({
      filePath: tempPath,
      success: () => {
        wx.showToast({ title: '已保存到手机。', icon: 'success' });
        try { fs.unlinkSync(tempPath); } catch(e) { console.warn('Failed to cleanup temp file:', tempPath, e); }
      },
      fail: () => {
        wx.showToast({ title: '保存失败', icon: 'none' });
        try { fs.unlinkSync(tempPath); } catch(e) { console.warn('Failed to cleanup temp file:', tempPath, e); }
      }
    });
  },
});
