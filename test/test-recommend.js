const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const pages = {};
for (const route of require('../app.json').pages) {
  global.Page = definition => { pages[route] = definition; };
  require('../' + route);
}
function open(route, options = {}) {
  const definition = pages[route];
  const page = { ...definition, options, data: structuredClone(definition.data),
    setData(fields) { Object.assign(this.data, fields); } };
  page.onLoad?.(options);
  page.onShow?.();
  return page;
}

test('Moments single page never touches storage, even on repeated shows', () => {
  const calls = [];
  global.wx = new Proxy({ getLaunchOptionsSync: () => ({ scene: 1154 }) }, {
    get(target, key) { return target[key] || (() => calls.push(key)); },
  });
  const home = open('pages/index/index');
  home.onShow();
  assert.equal(home.data.singlePage, true);
  assert.deepEqual(calls, []);
});

test('normal launch preserves saved data and every menu recommends only the app', () => {
  const list = { id: 'private-id', title: '旅行🧳?id=家&房号#1', categoryId: 'default', pinned: true,
    items: [{ id: 'group', title: '证件', children: [{ id: 'child', title: '私人物品<&>', checked: true }] }] };
  const saved = { checklists: [list], categories: [{ id: 'default', name: '私人分类' }],
    phase3_migrated: true, vibrateOnCheck: false };
  global.wx = {
    getLaunchOptionsSync: () => ({ scene: 1007 }),
    getSystemInfoSync: () => ({ statusBarHeight: 24 }),
    getStorageSync: key => structuredClone(saved[key]),
    setStorageSync: () => assert.fail('existing records must not be rewritten'),
  };
  const title = '万物皆可清单：出门、搬家、采购，一项项勾掉';
  for (const route of Object.keys(pages)) {
    const page = open(route, { id: list.id, name: list.title });
    if (route === 'pages/detail/detail') assert.equal(page.data.title, list.title);
    assert.deepEqual(page.onShareAppMessage({ from: 'menu' }), {
      title, path: '/pages/index/index', imageUrl: '/static/share-friend.png',
    });
    page.onShow?.();
    assert(!page.data.shareNotice);
    if (route === 'pages/index/index') {
      assert.equal(page.data.singlePage, false);
      assert.equal(page.data.pinnedChecklists[0].title, list.title);
      assert.equal(page.data.pinnedChecklists[0]._percent, 100);
      assert.deepEqual(page.onShareTimeline(), { title, query: '', imageUrl: '/static/share-timeline.png' });
      page.onShow();
      assert(!page.data.shareNotice);
    } else {
      assert.equal(page.onShareTimeline, undefined);
    }
  }
  for (const image of ['share-friend.png', 'share-timeline.png']) {
    assert.ok(fs.statSync(path.join(__dirname, '../static', image)).size > 0);
  }
});
