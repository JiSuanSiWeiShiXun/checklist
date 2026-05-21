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
    if (!id) {
      wx.showToast({ title: '无效的清单ID', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    let checklists = [];
    try {
      checklists = wx.getStorageSync('checklists') || [];
    } catch (e) {
      console.error('Failed to load checklists:', e);
      wx.showToast({ title: '加载失败', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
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
    console.log('[DEBUG] _saveChecklist called with checklist:', checklist.id, checklist.title, 'categoryId:', checklist.categoryId, 'items:', checklist.items?.length || 0);
    console.log('[DEBUG] checklist items detail:', JSON.stringify(checklist.items, null, 2));
    try {
      const checklists = wx.getStorageSync('checklists') || [];
      console.log('[DEBUG] checklists from storage before save:', checklists.length, checklists.map(c => ({ id: c.id, title: c.title, categoryId: c.categoryId })));
      const index = checklists.findIndex((c) => c.id === checklist.id);
      console.log('[DEBUG] found checklist at index:', index);
      if (index === -1) {
        wx.showToast({ title: '清单未找到', icon: 'none' });
        return;
      }
      // Ensure categoryId is always set
      const checklistToSave = {
        ...checklist,
        categoryId: checklist.categoryId || 'default',
      };
      checklists[index] = checklistToSave;
      wx.setStorageSync('checklists', checklists);
      console.log('[DEBUG] checklists after save:', checklists.length, checklists.map(c => ({ id: c.id, title: c.title, categoryId: c.categoryId })));
      // Verify storage immediately
      const verify = wx.getStorageSync('checklists') || [];
      console.log('[DEBUG] verification - checklists from storage after setStorageSync:', verify.length, verify.map(c => ({ id: c.id, title: c.title, categoryId: c.categoryId })));
    } catch (e) {
      console.error('Storage save failed:', e);
      wx.showToast({ title: '存储失败: ' + (e.errMsg || e.message || '未知'), icon: 'none', duration: 3000 });
      return;
    }

    // Use minimal setData to avoid exceeding the 1024KB limit
    this.setData({
      checklist: {
        id: checklist.id,
        title: checklist.title,
        description: checklist.description,
        items: checklist.items,
        updatedAt: checklist.updatedAt,
      }
    });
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

  // Mark all items as complete
  onCheckAll() {
    const { checklist } = this.data;
    if (!checklist || !checklist.items || checklist.items.length === 0) {
      wx.showToast({ title: '没有可操作的项目', icon: 'none' });
      return;
    }
    const checkAll = (nodes) => {
      return nodes.map(node => {
        const updated = { ...node };
        if (node.children && node.children.length > 0) {
          updated.children = checkAll(node.children);
        }
        updated.checked = true;
        updated.indeterminate = false;
        return updated;
      });
    };
    checklist.items = checkAll(checklist.items);
    checklist.updatedAt = Date.now();
    this._saveChecklist(checklist);
    this._updateAllComplete(checklist.items);
    wx.showToast({ title: '已全部勾选', icon: 'success' });
  },

  // Reset all items to incomplete
  onResetAll() {
    const { checklist } = this.data;
    if (!checklist || !checklist.items || checklist.items.length === 0) {
      wx.showToast({ title: '没有可操作的项目', icon: 'none' });
      return;
    }
    const resetAll = (nodes) => {
      return nodes.map(node => {
        const updated = { ...node };
        if (node.children && node.children.length > 0) {
          updated.children = resetAll(node.children);
        }
        updated.checked = false;
        updated.indeterminate = false;
        return updated;
      });
    };
    checklist.items = resetAll(checklist.items);
    checklist.updatedAt = Date.now();
    this._saveChecklist(checklist);
    this._updateAllComplete(checklist.items);
    wx.showToast({ title: '已全部重置', icon: 'success' });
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
