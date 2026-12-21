const store = require('../../utils/store');
const app = getApp();
const { importCSVToChecklist } = require('../../utils/csv');
const { generateUUID } = require('../../utils/uuid');

Page({
  data: {
    userInfo: null,
    avatarLetterColor: '#D6492A',
  },

  async onLoad() {
    // Check login status from storage directly (not just the startup promise)
    const userInfo = store.get('userInfo');
    const isLoggedIn = userInfo && userInfo.nickName && userInfo.nickName.trim() !== '';

    if (!isLoggedIn) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    // Update app global data to stay in sync
    app.globalData.userInfo = userInfo;
    this.setData({ userInfo });
    this.updateAvatarLetterColor();
  },

  onShow() {
    // Re-check login status from storage on every show
    const userInfo = store.get('userInfo');
    const isLoggedIn = userInfo && userInfo.nickName && userInfo.nickName.trim() !== '';

    if (!isLoggedIn) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    // Update app global data and page data
    app.globalData.userInfo = userInfo;
    this.setData({ userInfo });
    this.updateAvatarLetterColor();
  },

  updateAvatarLetterColor() {
    if (this.data.userInfo && this.data.userInfo.nickName) {
      const color = this.getAvatarLetterColor(this.data.userInfo.nickName);
      this.setData({ avatarLetterColor: color });
    }
  },

  // Letter fallback color cycling (based on first char of nickName)
  getAvatarLetterColor(nickName) {
    const colors = ['#D6492A', '#7A8B6E', '#3A6EA5', '#C2862C'];
    const firstChar = nickName ? nickName.charAt(0).toUpperCase() : 'A';
    const index = firstChar.charCodeAt(0) % colors.length;
    return colors[index];
  },

  onClearLogin() {
    wx.showModal({
      title: '清除登录',
      content: '清除登录信息？之后需要重新登录。',
      success: (res) => {
        if (res.confirm) {
          app.moving.disconnect();
          store.remove('userInfo');
          app.globalData.userInfo = null;
          wx.showToast({ title: '已清除', icon: 'success' });
          // Redirect to login page after clearing
          setTimeout(() => {
            wx.redirectTo({ url: '/pages/login/login' });
          }, 500);
        }
      },
    });
  },

  onImportCSV() {
    var that = this;
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['csv'],
      success: function(res) {
        var file = res.tempFiles[0];
        if (!file) {
          wx.showToast({ title: '未选择文件', icon: 'none' });
          return;
        }
        var filePath = file.path;

        // File size guard (1MB)
        if (file.size > 1048576) {
          wx.showToast({ title: '文件过大', icon: 'error' });
          return;
        }

        try {
          var csvContent = wx.getFileSystemManager().readFileSync(filePath, 'utf8');
        } catch (e) {
          wx.showToast({ title: '读取失败', icon: 'error' });
          return;
        }

        // Get existing checklist names
        var checklists = store.get('checklists') || [];
        var existingNames = [];
        for (var i = 0; i < checklists.length; i++) {
          existingNames.push(checklists[i].title);
        }

        var result = importCSVToChecklist(csvContent, existingNames);

        if (result === null) {
          wx.showToast({ title: '导入失败', icon: 'error' });
          return;
        }

        // Push new checklist and save
        checklists.push(result);
        store.set('checklists', checklists);

        wx.showToast({ title: '已导入', icon: 'success' });
      },
      fail: function() {
        wx.showToast({ title: '已取消', icon: 'none' });
      }
    });
  },
});
