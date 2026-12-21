const store = require('./utils/store');
const { createMoving } = require('./utils/moving');

App({
  onShow() {
    this.resumeMoving();
  },

  resumeMoving() {
    if (!this.moving) return;
    if (this.movingRefresh) this.movingRefresh();
    else this.moving.sync().catch(() => { /* The persisted queue will retry on reconnect. */ });
  },

  globalData: {
    userInfo: null,
    loginReady: null,
  },

  onLaunch() {
    this.moving = createMoving();
    wx.onNetworkStatusChange(({ isConnected }) => {
      this.networkOffline = !isConnected;
      if (this.movingNetwork) this.movingNetwork(this.networkOffline);
      if (isConnected) this.resumeMoving();
    });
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
