const cloud = require('./utils/cloud');
const storage = require('./utils/checklists');
App({
  onLaunch({ scene }) {
    if (scene === 1154) return;
    storage.onWrite = () => cloud.schedule();
    wx.onNetworkStatusChange(({ isConnected }) => { if (isConnected) cloud.sync(); });
  },
  onShow({ scene }) { if (scene !== 1154) cloud.sync(); },
});
