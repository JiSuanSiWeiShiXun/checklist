App({
  globalData: {
    userInfo: null,
    loginReady: null,
  },

  onLaunch() {
    this.loginReady = new Promise((resolve) => {
      try {
        const userInfo = wx.getStorageSync('userInfo');
        if (userInfo && userInfo.nickName && userInfo.nickName.trim() !== '') {
          this.globalData.userInfo = userInfo;
          resolve(true);
        } else {
          resolve(false);
        }
      } catch (e) {
        resolve(false);
      }
    });
  },
});
