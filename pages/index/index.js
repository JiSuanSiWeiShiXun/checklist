const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const { leaves } = require('../detail/items');
const { generateUUID } = require('../../utils/uuid');
const { searchChecklists } = require('../../utils/search');
const exportFile = require('../../utils/export-file');
const { onShareAppMessage, onShareTimeline } = require('../../utils/recommend');
const { truncate } = require('../../utils/share');
const swipe = require('../../utils/swipe');

// Dragging swaps display positions, not the actual modification timestamps.
const orderTime = c => typeof c.sortAt === 'number' ? c.sortAt : (c.updatedAt || 0);
const byOrder = (a, b) => orderTime(b) - orderTime(a);

const account = require('../../utils/account');
Page({
  ...account.methods,
  onCloud(changed) {
    if (changed && !this.data.showEditDialog) this._loadChecklists(true);
  },
  onShareAppMessage,
  onShareTimeline,

  data: {
    singlePage: false,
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
    swipeOpenId: '',
    swipeDragId: '',
    swipeDragX: 0,
    swipeWidth: swipe.width,
    deleteInfo: null,
    // safe area
    statusBarHeight: 0,
    // visibility toggle
    showCompletedChecklists: true,
    completedCount: 0,
    pinnedCompletedCount: 0,
    normalCompletedCount: 0,
  },

  onLoad() {
    if (wx.getLaunchOptionsSync().scene === 1154) {
      this.setData({ singlePage: true });
      return;
    }
    const systemInfo = wx.getSystemInfoSync();
    this.setData({ statusBarHeight: systemInfo.statusBarHeight, account: account.firstPrompt() ? 'login' : '' });
  },

  onShow() {
    if (this.data.singlePage) return;
    if (this.data.account && account.logged()) this.setData({ account: '' });
    this._loadChecklists();
  },

  onHide() { this.onCloseSwipe(); this.onCloseSheet(); },
  onUnload() { this.onHide(); },
  onPageScroll() {},

  onCloseSwipe() {
    if (this._gesture) this._swipeMovedId = this._gesture.id;
    this._gesture = null;
    if (this.data.swipeOpenId || this.data.swipeDragId) {
      this.setData({ swipeOpenId: '', swipeDragId: '', swipeDragX: 0 });
    }
  },

  onSwipeStart(e) {
    this._swipeMovedId = '';
    const touch = e.touches[0];
    if (this.data.editMode || this.data.deleteInfo || !touch) return;
    const { id } = e.currentTarget.dataset;
    this._gesture = { ...swipe.start(touch, this.data.swipeOpenId === id ? -swipe.width : 0), id };
  },

  onSwipeMove(e) {
    const gesture = this._gesture;
    if (!gesture || gesture.id !== e.currentTarget.dataset.id) return;
    const movement = swipe.move(gesture, e.touches[0]);
    if (!movement) return;
    this._swipeMovedId = gesture.id;
    if (movement.direction === 'vertical') return;
    this.setData({ swipeOpenId: '', swipeDragId: gesture.id, swipeDragX: movement.dragX });
  },

  onSwipeEnd(e) {
    const gesture = this._gesture;
    this._gesture = null;
    const open = swipe.end(gesture, e.changedTouches && e.changedTouches[0]);
    if (open === null) return;
    this.setData({ swipeOpenId: open ? gesture.id : '', swipeDragId: '', swipeDragX: 0 });
  },

  onSwipeCancel() {
    const gesture = this._gesture;
    this._gesture = null;
    if (!gesture || gesture.direction !== 'horizontal') return;
    this.setData({ swipeOpenId: gesture.startX ? gesture.id : '', swipeDragId: '', swipeDragX: 0 });
  },

  _consumeCardGesture(id) {
    if (this._swipeMovedId === id) return true;
    if (this.data.swipeOpenId || this.data.swipeDragId) {
      this.onCloseSwipe();
      return true;
    }
    return false;
  },

  _loadChecklists(keepSwipe = false) {
    // Only a completely loaded page can write. Never use a previous visit's snapshot.
    this._snapshot = null;
    if (!keepSwipe || !this.data.swipeOpenId) this.onCloseSwipe();
    try {
      this._loadPreferences();
      let lists = readChecklists();
      if (!wx.getStorageSync('phase3_migrated')) {
        if (lists.some(c => !this._getCategoryById(c.categoryId))) {
          writeChecklists({ seen: lists, edit: copies => this._migrateChecklists(copies) });
          lists = readChecklists();
        }
        wx.setStorageSync('phase3_migrated', true);
      }
      this._displayChecklists(lists);
      if (this.data.swipeOpenId && ![...this.data.pinnedChecklists, ...this.data.normalChecklists].some(c => c.id === this.data.swipeOpenId)) {
        this.onCloseSwipe();
      }
      this._snapshot = lists;
      return true;
    } catch (error) {
      this.onCloseSwipe();
      showError(error, '清单没读完整，请重新打开');
      return false;
    }
  },

  _loadPreferences() {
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
    this.setData({ categories: categories });
  },

  _migrateChecklists(lists) {
    const validIds = this.data.categories.map(c => c.id);
    const changed = lists.filter(list => !validIds.includes(list.categoryId));
    for (const list of changed) list.categoryId = 'default';
    return changed;
  },

  onSearch(e) {
    // Legacy handler — preserved for backward compatibility
    // New search flow uses onSearchInput from overlay
    const keyword = e.detail.value || '';
    this.setData({ searchKeyword: keyword });
    this._filterChecklists(keyword);
  },

  onCreateChecklist() {
    if (!this._snapshot || !this._loadChecklists()) return;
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
    if (!this._saveChecklists({ create: checklist })) return;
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

  onEditChecklist(e, seen = this._snapshot) {
    const { id } = e.currentTarget.dataset;
    const checklist = seen && seen.find(c => c.id === id);
    this._editing = checklist;
    if (!checklist) return;
    this.setData({
      showEditDialog: true,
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
    if (!this._saveChecklists({ seen: [this._editing], edit: ([list]) => {
      list.title = title;
      list.description = this.data.editDescription.trim();
      list.updatedAt = Date.now();
      list.categoryId = this.data.editingChecklistCategoryId || list.categoryId || 'default';
      return [list];
    }})) return;
    this._editing = null;
    this.setData({
      showEditDialog: false,
      editTitle: '',
      editDescription: '',
      editingChecklistCategoryId: 'default',
    });
  },

  onCloseEditDialog() {
    this._editing = null;
    this.setData({ showEditDialog: false });
  },

  onDeleteChecklist(e, seen = this._snapshot) {
    const { id } = e.currentTarget.dataset;
    const checklist = seen && seen.find(c => c.id === id);
    this.onCloseSwipe();
    if (!checklist) return;
    const count = leaves(checklist.items || []).length;
    this._deleting = checklist;
    this.setData({ deleteInfo: {
      title: truncate(checklist.title, 20),
      content: count ? '里面有 ' + count + ' 件，删掉找不回来。' : '删掉找不回来。',
      button: '删除',
    } });
  },

  onCloseSheet() {
    this._deleting = null;
    if (this.data.deleteInfo) this.setData({ deleteInfo: null });
  },

  onConfirmDelete() {
    const checklist = this._deleting;
    this.onCloseSheet();
    if (!checklist) return;
    try {
      if (!readChecklists().some(c => c.id === checklist.id)) {
        this._loadChecklists();
        wx.showToast({ title: '清单不存在了', icon: 'none' });
        return;
      }
      this._deleteChecklist(checklist.id, [checklist]);
    } catch (error) {
      showError(error);
    }
  },

  _deleteChecklist(id, seen = this._snapshot) {
    if (seen) this._saveChecklists({ seen: seen.filter(c => c.id === id), remove: true });
  },

  onChecklistTap(e) {
    const { id } = e.currentTarget.dataset;
    if (!this.data.isSearchOpen && this._consumeCardGesture(id)) return;
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` });
  },

  _displayChecklists(lists) {
    const checklists = lists.slice();
    checklists.sort(byOrder);
    const enriched = checklists.map((c) => {
      const progress = this._computeProgress(c.items);
      const cat = this._getCategoryById(c.categoryId);
      return {
        ...c,
        _displayCategoryId: cat ? c.categoryId : 'default',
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
    const allFiltered = enriched.filter(function (c) {
      return c._displayCategoryId === activeId;
    });
    const completedCount = allFiltered.filter(c => c._percent === 100 && c._total > 0).length;

    // Filter by showCompletedChecklists toggle
    // When false, hide fully completed checklists (keep incomplete ones visible)
    let displayChecklists = allFiltered;
    if (!this.data.showCompletedChecklists) {
      displayChecklists = allFiltered.filter(c => c._percent !== 100 || c._total === 0);
    }

    // Split into pinned and normal sections
    const pinnedChecklists = displayChecklists.filter(c => c.pinned);
    const normalChecklists = displayChecklists.filter(c => !c.pinned);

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

  _saveChecklists(action) {
    if (!this._snapshot) return false;
    try {
      writeChecklists(action);
    } catch (error) {
      this._loadChecklists();
      showError(error);
      return false;
    }
    this._loadChecklists();
    return true;
  },

  _filterChecklists(keyword) {
    const { checklists, activeCategoryId } = this.data;
    let filtered = checklists.filter(function (c) {
      return c._displayCategoryId === activeCategoryId;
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

  _computeProgress(items = []) {
    const all = leaves(items);
    const total = all.length;
    const checked = all.filter(node => node.checked).length;
    return { checked, total, percent: total ? Math.round((checked / total) * 100) : 0 };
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

  _togglePin(id, seen = this._snapshot) {
    let pinned;
    if (!this._saveChecklists({ seen: seen.filter(c => c.id === id), edit: ([list]) => {
      list.pinned = !list.pinned;
      list.updatedAt = Date.now();
      pinned = list.pinned;
      return [list];
    }})) return;
    wx.showToast({ title: pinned ? '已置顶' : '已取消置顶', icon: 'success' });
  },

  onCardLongPress(e) {
    const { id, pinned } = e.currentTarget.dataset;
    if (this._consumeCardGesture(id)) return;
    const seen = this._snapshot;
    if (!seen || !seen.some(c => c.id === id)) return;
    const pinAction = pinned ? '取消置顶' : '置顶';
    wx.showActionSheet({
      itemList: [pinAction, '导出 CSV', '移动到分类', '编辑', '删除'],
      success: (res) => {
        if (res.tapIndex === 0) {
          // Pin/unpin
          this._togglePin(id, seen);
        } else if (res.tapIndex === 1) {
          // Export CSV
          this._exportChecklistCSV(id);
        } else if (res.tapIndex === 2) {
          // Move to category
          this._showMoveToCategorySheet(id, seen);
        } else if (res.tapIndex === 3) {
          // Edit
          this.onEditChecklist(e, seen);
        } else if (res.tapIndex === 4) {
          // Delete
          this.onDeleteChecklist(e, seen);
        }
      },
    });
  },

  _showMoveToCategorySheet(id, seen) {
    const checklist = seen.find(c => c.id === id);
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
          this._moveToCategory(id, targetCategory.id, seen);
        }
      },
    });
  },

  _moveToCategory(id, targetCategoryId, seen = this._snapshot) {
    if (!this._saveChecklists({ seen: seen.filter(c => c.id === id), edit: ([list]) => {
      list.categoryId = targetCategoryId;
      list.updatedAt = Date.now();
      return [list];
    }})) return;
    const targetCat = this._getCategoryById(targetCategoryId);
    wx.showToast({ title: `已移到「${targetCat ? targetCat.name : '默认分类'}」`, icon: 'success' });
  },

  _exportChecklistCSV(id) {
    try {
      const checklist = readChecklists().find(c => c.id === id);
      if (checklist) exportFile(checklist);
    } catch (error) {
      showError(error, '导出失败');
    }
  },

  onEditToggle() {
    this.onCloseSwipe();
    this.setData({ editMode: !this.data.editMode });
  },

  _reorderChecklists(section, fromIndex, toIndex, seen = this._snapshot, view = this.data) {
    // Guard: validate indices (T-03-08 mitigation)
    if (fromIndex < 0 || toIndex < 0) return;

    const listKey = section === 'pinned' ? 'pinnedChecklists' : 'normalChecklists';
    const list = view[listKey];
    if (fromIndex >= list.length) return;

    // Clamp toIndex to list bounds
    const clampedTo = Math.max(0, Math.min(toIndex, list.length - 1));
    if (fromIndex === clampedTo) return;

    // Reorder within same section (T-03-11: cross-section moves blocked by design)
    const reordered = [...list];
    const [movedItem] = reordered.splice(fromIndex, 1);
    reordered.splice(clampedTo, 0, movedItem);

    this._saveChecklists({ seen, reorder: true, edit: lists => {
      const byId = new Map(lists.map(c => [c.id, c]));
      const sectionIds = new Set(reordered.map(c => c.id));
      const edited = [];
      let next = 0;
      lists.sort(byOrder);
      lists.forEach((c, index) => {
        if (!sectionIds.has(c.id)) return;
        const target = byId.get(reordered[next].id);
        const slot = orderTime(list[next++]);
        if (orderTime(target) !== slot) { target.sortAt = slot; edited.push(target); }
        lists[index] = target;
      });
      lists.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
      return edited;
    }});
  },

  onDragStart() {
    this._drag = { seen: this._snapshot, pinnedChecklists: this.data.pinnedChecklists, normalChecklists: this.data.normalChecklists };
  },

  onDragEnd(e) {
    const view = this._drag;
    this._drag = null;
    if (!view) return;
    const { index, section, id } = e.currentTarget.dataset;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const query = this.createSelectorQuery();
    query.selectAll(`.${section}-section .checklist-card`).boundingClientRect();
    query.exec(([cards]) => {
      const list = section === 'pinned' ? view.pinnedChecklists : view.normalChecklists;
      if (!cards || cards.length !== list.length || !list[index] || list[index].id !== id) return;
      const target = cards.findIndex(card => touch.clientY <= card.bottom);
      this._reorderChecklists(section, index, target < 0 ? cards.length - 1 : target, view.seen, view);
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
    this.onCloseSwipe();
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
