const { generateUUID } = require('../../utils/uuid');

Page({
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
      title: '重命名分类',
      content: '请输入新的分类名称',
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
            wx.showToast({ title: '分类名称不能超过20个字符', icon: 'none' });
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

    const self = this;
    wx.showModal({
      title: '确认删除',
      content: `删除「${category.name}」后，该分类下的所有清单将移至「默认分类」`,
      success(res) {
        if (res.confirm) {
          self._deleteCategory(id);
        }
      },
    });
  },

  _deleteCategory(id) {
    // Cascade all checklists to default category
    const checklists = wx.getStorageSync('checklists') || [];
    const updatedChecklists = checklists.map(c => {
      if (c.categoryId === id) {
        return { ...c, categoryId: 'default' };
      }
      return c;
    });
    wx.setStorageSync('checklists', updatedChecklists);

    // Remove category
    const categories = this.data.categories.filter(c => c.id !== id);
    wx.setStorageSync('categories', categories);
    this.setData({ categories });

    wx.showToast({ title: '已删除', icon: 'success' });
    setTimeout(() => wx.navigateBack(), 1000);
  },
});
