const store = require('./utils/store');
App({
  globalData: {
    userInfo: null,
    loginReady: null,
  },

  onLaunch() {
    this.loginReady = new Promise((resolve) => {
      try {
        const userInfo = store.get('userInfo');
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
