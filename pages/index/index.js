const app = getApp();
const { generateUUID } = require('../../utils/uuid');
const { searchChecklists } = require('../../utils/search');
const { exportChecklistToCSV } = require('../../utils/csv');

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
    // sort/pin/edit state
    editMode: false,
    pinnedChecklists: [],
    normalChecklists: [],
    // safe area
    statusBarHeight: 0,
    // drag state
    draggingIndex: -1,
    dragSection: '',
    dragSourceId: '',
    // visibility toggle
    showCompletedChecklists: true,
    completedCount: 0,
    pinnedCompletedCount: 0,
    normalCompletedCount: 0,
  },

  async onLoad() {
    const systemInfo = wx.getSystemInfoSync();
    this.setData({ statusBarHeight: systemInfo.statusBarHeight });

    // Check login status from storage directly
    const userInfo = wx.getStorageSync('userInfo');
    const isLoggedIn = userInfo && userInfo.nickName && userInfo.nickName.trim() !== '';

    if (!isLoggedIn) {
      // Not logged in: show guest state
      this.setData({ userInfo: null });
      return;
    }

    // Update app global data and page data
    app.globalData.userInfo = userInfo;
    this.setData({ userInfo });
  },

  onShow() {
    // Re-check login status from storage on every show
    const userInfo = wx.getStorageSync('userInfo');
    const isLoggedIn = userInfo && userInfo.nickName && userInfo.nickName.trim() !== '';

    if (isLoggedIn) {
      app.globalData.userInfo = userInfo;
      this.setData({ userInfo });
    } else {
      this.setData({ userInfo: null });
    }

    // Load toggle preference from storage
    const showCompleted = wx.getStorageSync('showCompletedChecklists');
    if (typeof showCompleted === 'boolean') {
      this.setData({ showCompletedChecklists: showCompleted });
    }

    this._ensureDefaultCategory();

    // Ensure activeCategoryId is valid after categories are loaded
    const categories = this.data.categories;
    if (categories && categories.length > 0) {
      const validIds = categories.map(c => c.id);
      if (!validIds.includes(this.data.activeCategoryId)) {
        this.setData({ activeCategoryId: 'default' });
      }
    }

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

  onToggleShowCompleted() {
    const newVal = !this.data.showCompletedChecklists;
    this.setData({ showCompletedChecklists: newVal });
    wx.setStorageSync('showCompletedChecklists', newVal);
    this._loadChecklists();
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
      title: '删除清单',
      content: '删除这份清单？删除后无法恢复。',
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
    console.log('[DEBUG] _loadChecklists: checklists from storage:', checklists.length, checklists.map(c => ({ id: c.id, title: c.title, categoryId: c.categoryId, items: c.items?.length || 0 })));
    // Sort by updatedAt descending (newest first)
    checklists.sort((a, b) => b.updatedAt - a.updatedAt);
    const enriched = checklists.map((c) => {
      const progress = this._computeProgress(c.items);
      const cat = this._getCategoryById(c.categoryId);
      console.log('[DEBUG] Enriching checklist:', c.title, 'categoryId:', c.categoryId, 'activeCategoryId:', this.data.activeCategoryId, 'progress:', progress);
      return {
        ...c,
        _percent: progress.percent,
        _checked: progress.checked,
        _total: progress.total,
        _formattedTime: this._formatTime(c.updatedAt),
        _categoryName: cat ? cat.name : '默认分类',
        pinned: c.pinned || false,
      };
    });

    // Count completed checklists in active category
    const activeId = this.data.activeCategoryId;
    console.log('[DEBUG] activeCategoryId:', activeId, 'categories:', this.data.categories.map(c => c.id));
    const allFiltered = enriched.filter(function (c) {
      const match = c.categoryId === activeId;
      console.log('[DEBUG] Filtering checklist:', c.title, 'categoryId:', c.categoryId, 'activeId:', activeId, 'match:', match);
      return match;
    });
    console.log('[DEBUG] allFiltered count:', allFiltered.length, 'checklists:', allFiltered.map(c => c.title));
    const completedCount = allFiltered.filter(c => c._percent === 100 && c._total > 0).length;

    // Always show all checklists regardless of completion status
    // The filter is disabled: incomplete checklists must always be visible
    let displayChecklists = allFiltered;
    // if (!this.data.showCompletedChecklists) {
    //   displayChecklists = allFiltered.filter(c => c._percent !== 100 || c._total === 0);
    // }

    // Split into pinned and normal sections
    const pinnedChecklists = displayChecklists.filter(c => c.pinned);
    const normalChecklists = displayChecklists.filter(c => !c.pinned);
    console.log('[DEBUG] pinnedChecklists:', pinnedChecklists.length, 'normalChecklists:', normalChecklists.length);

    // Per-section completed counts (always from full set, not filtered)
    const pinnedCompletedCount = allFiltered.filter(c => c.pinned && c._percent === 100 && c._total > 0).length;
    const normalCompletedCount = allFiltered.filter(c => !c.pinned && c._percent === 100 && c._total > 0).length;

    this.setData({
      checklists: enriched,
      pinnedChecklists,
      normalChecklists,
      filteredChecklists: allFiltered,
      completedCount,
      pinnedCompletedCount,
      normalCompletedCount,
    });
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
    this._loadChecklists();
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
      wx.showToast({ title: '名称不能超过20字', icon: 'none' });
      return;
    }
    // Check for duplicate category name
    const existingCategory = this.data.categories.find(c => c.name === name);
    if (existingCategory) {
      wx.showToast({ title: '该分类名称已存在', icon: 'none' });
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
    wx.showToast({ title: '已创建', icon: 'success' });
  },

  onCancelCreateCategory() {
    this.setData({ showCategoryCreateModal: false, newCategoryName: '' });
  },

  onManageCategories() {
    wx.navigateTo({ url: '/pages/category-manage/category-manage' });
  },

  // --- Pin / Edit mode / Move to category / Drag reorder ---

  _togglePin(id) {
    const checklists = this.data.checklists.map(c => {
      if (c.id === id) {
        return { ...c, pinned: !c.pinned, updatedAt: Date.now() };
      }
      return c;
    });
    this._saveChecklists(checklists);
    const updated = checklists.find(c => c.id === id);
    const action = updated && updated.pinned ? '已置顶' : '已取消置顶';
    wx.showToast({ title: action, icon: 'success' });
  },

  onCardLongPress(e) {
    const { id, pinned } = e.currentTarget.dataset;
    const checklist = this.data.checklists.find(c => c.id === id);
    if (!checklist) return;

    const pinAction = pinned ? '取消置顶' : '置顶';
    // Build category name list for move-to-category
    const categories = this.data.categories;
    const categoryNames = categories.map(c => c.name);

    wx.showActionSheet({
      itemList: [pinAction, '导出 CSV', '移动到分类', '编辑', '删除'],
      success: (res) => {
        if (res.tapIndex === 0) {
          // Pin/unpin
          this._togglePin(id);
        } else if (res.tapIndex === 1) {
          // Export CSV
          this._exportChecklistCSV(id);
        } else if (res.tapIndex === 2) {
          // Move to category
          this._showMoveToCategorySheet(id);
        } else if (res.tapIndex === 3) {
          // Edit
          this.onEditChecklist(e);
        } else if (res.tapIndex === 4) {
          // Delete
          this.onDeleteChecklist(e);
        }
      },
    });
  },

  _showMoveToCategorySheet(id) {
    const checklist = this.data.checklists.find(c => c.id === id);
    if (!checklist) return;

    const categories = this.data.categories;
    // Filter out current category
    const options = categories
      .filter(c => c.id !== checklist.categoryId)
      .map(c => c.name);

    if (options.length === 0) {
      wx.showToast({ title: '没有其他分类', icon: 'none' });
      return;
    }

    wx.showActionSheet({
      itemList: options,
      success: (res) => {
        const targetCategory = categories
          .filter(c => c.id !== checklist.categoryId)[res.tapIndex];
        if (targetCategory) {
          this._moveToCategory(id, targetCategory.id);
        }
      },
    });
  },

  _moveToCategory(id, targetCategoryId) {
    const checklists = this.data.checklists.map(c => {
      if (c.id === id) {
        const targetCat = this._getCategoryById(targetCategoryId);
        wx.showToast({
          title: `已移到「${targetCat ? targetCat.name : '默认分类'}」`,
          icon: 'success'
        });
        return { ...c, categoryId: targetCategoryId, updatedAt: Date.now() };
      }
      return c;
    });
    this._saveChecklists(checklists);
  },

  _exportChecklistCSV(id) {
    const checklists = wx.getStorageSync('checklists') || [];
    const checklist = checklists.find(c => c.id === id);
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

  onEditToggle() {
    this.setData({ editMode: !this.data.editMode });
  },

  _reorderChecklists(section, fromIndex, toIndex) {
    // Guard: validate indices (T-03-08 mitigation)
    if (fromIndex < 0 || toIndex < 0) return;

    const listKey = section === 'pinned' ? 'pinnedChecklists' : 'normalChecklists';
    const list = this.data[listKey];
    if (fromIndex >= list.length) return;

    // Clamp toIndex to list bounds
    const clampedTo = Math.max(0, Math.min(toIndex, list.length - 1));
    if (fromIndex === clampedTo) return;

    // Reorder within same section (T-03-11: cross-section moves blocked by design)
    const reordered = [...list];
    const [movedItem] = reordered.splice(fromIndex, 1);
    reordered.splice(clampedTo, 0, movedItem);

    // Update the main checklists array to match new order
    const fullChecklists = [...this.data.checklists];
    const sectionIds = reordered.map(c => c.id);

    // Build new full array: replace items in this section's positions
    let sectionCounter = 0;
    const updated = fullChecklists.map(c => {
      if (sectionIds.indexOf(c.id) !== -1) {
        const replacement = reordered[sectionCounter];
        sectionCounter++;
        return replacement;
      }
      return c;
    });

    // Re-sort: maintain pinned first, then normal, preserving order within each
    const pinned = updated.filter(c => c.pinned);
    const normal = updated.filter(c => !c.pinned);
    const sorted = [...pinned, ...normal];

    this._saveChecklists(sorted);
  },

  onDragStart(e) {
    const { index, section, id } = e.currentTarget.dataset;
    this.setData({
      draggingIndex: index,
      dragSection: section,
      dragSourceId: id,
    });
    // Store source data for use in onDragEnd
    this._dragSource = { index, section, id };
    this._dragLastY = null;
  },

  onDragMove(e) {
    // Track last touch Y for onDragEnd calculation
    if (e.touches && e.touches[0]) {
      this._dragLastY = e.touches[0].pageY;
    }
  },

  onDragEnd(e) {
    const { index, section } = this._dragSource || {};
    if (index === undefined || !section) return;

    // Prefer WXS-passed dropY (more reliable), fall back to tracked value
    const dropY = e.dropY || this._dragLastY || null;
    if (!dropY) {
      this.setData({ draggingIndex: -1, dragSection: '', dragSourceId: '' });
      return;
    }

    // Calculate target index based on drop position
    const listKey = section === 'pinned' ? 'pinnedChecklists' : 'normalChecklists';
    const list = this.data[listKey];

    // Get bounding rect of the section to calculate relative position
    const query = this.createSelectorQuery();
    query.select(`.${listKey === 'pinnedChecklists' ? 'pinned' : 'normal'}-section`).boundingClientRect();
    query.exec((res) => {
      if (!res[0]) {
        this.setData({ draggingIndex: -1, dragSection: '', dragSourceId: '' });
        return;
      }

      const rect = res[0];
      const relativeY = dropY - rect.top;
      // Estimate card height: ~100rpx = ~50px at 2x DPR
      const cardHeightPx = 50;
      let targetIndex = Math.floor(relativeY / cardHeightPx);
      targetIndex = Math.max(0, Math.min(targetIndex, list.length - 1));

      this._reorderChecklists(section, index, targetIndex);
      this.setData({ draggingIndex: -1, dragSection: '', dragSourceId: '' });
    });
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
