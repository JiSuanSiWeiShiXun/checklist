Page({
  data: {
    avatarUrl: '',
    nickName: '',
    canLogin: false,
  },

  onChooseAvatar(e) {
    const { avatarUrl } = e.detail;
    this.setData({ avatarUrl });
    this.checkCanLogin();
  },

  onNicknameInput(e) {
    const nickName = e.detail.value;
    this.setData({ nickName });
    this.checkCanLogin();
  },

  checkCanLogin() {
    const { avatarUrl, nickName } = this.data;
    this.setData({
      canLogin: !!(avatarUrl && nickName.trim()),
    });
  },

  onLogin() {
    const { avatarUrl, nickName } = this.data;
    if (!this.data.canLogin) return;

    const userInfo = { avatarUrl, nickName: nickName.trim() };

    const app = getApp();
    app.globalData.userInfo = userInfo;

    try {
      wx.setStorageSync('userInfo', userInfo);
    } catch (e) {
      wx.showToast({ title: '存储失败', icon: 'none' });
      return;
    }

    wx.showToast({ title: '登录成功', icon: 'success' });
    wx.switchTab({ url: '/pages/index/index' });
  },
});
