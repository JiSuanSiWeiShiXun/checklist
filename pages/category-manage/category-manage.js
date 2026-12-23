const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const { generateUUID } = require('../../utils/uuid');
const { onShareAppMessage } = require('../../utils/recommend');

Page({
  onShareAppMessage,

  data: {
    categories: [],
  },

  onLoad() {
    this._loadCategories();
  },

  _loadCategories() {
    const categories = wx.getStorageSync('categories') || [];
    this.setData({ categories });
  },

  onRenameCategory(e) {
    const { id } = e.currentTarget.dataset;
    const category = this.data.categories.find(c => c.id === id);
    if (!category) return;

    const self = this;
    wx.showModal({
      confirmColor: '#111111',
      title: '重命名',
      editable: true,
      placeholderText: category.name,
      success(res) {
        if (res.confirm && res.content) {
          const newName = res.content.trim();
          if (!newName) {
            wx.showToast({ title: '请输入分类名称', icon: 'none' });
            return;
          }
          if (newName.length > 20) {
            wx.showToast({ title: '名称不能超过20字', icon: 'none' });
            return;
          }
          self._updateCategoryName(id, newName);
        }
      },
    });
  },

  _updateCategoryName(id, name) {
    const categories = this.data.categories.map(c => {
      if (c.id === id) {
        return { ...c, name };
      }
      return c;
    });
    wx.setStorageSync('categories', categories);
    this.setData({ categories });
    wx.showToast({ title: '已重命名', icon: 'success' });
  },

  onDeleteCategory(e) {
    const { id } = e.currentTarget.dataset;

    // Prevent deleting default category
    if (id === 'default') {
      wx.showToast({ title: '不能删除默认分类', icon: 'none' });
      return;
    }

    const category = this.data.categories.find(c => c.id === id);
    if (!category) return;

    let seen;
    try { seen = readChecklists().filter(c => c.categoryId === id); }
    catch (e) { return showError(e); }
    const self = this;
    wx.showModal({
      confirmColor: '#111111',
      title: '删除分类',
      content: `删除「${category.name}」？其下清单将移至默认分类。`,
      success(res) {
        if (res.confirm) {
          self._deleteCategory(id, seen);
        }
      },
    });
  },

  _deleteCategory(id, seen) {
    try {
      writeChecklists({ seen, deleting: true, edit: lists => {
        for (const list of lists) list.categoryId = 'default';
        return lists;
      }});
    } catch (error) {
      showError(error);
      return;
    }

    // Remove category
    const categories = this.data.categories.filter(c => c.id !== id);
    wx.setStorageSync('categories', categories);
    this.setData({ categories });

    wx.showToast({ title: '已删除', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 1000);
  },
});
