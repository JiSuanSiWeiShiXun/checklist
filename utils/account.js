const cloud = require('./cloud');
const toast = title => wx.showToast({ title, icon: 'none' });
function logged() {
  try { return cloud.enabled(); } catch (_) { return false; }
}
function firstPrompt() {
  try {
    if (cloud.enabled() || wx.getStorageSync('loginAsked')) return false;
    wx.setStorageSync('loginAsked', true);
    return true;
  } catch (_) { return false; }
}
const methods = {
  closeAccount() { if (!this.data.accountBusy) this.setData({ account: '' }); },
  keepAccount() {},
  async confirmLogin() {
    if (this.data.accountBusy) return;
    const id = cloud.session();
    this.setData({ accountBusy: true });
    try {
      const saved = this.data.account === 'saved';
      const result = await cloud.login();
      if (id !== cloud.session()) return;
      this.setData({ account: '' });
      if (!result || result.again) toast(cloud.status());
      else if (saved) toast('已存到云端');
      else if (result.added > 0) toast(`找回 ${result.added} 张清单`);
      else toast(result.count ? `${result.count} 张清单已存到云端` : '登录好了');
      if (result && this.afterLogin) this.afterLogin();
    } catch (_) { if (id === cloud.session()) toast('登录失败，请稍后再试'); }
    finally { this.setData({ accountBusy: false }); }
  },
};
module.exports = { firstPrompt, logged, methods, toast };
