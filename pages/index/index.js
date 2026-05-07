const app = getApp();
const { generateUUID } = require('../../utils/uuid');
const { searchChecklists } = require('../../utils/search');

Page({
  data: {
    userInfo: null,
    checklists: [],
    filteredChecklists: [],
    searchKeyword: '',
    isSearchOpen: false,
    searchResults: [],
    searchInputFocus: false,
    showCreateDialog: false,
    showEditDialog: false,
    newChecklistTitle: '',
    newChecklistDescription: '',
    newChecklistCategoryId: 'default',
    editingChecklist: null,
    editTitle: '',
    editDescription: '',
    editingChecklistCategoryId: 'default',
    // category state
    categories: [],
    activeCategoryId: 'default',
    showCategoryPicker: false,
    pickerTarget: 'create', // 'create' | 'edit'
    showCategoryCreateModal: false,
    newCategoryName: '',
  },

  async onLoad() {
    const isLoggedIn = await app.loginReady;
    if (!isLoggedIn) {
      // In devtools without real device, skip login and show empty state
      wx.setStorageSync('userInfo', { avatarUrl: '', nickName: '开发者' });
      this.setData({ userInfo: { avatarUrl: '', nickName: '开发者' } });
      return;
    }
    this.setData({ userInfo: app.globalData.userInfo });
  },

  onShow() {
    if (app.globalData.userInfo) {
      this.setData({ userInfo: app.globalData.userInfo });
    }
    this._ensureDefaultCategory();
    this._loadChecklists();
  },

  _ensureDefaultCategory() {
    let categories = wx.getStorageSync('categories');
    if (!categories || categories.length === 0) {
      categories = [{ id: 'default', name: '默认分类', createdAt: Date.now() }];
      wx.setStorageSync('categories', categories);
    }
    const hasDefault = categories.some(function (c) {
      return c.id === 'default';
    });
    if (!hasDefault) {
      categories.unshift({ id: 'default', name: '默认分类', createdAt: Date.now() });
      wx.setStorageSync('categories', categories);
    }
    this._migrateChecklists();
    this.setData({ categories: categories });
  },

  _migrateChecklists() {
    const migrationFlag = wx.getStorageSync('phase3_migrated');
    if (migrationFlag) return;
    let checklists = wx.getStorageSync('checklists') || [];
    if (checklists.length === 0) {
      wx.setStorageSync('phase3_migrated', true);
      return;
    }
    const categories = wx.getStorageSync('categories') || [];
    const validIds = categories.map(function (c) {
      return c.id;
    });
    let changed = false;
    checklists = checklists.map(function (c) {
      if (!c.categoryId || validIds.indexOf(c.categoryId) === -1) {
        changed = true;
        c.categoryId = 'default';
      }
      return c;
    });
    if (changed) {
      wx.setStorageSync('checklists', checklists);
    }
    wx.setStorageSync('phase3_migrated', true);
  },

  onSearch(e) {
    // Legacy handler — preserved for backward compatibility
    // New search flow uses onSearchInput from overlay
    const keyword = e.detail.value || '';
    this.setData({ searchKeyword: keyword });
    this._filterChecklists(keyword);
  },

  onCreateChecklist() {
    this.setData({
      showCreateDialog: true,
      newChecklistTitle: '',
      newChecklistDescription: '',
      newChecklistCategoryId: this.data.activeCategoryId || 'default',
    });
  },

  onNewTitleInput(e) {
    this.setData({ newChecklistTitle: e.detail.value });
  },

  onNewDescInput(e) {
    this.setData({ newChecklistDescription: e.detail.value });
  },

  onConfirmCreate() {
    const title = this.data.newChecklistTitle.trim();
    if (!title) {
      wx.showToast({ title: '请输入清单名称', icon: 'none' });
      return;
    }
    const checklist = {
      id: generateUUID(),
      title,
      description: this.data.newChecklistDescription.trim(),
      items: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      categoryId: this.data.newChecklistCategoryId || 'default',
    };
    const checklists = [...this.data.checklists, checklist];
    this._saveChecklists(checklists);
    this.setData({
      showCreateDialog: false,
      newChecklistTitle: '',
      newChecklistDescription: '',
    });
  },

  onCloseCreateDialog() {
    this.setData({ showCreateDialog: false });
  },

  stopPropagation() {
    // prevent dialog from closing when tapping content
  },

  onEditChecklist(e) {
    const { id } = e.currentTarget.dataset;
    const checklist = this.data.checklists.find((c) => c.id === id);
    if (!checklist) return;
    this.setData({
      showEditDialog: true,
      editingChecklist: checklist,
      editTitle: checklist.title,
      editDescription: checklist.description || '',
      editingChecklistCategoryId: checklist.categoryId || 'default',
    });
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
    const { editingChecklist } = this.data;
    const checklists = this.data.checklists.map((c) => {
      if (c.id === editingChecklist.id) {
        return {
          ...c,
          title,
          description: this.data.editDescription.trim(),
          updatedAt: Date.now(),
          categoryId: this.data.editingChecklistCategoryId || c.categoryId || 'default',
        };
      }
      return c;
    });
    this._saveChecklists(checklists);
    this.setData({
      showEditDialog: false,
      editingChecklist: null,
      editTitle: '',
      editDescription: '',
      editingChecklistCategoryId: 'default',
    });
  },

  onCloseEditDialog() {
    this.setData({ showEditDialog: false });
  },

  onDeleteChecklist(e) {
    const { id } = e.currentTarget.dataset;
    wx.showModal({
      title: '确认删除',
      content: '删除后无法恢复，确定要删除此清单吗？',
      success: (res) => {
        if (res.confirm) {
          this._deleteChecklist(id);
        }
      },
    });
  },

  _deleteChecklist(id) {
    const checklists = this.data.checklists.filter((c) => c.id !== id);
    this._saveChecklists(checklists);
  },

  onChecklistTap(e) {
    const { id } = e.currentTarget.dataset;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  _loadChecklists() {
    const checklists = wx.getStorageSync('checklists') || [];
    const enriched = checklists.map((c) => {
      const progress = this._computeProgress(c.items);
      const cat = this._getCategoryById(c.categoryId);
      return {
        ...c,
        _percent: progress.percent,
        _checked: progress.checked,
        _total: progress.total,
        _formattedTime: this._formatTime(c.updatedAt),
        _categoryName: cat ? cat.name : '默认分类',
      };
    });
    // Filter by active category
    const activeId = this.data.activeCategoryId;
    const filteredByCategory = enriched.filter(function (c) {
      return c.categoryId === activeId;
    });
    this.setData({ checklists: enriched, filteredChecklists: filteredByCategory });
  },

  _getCategoryById(id) {
    const cats = this.data.categories;
    for (let i = 0; i < cats.length; i++) {
      if (cats[i].id === id) return cats[i];
    }
    return null;
  },

  _getCategoryName(id) {
    const cat = this._getCategoryById(id);
    return cat ? cat.name : '默认分类';
  },

  _saveChecklists(checklists) {
    wx.setStorageSync('checklists', checklists);
    this.setData({ checklists });
    this._filterChecklists(this.data.searchKeyword);
  },

  _filterChecklists(keyword) {
    const { checklists, activeCategoryId } = this.data;
    let filtered = checklists.filter(function (c) {
      return c.categoryId === activeCategoryId;
    });
    if (!keyword) {
      this.setData({ filteredChecklists: filtered });
      return;
    }
    filtered = filtered.filter((c) =>
      c.title.toLowerCase().includes(keyword.toLowerCase())
    );
    this.setData({ filteredChecklists: filtered });
  },

  _computeProgress(items) {
    if (!items || items.length === 0) return { checked: 0, total: 0, percent: 0 };
    let checked = 0;
    let total = 0;
    const count = (nodes) => {
      for (const node of nodes) {
        if (!node.children || node.children.length === 0) {
          total++;
          if (node.checked) checked++;
        } else {
          count(node.children);
        }
      }
    };
    count(items);
    return { checked, total, percent: total > 0 ? Math.round((checked / total) * 100) : 0 };
  },

  onTabTap(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ activeCategoryId: id });
    this._loadChecklists();
  },

  onCreateCategory() {
    this.setData({
      showCategoryCreateModal: true,
      newCategoryName: '',
    });
  },

  onCategoryNameInput(e) {
    this.setData({ newCategoryName: e.detail.value });
  },

  onConfirmCreateCategory() {
    const name = this.data.newCategoryName.trim();
    if (!name) {
      wx.showToast({ title: '请输入分类名称', icon: 'none' });
      return;
    }
    if (name.length > 20) {
      wx.showToast({ title: '分类名称不能超过20个字符', icon: 'none' });
      return;
    }
    const { generateUUID } = require('../../utils/uuid');
    const categories = [...this.data.categories, {
      id: generateUUID(),
      name: name,
      createdAt: Date.now(),
    }];
    wx.setStorageSync('categories', categories);
    this.setData({
      categories: categories,
      showCategoryCreateModal: false,
      newCategoryName: '',
    });
    wx.showToast({ title: '分类已创建', icon: 'success' });
  },

  onCancelCreateCategory() {
    this.setData({ showCategoryCreateModal: false, newCategoryName: '' });
  },

  onManageCategories() {
    wx.navigateTo({ url: '/pages/category-manage/category-manage' });
  },

  // Category picker for create/edit dialogs
  onShowCategoryPicker(e) {
    const target = e.currentTarget.dataset.target; // 'create' or 'edit'
    this.setData({
      showCategoryPicker: true,
      pickerTarget: target,
    });
  },

  onCloseCategoryPicker() {
    this.setData({ showCategoryPicker: false });
  },

  onCategorySelect(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.pickerTarget;
    if (target === 'create') {
      this.setData({ newChecklistCategoryId: id });
    } else if (target === 'edit') {
      this.setData({ editingChecklistCategoryId: id });
    }
    this.setData({ showCategoryPicker: false });
  },

  _formatTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
    if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${mm}-${dd}`;
  },

  onSearchIconTap() {
    this.setData({
      isSearchOpen: true,
      searchKeyword: '',
      searchResults: [],
      searchInputFocus: true,
    });
  },

  onSearchInput(e) {
    const keyword = e.detail.value || '';
    this.setData({ searchKeyword: keyword });
    const results = searchChecklists(this.data.checklists, keyword);
    this.setData({ searchResults: results });
  },

  onSearchConfirm() {
    const { searchResults } = this.data;
    if (searchResults.length === 1) {
      wx.navigateTo({ url: `/pages/detail/detail?id=${searchResults[0].id}` });
    }
  },

  onSearchCancel() {
    this.setData({
      isSearchOpen: false,
      searchKeyword: '',
      searchResults: [],
      searchInputFocus: false,
    });
  },
});
