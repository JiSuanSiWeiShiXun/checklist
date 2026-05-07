const app = getApp();
const { importCSVToChecklist } = require('../../utils/csv');
const { generateUUID } = require('../../utils/uuid');

Page({
  data: {
    userInfo: null,
  },

  async onLoad() {
    const isLoggedIn = await app.loginReady;
    if (!isLoggedIn) {
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }
    this.setData({ userInfo: app.globalData.userInfo });
  },

  onShow() {
    if (app.globalData.userInfo) {
      this.setData({ userInfo: app.globalData.userInfo });
    }
  },

  onClearLogin() {
    wx.showModal({
      title: '确认',
      content: '确定要清除登录信息吗？',
      success: (res) => {
        if (res.confirm) {
          wx.removeStorageSync('userInfo');
          app.globalData.userInfo = null;
          wx.showToast({ title: '已清除', icon: 'success' });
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
        var filePath = file.path;

        // File size guard (1MB)
        if (file.size > 1048576) {
          wx.showToast({ title: '文件过大', icon: 'error' });
          return;
        }

        try {
          var csvContent = wx.getFileSystemManager().readFileSync(filePath, 'utf8');
        } catch (e) {
          wx.showToast({ title: '读取文件失败', icon: 'error' });
          return;
        }

        // Get existing checklist names
        var checklists = wx.getStorageSync('checklists') || [];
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
        wx.setStorageSync('checklists', checklists);

        wx.showToast({ title: '导入成功', icon: 'success' });
      },
      fail: function() {
        wx.showToast({ title: '取消选择', icon: 'none' });
      }
    });
  },
});
