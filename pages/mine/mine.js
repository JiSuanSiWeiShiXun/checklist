const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const { importCSVToChecklist } = require('../../utils/csv');
const haptics = require('../../utils/haptics');
const { onShareAppMessage } = require('../../utils/recommend');

const { methods, toast } = require('../../utils/account');
const cloud = require('../../utils/cloud');
Page({
  ...methods,
  onCloud() {
    try { this.setData({ logged: cloud.enabled(), syncStatus: cloud.status() }); } catch (_) { showError(); }
  },
  openAccount() {
    this.managed = cloud.epoch();
    this.setData({ account: this.managed ? 'manage' : 'login' });
  },
  logout() {
    try {
      if (this.managed !== cloud.epoch()) return toast('账号已变化，请重新选择');
      cloud.logout();
      this.closeAccount();
      toast('已退出，云端清单还在');
    } catch (_) { showError(); }
  },
  erase() {
    const key = this.managed;
    wx.showModal({
      title: '删除云端清单和账号',
      content: '清单云端账号、清单和分享副本删除后无法恢复。手机清单不变。Hubu 登录统计仍需联系运营方清除。',
      confirmText: '删除', confirmColor: '#111111',
      success: async res => {
        if (!res.confirm) return;
        this.setData({ accountBusy: true });
        try {
          await cloud.erase(key);
          this.setData({ account: '' });
          toast('云端清单已删除');
        } catch (e) { toast(e.statusCode === 410 ? '账号已变化，请重新登录' : '删除未确认，请重试'); }
        finally { this.setData({ accountBusy: false }); }
      },
    });
  },
  onShareAppMessage,

  data: { vibrateOnCheck: true },

  onShow() {
    this.onCloud();
    const version = wx.getAccountInfoSync && wx.getAccountInfoSync().miniProgram.version;
    this.setData({ vibrateOnCheck: haptics.isEnabled(), version: version ? 'v' + version : '开发版' });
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
          writeChecklists(checklists, [result]);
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
