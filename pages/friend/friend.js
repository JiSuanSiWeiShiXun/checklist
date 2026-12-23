const { readChecklists, writeChecklists, showError } = require('../../utils/checklists');
const { onShareAppMessage } = require('../../utils/recommend');
const { project } = require('../../utils/share');
const { enabled } = require('../../utils/cloud');
const { open } = require('../../utils/hubu');
const { view } = require('../detail/items');

Page({
  onShareAppMessage,
  data: { message: '正在打开清单' },
  async onLoad({ share }) {
    if (!/^[A-Z2-7]{26}$/.test(share)) return this.setData({ message: '这份清单已失效' });
    try {
      const copy = project(await open(share), true, true);
      const { rows, total } = view(copy, '', []);
      this.copy = copy;
      this.setData({ message: '', title: copy.title, description: copy.description || '', rows, total });
    } catch (e) {
      this.setData({ message: e.statusCode === 404 ? '这份清单已失效' : '暂时打不开，请稍后再试' });
    }
  },
  save() {
    if (!this.copy || this.data.saved) return;
    try {
      const lists = readChecklists();
      lists.push(this.copy);
      writeChecklists(lists, [this.copy]);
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
