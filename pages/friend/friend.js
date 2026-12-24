const { writeChecklists, showError } = require('../../utils/checklists');
const { project, truncate } = require('../../utils/share');
const { enabled } = require('../../utils/cloud');
const { open } = require('../../utils/hubu');
const { view } = require('../detail/items');
const { onShareAppMessage } = require('../../utils/recommend');

Page({
  onShareAppMessage,
  data: { message: '正在打开清单', title: '', senderName: '', description: '', rows: [], total: 0, saved: false },
  async onLoad({ share }) {
    if (!/^[A-Z2-7]{26}$/.test(share)) return this.setData({ message: '这份清单已失效' });
    try {
      const remote = await open(share);
      const senderName = typeof remote.name === 'string' ? remote.name.trim() : '';
      const copy = project(remote, true, true);
      delete copy.name;
      const rendered = view(copy, '', []);
      const rows = rendered.rows.map(row => row.group && row.count ? { ...row, count: `${row.count.split('/').pop()} 件` } : row);
      const { total } = rendered;
      this.copy = copy;
      const navTitle = senderName ? `${truncate(senderName, 12)} 分享给你` : '好友分享给你';
      this.setData({ message: '', senderName, navTitle, title: copy.title, description: copy.description || '', rows, total });
      if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: this.data.navTitle });
    } catch (e) {
      this.setData({ message: e.statusCode === 404 ? '这份清单已失效' : '暂时打不开，请稍后再试' });
      if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: '好友分享给你' });
    }
  },
  onHint() { wx.showToast({ title: '存下后就能打勾', icon: 'none' }); },
  save() {
    if (!this.copy || this.data.saved) return;
    try {
      writeChecklists({ create: this.copy });
      this.setData({ saved: true });
      if (enabled()) return this.home();
      wx.setStorageSync('loginAsked', true);
      wx.switchTab({ url: '/pages/index/index', success() {
        const home = getCurrentPages().pop();
        if (home) home.setData({ account: 'saved' });
      } });
    } catch (e) { showError(e); }
  },
  home() { wx.switchTab({ url: '/pages/index/index' }); },
});
