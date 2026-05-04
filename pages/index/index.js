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

  onCreateChecklist() {
    wx.showToast({ title: '即将上线', icon: 'none' });
  },
});
