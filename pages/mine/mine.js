const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const app = getApp();
const { importCSVToChecklist } = require('../../utils/csv');
const { generateUUID } = require('../../utils/uuid');

Page({
  data: {
    userInfo: null,
  },

  async onLoad() {
    // Check login status from storage directly (not just the startup promise)
    const userInfo = wx.getStorageSync('userInfo');
    const isLoggedIn = userInfo && userInfo.nickName && userInfo.nickName.trim() !== '';

    if (!isLoggedIn) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    // Update app global data to stay in sync
    app.globalData.userInfo = userInfo;
    this.setData({ userInfo });
  },

  onShow() {
    // Re-check login status from storage on every show
    const userInfo = wx.getStorageSync('userInfo');
    const isLoggedIn = userInfo && userInfo.nickName && userInfo.nickName.trim() !== '';

    if (!isLoggedIn) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }

    // Update app global data and page data
    app.globalData.userInfo = userInfo;
    this.setData({ userInfo });
  },

  onClearLogin() {
    wx.showModal({
      confirmColor: '#111111',
      title: '清除登录',
      content: '清除登录信息？之后需要重新登录。',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('userInfo');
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

        try {
          const checklists = readChecklists();
          const result = importCSVToChecklist(csvContent, checklists.map(c => c.title));
          if (!result) {
            wx.showToast({ title: '导入失败', icon: 'error' });
            return;
          }
          checklists.push(result);
          writeChecklists(checklists);
        } catch (error) {
          showError(error);
          return;
        }

        wx.showToast({ title: '已导入', icon: 'success' });
      },
      fail: function() {
        wx.showToast({ title: '已取消', icon: 'none' });
      }
    });
  },
});
