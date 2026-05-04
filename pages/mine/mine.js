const app = getApp();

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
});
