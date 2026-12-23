const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const { importCSVToChecklist } = require('../../utils/csv');
const haptics = require('../../utils/haptics');
const { onShareAppMessage } = require('../../utils/recommend');

Page({
  onShareAppMessage,

  data: { vibrateOnCheck: true },

  onShow() {
    this.setData({ vibrateOnCheck: haptics.isEnabled() });
  },

  onVibrationChange(e) {
    try {
      wx.setStorageSync(haptics.key, e.detail.value);
      this.setData({ vibrateOnCheck: e.detail.value });
    } catch (error) {
      this.setData({ vibrateOnCheck: haptics.isEnabled() });
      showError(error);
    }
  },

  onImportCSV() {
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
      fail: function(err) {
        const cancelled = /cancel/i.test(err.errMsg);
        wx.showToast({ title: cancelled ? '已取消' : '未能选择文件，请检查授权', icon: 'none' });
      }
    });
  },
});
