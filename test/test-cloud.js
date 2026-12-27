const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../utils/hubu');
const cloud = require('../utils/cloud');
const { readChecklists: lists, writeChecklists } = require('../utils/checklists');
const clone = structuredClone;
const old = [{id:'a', title:'搬家', items:[{id:'c',title:'书',checked:true,note:'自用'}]}, {id:'b', title:'旧空单'}];
let phone, calls, handler, logins;
global.getCurrentPages = () => [];
test.beforeEach(() => {
  global.getCurrentPages = () => [];
  phone = {checklists:clone(old)};
  calls = []; logins = 0;
  global.wx = {
    getStorageSync: k => clone(phone[k]), setStorageSync: (k,v) => { phone[k] = clone(v); },
    getStorageInfoSync: () => ({keys:Object.keys(phone)}),removeStorageSync:k=>{delete phone[k]},
    getSystemInfoSync: () => ({platform:'ios',system:'iOS 17.2',version:'8.0.56'}),
    getLaunchOptionsSync: () => ({scene:1001,query:{channel:'invite_number',openid:'not-public'}}),
    getAccountInfoSync: () => ({miniProgram:{version:'1.2.0'}}),
    login: o => o.success({code:'once'+(++logins)}),
    request: o => { calls.push(clone({method:o.method,data:o.data,url:o.url,header:o.header})); handler(o); },
  };
  auth.forget();
});
test.afterEach(()=>cloud.logout());
const ok=(o,data)=>o.success({statusCode:200,data});
const token=o=>ok(o,{access_token:'test'+logins,expires_in:900});
const exchange=o=>o.url.endsWith('exchange');

test('Hubu legacy retry uses fresh code; no arbitrary campaign ids or personal data',async()=>{
  handler=o=>calls.length===1?o.success({statusCode:400}):token(o);
  await auth.authorize();
  assert.deepEqual(calls[0].data,{app_id:'qingdan',code:'once1',client:{scene:1001,platform:'ios',os_version:'17.2',wechat_version:'8.0.56',app_version:'1.2.0'}});
  assert.deepEqual(calls[1].data,{app_id:'qingdan',code:'once2'});
  auth.forget();wx.getLaunchOptionsSync=()=>({query:{channel:'poster_1'}});await auth.authorize();
  assert.equal(calls[2].data.client.channel,'poster_1');
});
test('expiry and 401 silently exchange once; no tickets written to storage',async t=>{
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  handler=o=>exchange(o)?token(o):logins===2?o.success({statusCode:401}):ok(o,{});
  await Promise.all([auth.authorize(),auth.authorize()]);assert.equal(logins,1);
  now+=901000;await auth.api('sync',{});assert.equal(logins,3);
  assert.equal(calls.at(-1).header.Authorization,'Bearer test3');assert.deepEqual(phone,{checklists:old});
});
const tick = () => new Promise(setImmediate);
let serial = 0;
function remote() {
  const records = new Map();
  let epoch;
  handler = o => {
    if (exchange(o)) return token(o);
    if (o.method === 'DELETE') {
      if (!epoch || epoch !== o.header['X-Qingdan-Epoch']) return o.success({ statusCode: 410 });
      records.clear(); epoch = null; return ok(o, {}); }
    if (o.url.endsWith('account')) return ok(o, { epoch: epoch ||= 'account-' + ++serial });
    if (!epoch || epoch !== o.data.epoch) return o.success({ statusCode: 410 });
    const conflicts = [];
    for (const { id, version, data } of o.data.changes) {
      const prev = records.get(id);
      if (prev && JSON.stringify(prev.data) === JSON.stringify(data)) continue;
      if (version !== (prev?.version || 0)) conflicts.push(id);
      else records.set(id, { id, version: version + 1, data: clone(data) });
    }
    ok(o, { epoch, records: clone([...records.values()]), conflicts });
  };
  return records;
}
function change(id, patch) {
  writeChecklists({seen: lists().filter(r=>r.id===id), edit: ([r]) => [Object.assign(r,patch)]});
}
function remove(id) { writeChecklists({seen:lists().filter(r=>r.id===id), remove:true}); }
function other(rows, patch) {
  const row = rows.get('a');
  row.version++;
  row.data = patch ? { ...row.data, ...patch } : null;
}
function detail() {
  const p = page('detail');
  p.onLoad({ id: 'a' }); p.onShow();
  global.getCurrentPages = () => [p];
  return p;
}

test('upgrade, offline writes and a lost response recover on network notification; logout and erase leave local data', async () => {
  let network;
  global.App = app => app.onLaunch({ scene: 1001 });
  wx.onNetworkStatusChange = fn => { network = fn; };
  require('../app');
  const rows = remote(), online = handler;
  handler = o => o.url.endsWith('sync') ? o.fail({}) : online(o);
  await cloud.login(); assert.deepEqual(phone.checklists, old); assert.equal(rows.size, 0);
  change('a', { title: '离线改名' });
  const saved = lists();
  handler = o => online({ ...o, success: () => o.fail({}) });
  await cloud.sync(); assert.deepEqual(lists(), saved); assert.equal(rows.size, 2);
  handler = online; network({ isConnected: true }); await tick();
  assert.deepEqual(calls.at(-1).data, calls.at(-2).data);
  assert.equal(rows.get('a').version, 1); assert.deepEqual(lists(), saved);
  cloud.logout(); assert.deepEqual(lists(), saved);
  await cloud.login(); await cloud.erase(cloud.epoch()); assert.deepEqual(lists(), saved);
  assert.equal(rows.size, 0); assert(!cloud.enabled());
});

test('simulated WeChat storage isolates accounts; same account on another phone pulls every list', async () => {
  const rows = remote(); await cloud.login(); const first = phone; auth.forget();
  phone = {}; assert(!cloud.enabled()); writeChecklists({create:{id:'different',title:'小号'}});
  phone = first; assert.deepEqual(lists(), old); assert.equal(rows.size, 2);
  phone = {}; await cloud.login(); assert.deepEqual(lists(), old);
});

for (const during of [false, true]) test(`missing cache + add ${during ? 'during pull' : 'offline'} never sends deletes`, async () => {
  const rows = remote(); await cloud.login(); delete phone.checklists;
  const online = handler, add = () => writeChecklists({create:{ id: 'c', title: '新建' }});
  if (during) handler = o => { add(); online(o); }; else add();
  await cloud.sync(); handler = online; await cloud.sync();
  assert.equal(lists().length, 3); assert.deepEqual(rows.get('a').data, old[0]);
  assert.throws(()=>writeChecklists([])); await cloud.sync(); assert.equal(lists().length, 3);
  for (const r of lists()) remove(r.id);
  await cloud.sync(); assert.deepEqual(lists(), []); assert([...rows.values()].every(r => r.data === null));
});

for (const field of ['title', 'item', 'delete']) test(`stale ${field} editor never overwrites a pull`, async () => {
  const rows = remote(); await cloud.login(); const p = detail();
  let save, message; wx.showToast = o => { message = o.title; };
  if (field === 'title') {
    p.onEditChecklist(); p.data.editTitle = '改名'; save = () => p.onConfirmEdit();
  } else {
    p.onEditItem({ detail: { id: 'c' } });
    if (field === 'delete') {
      p.list.items[0].isGroup = true;
      p.list.items[0].children = [{ id: 'child', title: '书', checked: true }];
      p.onDeleteItem();
      save = () => p.onConfirmDelete();
    }
    else save = () => p.onItemInput({ currentTarget: { dataset: {field:'title'} }, detail: { value:'新书' } });
  }
  other(rows, { description: '别处改的' }); await cloud.sync(); p.onShow(); save(); await cloud.sync();
  assert.equal(rows.get('a').data.description, '别处改的');
  if (field === 'delete') {
    assert.match(message,/重新选择/); assert.equal(rows.size,2); assert.equal(rows.get('a').data.items.length,1); return;
  }
  assert.equal(rows.size, 3);
  const own = rows.get(p.listId).data;
  assert.match(own.title, /（另一台手机改的）$/); assert(!own.description);
  if (field === 'item') assert.equal(own.items[0].title, '新书');
});

const event = id => ({currentTarget:{dataset:{id}}});
for (const action of ['check', 'drag', 'rename']) for (const count of [1, 2, 3]) {
  test(`open page: ${action} after ${count} upload acknowledgements`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 });
    const store = require('../utils/checklists'), previous = store.onWrite;
    store.onWrite = () => cloud.schedule();
    t.after(() => { store.onWrite = previous; });
    const prompts = [];
    wx.showToast = wx.showModal = o => prompts.push(o.title);
    phone.phase3_migrated = true;
    const ids = ['a', 'b', 'c'];
    phone.checklists = ids.map((id, i) => ({ id, title: id, updatedAt: 3 - i, categoryId: 'default',
      items: [1, 2, 3, 4].map(n => ({ id: String(n), title: String(n), checked: false })) }));
    const rows = remote(), online = handler;
    await cloud.login();
    const p = page(action === 'check' ? 'detail' : 'index');
    if (action === 'check') p.onLoad({ id: 'a' });
    p.onShow(); global.getCurrentPages = () => [p];
    const order = [...ids];
    function edit(n) {
      if (action === 'check') p.onToggle({ detail: { id: String(n) } });
      if (action === 'rename') {
        p.onEditChecklist(event('a')); p.data.editTitle = '标题' + n; p.onConfirmEdit();
      }
      if (action === 'drag') {
        p.onDragStart();
        p.createSelectorQuery = () => ({ selectAll: () => ({ boundingClientRect() {} }),
          exec: cb => cb([[{ bottom: 10 }, { bottom: 20 }, { bottom: 30 }]]) });
        p.onDragEnd({ currentTarget: { dataset: { section: 'normal', index: 0, id: order[0] } },
          changedTouches: [{ clientY: 25 }] });
        order.push(order.shift());
      }
    }
    function verify(n) {
      const local = lists();
      assert.deepEqual(prompts, []);
      assert.deepEqual(local.map(c => c.id), order);
      assert.equal(rows.size, ids.length);
      assert.deepEqual(local, order.map(id => rows.get(id).data));
      assert.deepEqual(local.map(c => c.title), order.map(id =>
        action === 'rename' && id === 'a' ? '标题' + n : id));
      if (action === 'check') {
        assert.equal(p.listId, 'a');
        assert.deepEqual(local[0].items.map(i => i.checked), [1, 2, 3, 4].map(i => i <= n));
      }
      if (action === 'drag') assert.deepEqual(p.data.normalChecklists.map(c => c.id), order);
    }
    let release;
    handler = o => online({ ...o, success: reply => { release = () => o.success(reply); } });
    edit(1);
    for (let n = 1; n <= count; n++) {
      t.mock.timers.tick(500); await tick();
      assert.equal(rows.get('a').version, 1 + n);
      t.mock.timers.tick(100);
      if (n < count) edit(n + 1); // Still waiting for the previous upload.
      t.mock.timers.tick(100); release(); await tick();
    }
    verify(count);
    handler = online;
    edit(count + 1); t.mock.timers.tick(500); await tick();
    verify(count + 1);
  });
}

test('a local edit and undo still invalidate an earlier delete, but a no-op does not', () => {
  const [a, b] = lists();
  change('a', { title: '改名' }); change('a', { title: a.title });
  change('b', { title: b.title });
  assert.throws(() => writeChecklists({ seen: [a], remove: true }), /重新选择/);
  writeChecklists({ seen: [b], remove: true });
  assert.deepEqual(lists(), [old[0]]);
});

test('an old editor stays stale when a pull restores the exact original body', async () => {
  const rows = remote(); await cloud.login(); const p = detail();
  p.onEditChecklist(); p.data.editTitle = '我的标题';
  other(rows, { title: '别处的新标题' }); await cloud.sync();
  other(rows, { title: old[0].title }); await cloud.sync();
  p.onConfirmEdit(); await cloud.sync();
  assert.deepEqual(rows.get('a').data, old[0]); assert.equal(rows.size, 3);
  assert.equal(rows.get(p.listId).data.title, '我的标题（另一台手机改的）');
});

for (const fork of [false,true]) for (const choice of [0,2,3,4]) {
  test(`home menu keeps the original at long press: action ${choice}, fork ${fork}`, async () => {
    const rows = remote(); await cloud.login();
    if (fork) change('a',{title:'我的稿'});
    phone.phase3_migrated = true;
    phone.categories = [{id:'default',name:'默认'},{id:'target',name:'目标'}];
    const home = page('index'); home.onShow(); global.getCurrentPages = () => [home];
    let choose, toast;
    wx.showActionSheet = o => { choose = o.success; };
    wx.showToast = o => { toast = o.title; };
    home.onCardLongPress(event('a'));
    other(rows,{description:'REMOTE'}); await cloud.sync(); home.onShow(); choose({tapIndex:choice});
    if (choice === 2) choose({tapIndex:1});
    if (choice === 3) {
      assert.equal(home.data.editTitle, fork?'我的稿':'搬家');
      home.data.editTitle='新标题'; home.onShow(); home.onConfirmEdit();
    }
    if (choice === 4) home.onConfirmDelete();
    await cloud.sync();
    assert.deepEqual(rows.get('a').data,{...old[0],description:'REMOTE'});
    if (choice === 4) {
      assert.match(toast,/重新选择/); assert.equal(rows.size, fork?3:2);
    } else {
      const own=lists().find(c=>c.id!=='a' && (choice===0?c.pinned:choice===2?c.categoryId==='target':c.title.startsWith('新标题')));
      assert.match(own.title,/另一台手机改的/); assert(!own.description);
    }
  });
}

test('home title editor survives a pull before save and a repeated submit', async () => {
  const rows = remote(); await cloud.login(); phone.phase3_migrated=true;
  const p = page('index'); p.onShow(); global.getCurrentPages=()=>[p]; wx.showToast=()=>{};
  p.onEditChecklist(event('a')); p.data.editTitle='我的标题';
  other(rows,{description:'REMOTE'}); await cloud.sync(); p.onShow(); p.onConfirmEdit(); p.onConfirmEdit(); await cloud.sync();
  assert.equal(rows.get('a').data.description,'REMOTE'); assert.equal(rows.size,3);
  assert(lists().some(c=>c.title==='我的标题（另一台手机改的）' && !c.description));
});

test('write gate refuses missing or fabricated evidence, id changes and creation over an existing list', () => {
  const saved=clone(phone);
  for(const action of [{edit:()=>[]},{remove:true},{seen:[clone(old[0])],remove:true},
    {seen:lists(),edit:()=>[clone(old[0])]}, {seen:lists(),edit:([r])=>[Object.assign(r,{id:'b'})]},
    {create:{id:'a',title:'collision'}}]) assert.throws(()=>writeChecklists(action),/重新选择/);
  assert.deepEqual(phone,saved);
});

test('deleting a category checks its original members before moving any of them', async () => {
  phone.checklists.forEach(c=>c.categoryId='cat'); phone.categories=[{id:'cat',name:'分类'}];
  const rows=remote(); await cloud.login(); const p=page('category-manage'); p.onLoad();
  let yes,toast; wx.showModal=o=>{yes=o.success;}; wx.showToast=o=>{toast=o.title;};
  p.onDeleteCategory(event('cat')); other(rows,{title:'对方修改'}); await cloud.sync(); yes({confirm:true});
  assert.match(toast,/重新选择/); assert.equal(phone.categories.length,1);
  assert(lists().every(c=>c.categoryId==='cat')); assert.equal(lists()[0].title,'对方修改');
});

test('a confirmation for a stale home list cannot delete its replacement', async () => {
  const rows = remote(); await cloud.login(); const p = page('index');
  phone.phase3_migrated = true; p.onShow(); global.getCurrentPages = () => [p];
  wx.showToast = () => {};
  p.onDeleteChecklist({currentTarget:{dataset:{id:'a'}}}); other(rows,{title:'别处改的'});
  await cloud.sync(); p.onConfirmDelete(); await cloud.sync(); assert.equal(rows.get('a').data.title, '别处改的');
});

test('home confirmation closes and refreshes when another phone deletes the checklist', async () => {
  const rows = remote(); await cloud.login(); const p = page('index');
  phone.phase3_migrated = true; p.onShow(); global.getCurrentPages = () => [p];
  const toasts = []; wx.showToast = o => toasts.push(o.title);
  p.onDeleteChecklist(event('a'));
  other(rows, null); await cloud.sync();
  assert(p.data.deleteInfo);
  p.onConfirmDelete(); await cloud.sync();
  assert.equal(p.data.deleteInfo, null);
  assert.deepEqual(p.data.checklists.map(c => c.id), ['b']);
  assert.deepEqual(toasts, ['清单不存在了']);
  assert.equal(rows.get('a').data, null);
});

for (const action of ['logout','erase']) test(`two login dialogs share one request, ${action} invalidates its response`, async () => {
  const rows = remote(), online = handler;
  if (action === 'erase') await cloud.login();
  const home = page('index'), mine = page('mine');
  let release; const messages = []; wx.showToast = o => messages.push(o.title);
  handler = o => o.url.endsWith('account') && o.method === 'POST'
    ? online({...o,success:r => { release = () => o.success(r); }}) : online(o);
  calls = [];
  const waiting = [home.confirmLogin(), mine.confirmLogin()]; await tick();
  assert.equal(calls.filter(o=>o.url.endsWith('account')).length,1);
  if (action === 'erase') await cloud.erase(cloud.epoch()); else cloud.logout();
  change('a',{title:'退出后只在手机'}); release(); await Promise.all(waiting); await cloud.sync();
  assert(!cloud.enabled()); assert.deepEqual(messages,[]); assert.equal(rows.size,0);
  assert(!calls.some(o=>o.url.endsWith('sync')));
});

test('account confirmation stays bound to old epoch, delayed DELETE cannot touch a new account', async () => {
  const rows = remote(), online = handler; await cloud.login();
  const oldKey = cloud.epoch(), mine = page('mine'); let confirm, release;
  wx.showToast = () => {}; wx.showModal = o => { confirm = o.success; }; mine.openAccount(); mine.erase();
  handler = o => o.method === 'DELETE' ? release = () => online(o) : online(o);
  const pending = confirm({confirm:true}); await tick();
  assert.equal(calls.at(-1).header['X-Qingdan-Epoch'],oldKey);
  handler = online;
  await auth.api('account',{epoch:oldKey},'DELETE'); const {epoch} = await auth.api('account',{});
  rows.set('new',{id:'new',version:1,data:{id:'new',title:'新账号'}});
  release(); await pending; assert(!cloud.enabled()); assert.equal(rows.get('new').data.title,'新账号');
  await cloud.login(); assert.equal(cloud.epoch(),epoch); const n = calls.length;
  await assert.rejects(cloud.erase(oldKey)); assert.equal(calls.length,n);
  handler = o => exchange(o) ? token(o) : o.success({statusCode:401});
  await assert.rejects(cloud.erase(epoch)); assert.equal(calls.slice(n).filter(o=>o.method==='DELETE').length,1);
});

test('lost first sync + erasure stops all automatic sync until explicit login; restored backup never removes the phone version', async () => {
  const rows = remote(), online = handler;
  handler = o => o.url.endsWith('sync') ? online({...o,success:()=>o.fail({})}) : online(o);
  await cloud.login(); assert.equal(rows.size, 2); handler = online;
  await auth.api('account', {epoch:cloud.epoch()}, 'DELETE'); await cloud.sync(); await cloud.sync();
  assert(!cloud.enabled()); assert.equal(rows.size, 0); assert.deepEqual(lists(), old);
  assert.equal(calls.filter(o => o.method !== 'DELETE' && o.url.endsWith('account') && o.data).length, 1);
  await cloud.login(); await auth.api('account', {epoch:cloud.epoch()}, 'DELETE'); await auth.api('account', {});
  rows.set('a', { id:'a', version:1, data:{id:'a',title:'旧备份'} });
  await cloud.sync(); assert(!cloud.enabled()); assert.deepEqual(lists(), old);
  await cloud.login(); await cloud.sync(); assert.equal(rows.size,3);
  assert(lists().some(r => r.items?.[0].note === '自用'));
});

test('reject old versions, old tombstones, same-version mutations, damaged trees and incomplete acknowledgements', async () => {
  const rows = remote(); await cloud.login(); other(rows,{ title:'更新' }); await cloud.sync();
  const saved = clone(phone), row = clone(rows.get('a'));
  for (const bad of [{...row,version:1,data:old[0]}, {...row,version:1,data:null}, {...row,data:old[0]},
    {...row,version:3,data:{...old[0],items:[null]}}, {...row,version:3,data:undefined}]) {
    rows.set('a',bad); await cloud.sync(); assert.deepEqual(phone,saved);
  }
  rows.set('a',row); change('a',{title:'待传'}); const pending = clone(phone);
  for (const records of [[], [{id:'a',version:3,data:{id:'a',title:'待传'}}, rows.get('b')]]) {
    handler = o => ok(o,{epoch:cloud.epoch(),records,conflicts:[]}); await cloud.sync();
    assert.deepEqual(phone,pending); assert.match(cloud.status(),/等待同步/);
  }
});

test('conflict redirects continued in-flight edits onto one local fork', async () => {
  const rows = remote(); await cloud.login(); const p = detail(); other(rows,{title:'甲'});
  const edit = value => p._change(list => { list.description = value; });
  edit('B1'); const online = handler;
  handler = o => { edit('B2'); online(o); }; await cloud.sync();
  assert.notEqual(p.listId, 'a'); assert.equal(p.list.description, 'B2');
  handler = o => { edit('B3'); online(o); }; await cloud.sync();
  handler = online; await cloud.sync(); await cloud.sync();
  assert.equal(rows.size, 3); assert.equal(rows.get('a').data.title,'甲');
  assert.equal(rows.get(p.listId).data.description,'B3'); assert.deepEqual(calls.at(-1).data.changes,[]);
});

test('either order of delete vs edit keeps edited contents', async () => {
  const rows = remote(); await cloud.login(); remove('a'); other(rows,{title:'保留'}); await cloud.sync();
  assert.equal(lists().find(r=>r.id==='a').title,'保留');
  other(rows,null); change('a',{description:'不丢'}); await cloud.sync(); await cloud.sync();
  assert.equal(rows.get('a').data,null); assert(lists().some(r=>r.description==='不丢'));
});

for (const after of [false,true]) test(`interrupt ${after?'after':'before'} atomic storage commit, restart never re-uploads a pull`, async () => {
  const rows = remote(); await cloud.login(); other(rows,{title:'新版'});
  const set = wx.setStorageSync;
  wx.setStorageSync = (k,v) => { assert.equal(k,'checklists'); if(after) set(k,v); throw Error('interrupted'); };
  await cloud.sync(); wx.setStorageSync = set; auth.forget(); await cloud.sync();
  assert.equal(lists()[0].title,'新版'); assert.deepEqual(calls.at(-1).data.changes,[]); assert.equal(rows.size,2);
});

test('Hubu failure is not a rejected document and never clears pending writes', async () => {
  remote(); await cloud.login(); change('a',{title:'待传'}); const online = handler;
  handler = o => online({...o,success:()=>o.fail({})}); await cloud.sync(); auth.forget();
  const saved = clone(phone); handler = o => o.success({statusCode:400}); await cloud.sync();
  assert(calls.slice(-2).every(exchange)); assert.match(cloud.status(),/登录失败/); assert.deepEqual(phone,saved);
  handler = o => exchange(o) ? token(o) : o.success({statusCode:400}); await cloud.sync();
  assert.match(cloud.status(),/格式/); assert.deepEqual(phone,saved);
  handler = online; await cloud.sync(); assert.equal(lists()[0].title,'待传');
});

test('logout and account deletion ignore a late pull', async () => {
  for (const erase of [false,true]) {
    phone = {checklists:clone(old)};
    const rows = remote(); await cloud.login(); const online = handler; other(rows,null);
    let answer; handler = o => exchange(o) || o.method === 'DELETE' ? online(o) : answer = () => online(o);
    const running = cloud.sync(); await tick(); const stop = erase ? cloud.erase(cloud.epoch()) : cloud.logout();
    answer(); await running; await stop; assert.deepEqual(lists(),old); assert(!cloud.enabled());
  }
});

const { firstPrompt } = require('../utils/account');
const { project } = require('../utils/share');
function page(route){
  let def;
  global.Page=p=>{def=p};
  const module=require.resolve('../pages/'+route+'/'+route);
  delete require.cache[module];require(module);
  return {...def,data:clone(def.data),setData(patch){Object.assign(this.data,patch)}};
}
test('mine copies the configured contact and the complete accepted bearer subject', async t => {
  const config = require('../utils/config'), address = config.contactEmail;
  const copied = [], messages = [];
  wx.setClipboardData = o => { copied.push(o.data); o.success(); };
  wx.showToast = o => messages.push(o.title);
  config.contactEmail = '';
  t.after(() => { config.contactEmail = address; });
  const empty = page('mine');
  assert.equal(empty.data.contactEmail, ''); empty.copyContactEmail(); assert.deepEqual(copied, []);
  const markup = require('node:fs').readFileSync(require.resolve('../pages/mine/mine.wxml'), 'utf8');
  assert.match(markup, /<view wx:if="{{contactEmail}}" class="settings-row contact-row" bindtap="copyContactEmail">/);
  config.contactEmail = address;
  const mine = page('mine');
  assert.equal(mine.data.contactEmail, address); mine.copyContactEmail();
  assert.deepEqual(copied, [address]); assert.deepEqual(messages, ['邮箱已复制']);

  const subject = 'test-user-01234567-89ab-cdef', rows = remote(), online = handler;
  const jwt = ['header', Buffer.from(JSON.stringify({ sub: subject })).toString('base64url'), 'signature'].join('.');
  wx.base64ToArrayBuffer = value => Uint8Array.from(Buffer.from(value, 'base64')).buffer;
  handler = o => exchange(o) ? ok(o, { access_token: jwt, expires_in: 900 }) : online(o);
  await cloud.login(); assert.equal(rows.size, 2);
  mine.onShow(); mine.openAccount(); assert.equal(mine.data.userNumber, 'test-use…');
  assert.equal(JSON.stringify(mine.data).includes(subject), false);
  mine.copyUserNumber(); assert.deepEqual(copied, [address, subject]); assert.equal(messages.at(-1), '编号已复制');
  auth.forget(); // Simulate a fresh process with the locally cached account epoch.
  assert.equal(cloud.userId(), subject);
  cloud.logout(); mine.copyUserNumber(); assert.equal(cloud.userId(), ''); assert.equal(phone.cloudUser, undefined);
  assert.deepEqual(copied, [address, subject]);
});
test('first prompt is optional, once per WeChat account, never a login request',()=>{
  assert(firstPrompt());assert(!firstPrompt());assert.equal(logins,0);
  assert.equal(cloud.enabled(),false);assert.deepEqual(phone.checklists,old);
});
test('share projection recursively drops note, description, IDs, moving details and checks',()=>{
  const source={...old[0],description:'private',move:{tab:'pack'},items:[{id:'group',title:'A',children:[{...old[0].items[0],moveState:'packed'}]}]};
  const bare=project(source,false);
  for(const field of ['id','note','description','checked','move','moveState'])assert(!JSON.stringify(bare).includes('"'+field+'"'));
  const copy=project(source,true,true);
  assert.equal(copy.description,'private');assert.notEqual(copy.id,source.id);
  const leaf=copy.items[0].children[0];assert.equal(leaf.note,'自用');assert.equal(leaf.checked,false);assert.notEqual(leaf.id,'c');
});
test('share names are optional, grapheme-safe in cards and part of the prepared payload',()=>{
  const source = { title: '旅行🧳清单', items: [] };
  assert.equal(project(source, false).name, undefined);
  assert.equal(require('../utils/share').cardTitle(source.title, 0), '旅行🧳清单，共 0 件');
  assert.match(require('../utils/share').cardTitle('很长很长很长很长很长很长很长很长很长很长', 3, '小王🧳很长很长很长'), /^小王🧳很长/);
  assert(!require('../utils/share').truncate('😀😀😀', 2).includes('�'));
});
test('sender must opt in; a late note-inclusive response cannot override the current card or menu',async()=>{
  const p=page('detail');p.list=old[0];p.onSend();assert.equal(p.data.account,'login');assert.equal(logins,0);
  remote();await cloud.login();const queue=[];handler=o=>queue.push(o);
  p.onSend();await new Promise(setImmediate);
  p.toggleNotes({detail:{value:true}});await new Promise(setImmediate);
  p.toggleNotes({detail:{value:false}});await new Promise(setImmediate);
  assert.equal(queue.length,2);assert.deepEqual(queue.map(o=>o.data.notes),[false,true]);
  assert.equal(queue[0].data.list.items[0].note,undefined);assert.equal(queue[1].data.list.items[0].note,'自用');
  ok(queue[0],{id:'A'.repeat(26)});ok(queue[1],{id:'B'.repeat(26)});await new Promise(setImmediate);
  assert.equal(p.onShareAppMessage({from:'button'}).path,'/pages/friend/friend?share='+'A'.repeat(26));
  assert.equal(p.onShareAppMessage({from:'menu'}).path,'/pages/index/index');
  for (let i=0; i<5; i++) { p.onCloseSheet(); p.onSend(); await tick(); assert(p.data.ready); }
  assert.equal(queue.length,2);
});

const shareNotice = '好友点开卡片就能保存，30 天内有效';
for (const vibration of [true, false]) test(`return from a checklist card picker once (vibration ${vibration})`, async t => {
  remote(); await cloud.login(); const p = detail();
  const vibrations = []; wx.vibrateShort = o => vibrations.push(o.type);
  phone.vibrateOnCheck = vibration;
  handler = o => ok(o, {id:'A'.repeat(26)});
  p.onSend(); await tick(); assert(p.data.ready);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(p.onShareAppMessage({from:'button'}).path, '/pages/friend/friend?share='+'A'.repeat(26));
  p.onCloud(true, new Map()); // Sync may refresh the page while the picker is open.
  assert.equal(p.data.sheet, 'share'); assert(!p.data.shareNotice);
  p.onHide(); p.onCloud(true, new Map());
  assert.equal(p.data.sheet, 'share'); assert(!p.data.shareNotice);
  p.onShow(); // Same return path whether the user sent the card or canceled.
  assert.equal(p.data.sheet, ''); assert(!p.data.ready);
  assert.equal(p.data.title, old[0].title);
  assert.equal(p.data.shareNotice, shareNotice);
  assert.deepEqual(vibrations, vibration ? ['light'] : []);
  t.mock.timers.tick(1000); p.onShow(); p.onCloud(true, new Map());
  p.onSwipeDelete({detail:{id:'c'}});
  assert.match(p.data.undoToast, /已删除/); assert.equal(p.data.shareNotice, shareNotice);
  t.mock.timers.tick(999); assert.equal(p.data.shareNotice, shareNotice);
  t.mock.timers.tick(1); assert(!p.data.shareNotice); assert.match(p.data.undoToast, /已删除/);
  p.onUndoDelete(); assert.equal(p.list.items[0].id, 'c');
  p.onHide(); p.onShow(); assert(!p.data.shareNotice);
  assert.deepEqual(vibrations, vibration ? ['light'] : []);
  p.onSend(); await tick(); assert(p.data.ready);
  assert.match(p.onShareAppMessage({from:'button'}).path, /^\/pages\/friend\/friend/);
  p.onShow(); // A new valid attempt can return even without a separate hide event.
  assert.equal(p.data.shareNotice, shareNotice);
  assert.deepEqual(vibrations, vibration ? ['light', 'light'] : []);
  p.onHide(); p.onShow(); assert(!p.data.shareNotice);
  p.onUnload();
});

test('only a valid checklist button share arms return feedback', async () => {
  remote(); await cloud.login(); const p = detail();
  wx.vibrateShort = () => assert.fail('unexpected share vibration');
  const queue = []; handler = o => queue.push(o);
  const resume = () => { p.onHide(); p.onShow(); assert(!p.data.shareNotice); };
  resume();
  p.onSend(); await tick(); assert(p.data.preparing);
  assert.equal(p.onShareAppMessage({from:'button'}).path, '/pages/index/index'); resume();
  queue.shift().success({statusCode:507}); await tick(); assert(p.data.shareError);
  assert.equal(p.onShareAppMessage({from:'button'}).path, '/pages/index/index'); resume();
  p.prepareCard(); await tick(); ok(queue.shift(), {id:'A'.repeat(26)}); await tick(); assert(p.data.ready);
  resume(); assert.equal(p.data.sheet, 'share'); // Merely having a prepared card is insufficient.
  assert.equal(p.onShareAppMessage({from:'menu'}).path, '/pages/index/index'); resume();
  assert.equal(p.data.sheet, 'share');
  assert.match(p.onShareAppMessage({from:'button'}).path, /^\/pages\/friend\/friend/);
  p.onCloseSheet(); resume(); // A deliberately dismissed panel clears stale intent.
  p.onUnload();
});
test('guest can read and save once before login, with no prior account or bearer header',async()=>{
  const p=page('friend');handler=o=>ok(o,old[0]);await p.onLoad({share:'A'.repeat(26)});
  assert.equal(logins,0);assert.deepEqual(calls[0].header,{});assert.equal(p.data.account,undefined);
  const home = page('index'); let arrive;
  wx.switchTab = o => { assert.equal(o.url, '/pages/index/index'); arrive = o.success; };
  p.save(); p.save(); assert.equal(phone.checklists.length,3); assert(!home.data.account); assert(!p.data.account);
  global.getCurrentPages = () => [home]; arrive(); assert.equal(home.data.account,'saved');assert.equal(logins,0);
  assert.equal(phone.checklists[2].items[0].checked,false);assert.notEqual(phone.checklists[2].id,'a');
});

// Load the shipped code, including its own storage and CSV modules. Never
// substitute today's code for missing git history in a shallow checkout.
const legacy = new Map();
function oldModule(file) {
  if (!legacy.has(file)) {
    const path = require('node:path').posix;
    const src = require('node:child_process').execFileSync('git', ['show',
      'b07abe8c08d2dcc64d0b645f2c9546722329b871:' + file + '.js'], {cwd:__dirname,encoding:'utf8'});
    const load = name => oldModule(path.join(path.dirname(file),name));
    const mod = {exports:{}};
    require('node:vm').compileFunction(src,['require','module','Page'],{filename:'1.1.2/'+file+'.js'})(load,mod,p=>{mod.exports=p;});
    legacy.set(file,mod.exports);
  }
  return legacy.get(file);
}
function oldHome() {
  const def = oldModule('pages/index/index');
  const p = {...def,data:clone(def.data),setData(v){ Object.assign(this.data,v); }};
  p.onShow(); assert(p._snapshot); return p;
}

test('real b07abe8 round trip: open, edit, delete, create, re-upgrade; no metadata in CSV, share or upload', async () => {
  phone.phase3_migrated=true; wx.showToast=()=>{}; wx.showModal=o=>o.success({confirm:true});
  const rows=remote(); await cloud.login(); assert(Array.isArray(phone.checklists));
  const original=clone(phone.checklists[0]._sync); assert(original.stamp);
  const home=oldHome(); assert.equal(home.data.checklists.length,2);
  home.onEditChecklist(event('a')); home.data.editTitle='在旧版修改'; home.onConfirmEdit();
  assert.deepEqual(phone.checklists[0]._sync,original);
  home.onDeleteChecklist(event('b')); home.onCreateChecklist(); home.data.newChecklistTitle='旧版新增'; home.onConfirmCreate();
  assert.equal(phone.checklists.length,2); assert(!phone.checklists[1]._sync);
  const csv = oldModule('utils/csv');
  for(const c of [phone.checklists[0], lists()[0]]) {
    for(const text of [csv.exportChecklistToCSV(c),require('../utils/csv').exportChecklistToCSV(c),JSON.stringify(project(c,true))]) {
      assert(!text.includes('_sync')); assert(!text.includes(original.epoch));
    }
  }
  const imported=csv.importCSVToChecklist(csv.exportChecklistToCSV(phone.checklists[0]),[]);
  assert.notEqual(imported.id,'a'); assert(!imported._sync);
  const upgraded=lists(); assert(!JSON.stringify(upgraded).includes('_sync'));
  await cloud.sync(); const sent=calls.at(-1).data.changes;
  assert(!JSON.stringify(sent).includes('_sync')); assert(sent.every(r=>r.data));
  assert.equal(sent.find(r=>r.id==='a').version,1);
  assert.deepEqual(lists(),[...upgraded,old[1]]); assert.equal(rows.get('a').data.title,'在旧版修改');
  assert.equal(rows.get(upgraded[1].id).data.title,'旧版新增');
  cloud.logout(); assert.equal(oldHome().data.checklists.length,3);
  await cloud.login(); await cloud.erase(cloud.epoch()); assert.equal(oldHome().data.checklists.length,3);
});

test('copied metadata cannot grant a new id the source version, and missing delete journal only restores', async () => {
  const rows=remote(); await cloud.login();
  wx.showToast = () => {};
  phone.checklists.push({...clone(phone.checklists[0]),id:'copy'});
  await cloud.sync(); assert.equal(calls.at(-1).data.changes[0].version,0); assert.equal(rows.get('copy').version,1);
  const store=wx.setStorageSync;
  wx.setStorageSync=(k,v)=>{ if(k==='cloudDeletes') throw Error('power off'); store(k,v); };
  assert.doesNotThrow(()=>remove('b')); wx.setStorageSync=store;
  assert(!lists().find(c=>c.id==='b')); await cloud.sync(); assert(lists().find(c=>c.id==='b'));
  assert.deepEqual(calls.at(-1).data.changes,[]);
  remove('b'); cloud.logout(); change('a',{title:'退出后改'}); await cloud.login();
  assert.equal(rows.get('b').data,null); assert.equal(rows.get('a').data.title,'退出后改');
});

// An edit retires only the revision actually seen by its author. Forks can
// change ids/titles, so track the unique body of each still-live user edit.
for (const mixed of [false,true]) test(`three phones, seed ${mixed?'0xba5e with pages, accounts and 1.1.2':'0x51a7 with sync failures'}`, async t => {
  let seed = mixed ? 0xba5e : 0x51a7;
  const rand = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n);
  t.mock.method(Math, 'random', () => rand(0x100000000) / 0x100000000);
  t.mock.timers.enable({ apis:['setTimeout'] });
  const rows = remote(), online = handler, store = wx.setStorageSync;
  const phones = [{}, {}, {}], live = new Set();
  const restart = () => {
    delete require.cache[require.resolve('../utils/cloud')];
    delete require.cache[require.resolve('../utils/hubu')];
    return require('../utils/cloud');
  };
  const clients = [];
  let previous;
  if (mixed) {
    phone = {}; const early=restart(); await early.login(); previous=early.epoch(); await early.erase(previous);
    wx.showToast=()=>{};
  }
  for (phone of phones) {
    const client = restart(); await client.login(); clients.push(client);
  }
  const counts = { add:0, edit:0, remove:0, offline:0, lost:0, interrupted:0, restart:0 };
  if (mixed) Object.assign(counts,{editor:0,rollback:0,logout:0,lateDelete:0});
  for (let i = 0; i < 450; i++) {
    handler = online;
    const n = rand(3), action = rand(mixed ? 15 : 11);
    phone = phones[n]; const values = lists();
    if (!values.length || action === 0) {
      const description = `body-${i}`;
      values.push({ id:`list-${i}`, title:'清单', description });
      writeChecklists({create:values.at(-1)}); live.add(description); counts.add++;
    } else if (action < 5) {
      const seen = values[rand(values.length)]; live.delete(seen.description);
      if (action === 1) { remove(seen.id); counts.remove++; }
      else {
        const description = `body-${i}`;
        change(seen.id, { description }); live.add(description); counts.edit++;
      }
    } else if (action === 5) { clients[n] = restart(); counts.restart++; }
    else if (action === 11 || action === 12) {
      phone.phase3_migrated=true;
      const seen = values[rand(values.length)], description=`body-${i}`;
      const p = action===11 ? page('index') : oldHome();
      p.onShow(); p.onEditChecklist(event(seen.id)); p.data.editDescription = description;
      if (action===11) {
        global.getCurrentPages=()=>[p]; await clients[n].sync(); p.onShow(); global.getCurrentPages=()=>[];
        counts.editor++;
      } else counts.rollback++;
      p.onConfirmEdit(); assert(lists().some(c=>c.description===description));
      live.delete(seen.description); live.add(description);
      if (action===12) clients[n]=restart();
    } else if (action===13) {
      const client=clients[n]; client.logout(); let release;
      handler=o=>exchange(o)?token(o):online({...o,success:r=>{release=()=>o.success(r);}});
      const late=client.login(); await tick(); client.logout(); release(); await late;
      assert(!client.enabled()); handler=online; await client.login(); counts.logout++;
    } else if (action===14) {
      // Deliver an old phone session's DELETE after the current phone syncs.
      const earlier={cloudEnabled:previous}, stale=restart(); let release; phone=earlier;
      handler=o=>exchange(o)?token(o):release=()=>online(o);
      const late=stale.erase(previous); await tick(); handler=online;
      phone=phones[n]; await clients[n].sync(); const before=clone(rows);
      phone=earlier; release(); await assert.rejects(late,e=>e.statusCode===410);
      assert.deepEqual(rows,before); assert(!stale.enabled()); counts.lateDelete++;
    } else {
      handler = o => {
        if (exchange(o)) return token(o);
        if (action === 6) { counts.offline++; return o.fail({}); }
        if (action === 7) { counts.lost++; return online({...o,success:()=>o.fail({})}); }
        online(o);
      };
      if (action === 8) wx.setStorageSync = (k,v) => {
        if (rand(2)) store(k,v);
        counts.interrupted++; throw Error('power off');
      };
      await clients[n].sync(); wx.setStorageSync = store;
      if (action === 8) clients[n] = restart();
    }
  }
  handler = online;
  for (let pass=0; pass<4; pass++) for (const [n,client] of clients.entries()) {
    phone = phones[n]; await client.sync();
  }
  for (const [name,count] of Object.entries(counts)) assert(count > 0,name);
  const final = [...rows.values()].filter(r => r.data).map(r => r.data.description).sort();
  for (const revision of live) assert(final.includes(revision), `lost ${revision}`);
  for (phone of phones) assert.deepEqual(lists().map(r => r.description).sort(), final);
});


test('temporary share failure, expired share, quota and length have different messages; use runtime version', async () => {
  const guest = page('friend'), card = {share:'A'.repeat(26)};
  handler = o => o.success({statusCode:503}); await guest.onLoad(card); assert.match(guest.data.message,/暂时/);
  handler = o => o.success({statusCode:404}); await guest.onLoad(card); assert.match(guest.data.message,/失效/);
  remote(); await cloud.login(); const p=detail();
  const mine = page('mine'); mine.onShow(); assert.equal(mine.data.version, 'v1.2.0');
  for (const [statusCode, message] of [[413,/太长/],[507,/空间已满/]]) {
    handler = o => o.success({statusCode}); p.onSend(); await tick(); assert.match(p.data.shareError,message);
  }
});

test('only the first three reviewed titles are drawn, never later private edits or notes', async () => {
  remote(); await cloud.login(); const p=detail(), drawn=[];
  p.list.items = ['甲','乙','丙','丁'].map(title=>({title,note:'private'}));
  let approve; handler = o => { approve = () => ok(o,{id:'A'.repeat(26)}); };
  wx.createOffscreenCanvas = () => ({getContext:()=>({fillRect(){},strokeRect(){},fillText:t=>drawn.push(t)})});
  wx.canvasToTempFilePath = o => o.success({tempFilePath:'preview.png'});
  p.onSend(); await tick(); assert.deepEqual(drawn,[]);
  p.list.items[0].title='未审核'; p.list.title='未审核'; approve(); await tick();
  assert.deepEqual(drawn,['甲','乙','丙','……']); assert.equal(p.card.imageUrl,'preview.png');
  assert.equal(p.card.title,'搬家，共 4 件');
});

test('changing an option with no projected difference still uses only one review per account', async () => {
  const share = require('../utils/share');
  remote(); await cloud.login(); let posts = 0;
  handler = o => { posts++; ok(o, {id:'C'.repeat(26)}); };
  await Promise.all([share.create(old[1],false), share.create(old[1],true)]);
  assert.equal(posts,1);
});


test('home records only the edited list and emits an explicit tombstone on confirmed delete', async () => {
  remote(); await cloud.login(); phone.phase3_migrated = true;
  const p = page('index'); wx.showToast = () => {}; p.onShow();
  p._togglePin('a'); await cloud.sync();
  assert.deepEqual(calls.at(-1).data.changes.map(c => c.id), ['a']);
  p.onDeleteChecklist({ currentTarget:{dataset:{id:'b'}} }); p.onConfirmDelete(); await cloud.sync();
  assert.deepEqual(calls.at(-1).data.changes.map(c => [c.id,c.data]), [['b',null]]);
});

test('home warns when a whole-list delete journal fails, still commits locally and schedules sync', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  phone.phase3_migrated = true;
  const rows = remote(); await cloud.login();
  const p = page('index'), store = wx.setStorageSync, toasts = [];
  wx.showToast = o => toasts.push(o.title);
  p.onShow(); global.getCurrentPages = () => [p];
  wx.setStorageSync = (k, v) => { if (k === 'cloudDeletes') throw Error('disk full'); store(k, v); };
  p.onDeleteChecklist({ currentTarget: { dataset: { id: 'b' } } });
  p.onConfirmDelete();
  assert(!lists().some(list => list.id === 'b'));
  assert.deepEqual(toasts, ['云端没删掉，清单可能会回来，请再删一次']);
  wx.setStorageSync = store;
  t.mock.timers.tick(500); await tick();
  assert.deepEqual(calls.at(-1).data.changes, []);
  assert(p.data.checklists.some(list => list.id === 'b'));
  p.onDeleteChecklist({ currentTarget: { dataset: { id: 'b' } } });
  p.onConfirmDelete();
  t.mock.timers.tick(500); await tick();
  assert.equal(rows.get('b').data, null);
  assert.equal(toasts.length, 1);
});

test('failed second deletion keeps the first undo, failed undo renews six seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  phone.checklists[0].items.push({ id: 'd', title: '杯子' });
  remote(); await cloud.login();
  const p = detail(), store = wx.setStorageSync, toasts = [];
  wx.showToast = o => toasts.push(o.title);
  const fail = () => { wx.setStorageSync = (k, v) => { if (k === 'checklists') throw Error('disk full'); store(k, v); }; };
  const ids = () => lists()[0].items.map(i => i.id);
  p.onSwipeDelete({ detail: { id: 'c' } });
  fail(); p.onSwipeDelete({ detail: { id: 'd' } });
  assert.deepEqual(ids(), ['d']); assert.match(p.data.undoToast, /书/);
  t.mock.timers.tick(5950); p.onUndoDelete();
  assert.equal(toasts.at(-1), '没撤销成功，再点一次');
  t.mock.timers.tick(55); wx.setStorageSync = store;
  p.onUndoDelete(); assert.deepEqual(ids(), ['c', 'd']); assert(!p.data.undoToast);
  p.onHide();
});

test('undo reads the latest cloud body while an inline draft is pending', async () => {
  phone.checklists[0].items.push({id:'g', title:'组', isGroup:true, children:[]});
  const rows = remote(); await cloud.login(); const p = detail();
  wx.showToast = () => {};
  p.onSwipeDelete({ detail: { id: 'c' } }); await cloud.sync();
  p.onAddUnder({detail:{id:'g'}}); p.onNewItemInput({detail:{value:'草稿'}});
  other(rows, {description:'同步来的说明'}); await cloud.sync();
  p.onUndoDelete(); p.onUndoDelete();
  assert.equal(p.data.newItemTitle, '草稿'); assert.equal(p.data.addUnder.id, 'g');
  assert.equal(p.list.description, '同步来的说明'); assert.equal(p.list.items[0].id, 'c');
  p.onAddItem(); await cloud.sync(); assert.equal(rows.size, 2);
  assert.equal(rows.get('a').data.items[1].children[0].title, '草稿');
  p.onHide();
});

test('undo preserves a nested draft target when another phone collapses its ancestor', async () => {
  phone.checklists[0].items.push({ id: 'p', title: '外组', isGroup: true, children: [
    { id: 'g', title: '目标组', isGroup: true, children: [{ id: 'd', title: '原物品' }] },
  ] });
  const rows = remote(); await cloud.login(); const p = detail();
  wx.showToast = () => {};
  p.onSwipeDelete({ detail: { id: 'c' } }); await cloud.sync();
  p.onAddUnder({ detail: { id: 'g' } });
  assert.equal(p.data.addUnder.inline, true);
  p.onNewItemInput({ detail: { value: '草稿' } });
  const incoming = clone(rows.get('a').data.items);
  incoming[0].collapsed = true;
  other(rows, { items: incoming }); await cloud.sync();
  p.onUndoDelete();
  assert.equal(p.data.newItemTitle, '草稿');
  assert.deepEqual(p.data.addUnder, { id: 'g', title: '目标组', inline: false });
  assert(!p.data.rows.some(row => row.id === 'g'));
  p.onAddItem(); await cloud.sync();
  const roots = rows.get('a').data.items;
  assert.deepEqual(roots.map(item => item.id), ['c', 'p']);
  assert.equal(roots[1].collapsed, true);
  assert.deepEqual(roots[1].children[0].children.map(item => item.title), ['原物品', '草稿']);
  p.onHide();
});

async function deletedGroupConfirmation(t, hasPrevious = true) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = require('../utils/checklists'), previous = store.onWrite;
  store.onWrite = () => cloud.schedule();
  t.after(() => { store.onWrite = previous; });
  phone.checklists[0].items = [{ id: 'g', title: '组', children: phone.checklists[0].items }];
  const rows = remote(); await cloud.login(); const p = detail(), toasts = [];
  const home = { route: 'pages/index/index' };
  const stack = hasPrevious ? [home, p] : [p];
  let finishSwitchTab;
  global.getCurrentPages = () => stack;
  const leave = () => {
    const leaving = stack.pop(); leaving.onHide(); leaving.onUnload();
  };
  wx.showToast = o => toasts.push([o.title, stack.at(-1) === home]);
  wx.navigateBack = (o = {}) => {
    if (stack.length === 1) return o.fail?.();
    leave(); o.success?.();
  };
  wx.switchTab = o => {
    assert.equal(o.url, '/pages/index/index');
    while (stack.length && stack.at(-1) !== home) leave();
    if (!stack.length) stack.push(home);
    finishSwitchTab = o.success;
  };
  p.onSwipeDelete({ detail: { id: 'g' } }); assert.equal(p.data.sheet, 'deleteConfirm');
  other(rows, null); await cloud.sync();
  p.onConfirmDelete(); p.onConfirmDelete();
  assert.equal(p.data.sheet, '');
  return { rows, p, home, stack, toasts, finishSwitchTab };
}

test('remote deletion confirmation never navigates back from the next checklist', async t => {
  const { p, home, stack, toasts } = await deletedGroupConfirmation(t);
  const returnedImmediately = stack.at(-1) === home;
  t.mock.timers.tick(200);
  if (stack.at(-1) === p) p.onBack();
  t.mock.timers.tick(450);
  const next = page('detail');
  stack.push(next); next.onLoad({ id: 'b' }); next.onShow();
  next.onNewItemInput({ detail: { value: '未保存的草稿' } });
  t.mock.timers.tick(850);
  assert.equal(stack.at(-1).listId, 'b');
  assert.equal(next.data.newItemTitle, '未保存的草稿');
  assert(returnedImmediately);
  assert.deepEqual(toasts, [['清单不存在了', true]]);
});

test('remote deletion confirmation leaves no detail available to collapse and upload a fork', async t => {
  const { rows, p, home, stack, toasts } = await deletedGroupConfirmation(t);
  t.mock.timers.tick(200);
  if (stack.at(-1) === p) p.onCollapse({ detail: { id: 'g' } });
  t.mock.timers.tick(500); await tick();
  assert.deepEqual(lists().map(list => list.id), ['b']);
  assert.deepEqual([...rows.keys()], ['a', 'b']);
  assert.equal(rows.get('a').data, null);
  assert.deepEqual(stack, [home]);
  assert.deepEqual(toasts, [['清单不存在了', true]]);
});

test('remote deletion confirmation returns to the home tab without a previous page', async t => {
  const { home, stack, toasts, finishSwitchTab } = await deletedGroupConfirmation(t, false);
  assert.deepEqual(stack, [home]);
  assert.deepEqual(toasts, []);
  finishSwitchTab();
  assert.deepEqual(toasts, [['清单不存在了', true]]);
});

test('undo follows the current checklist id after a sync conflict forks the local deletion', async () => {
  const rows = remote(); await cloud.login(); const p = detail();
  wx.showToast = () => {};
  other(rows, {description:'另一台修改'});
  p.onSwipeDelete({detail:{id:'c'}});
  p.onNewItemInput({detail:{value:'草稿'}}); await cloud.sync();
  const forkId = p.listId;
  assert.notEqual(forkId, 'a'); p.onUndoDelete();
  assert.equal(p.data.newItemTitle, '草稿'); assert.equal(p.list.id, forkId);
  assert.equal(p.list.items[0].id, 'c'); await cloud.sync();
  assert.equal(rows.get('a').data.description, '另一台修改');
  assert.equal(rows.get(forkId).data.items[0].id, 'c'); p.onHide();
});

test('undo stops if the checklist disappears or the moving state changes remotely', async () => {
  phone.checklists[0].move = {tab:'arrive', box:'旧箱', boxes:['旧箱','单独搬']};
  Object.assign(phone.checklists[0].items[0], {moveState:'packed', box:'旧箱'});
  const rows = remote(); await cloud.login(); const p = detail(), toasts = [];
  wx.showToast = o => toasts.push(o.title);
  p.onMove(); p.onEditItem({detail:{id:'c'}}); p.onDeleteItem(); await cloud.sync();
  p.onNewItemInput({detail:{value:'草稿'}});
  other(rows, {move:null}); await cloud.sync();
  assert(!p.data.undoToast); p.onUndoDelete(); assert.equal(lists()[0].items.length, 0);
  p.onNewItemInput({detail:{value:''}}); p.onShow();
  p.onNewItemInput({detail:{value:'新物品'}}); p.onAddItem(); await cloud.sync();
  p.onSwipeDelete({detail:{id:p.list.items[0].id}}); await cloud.sync();
  p.onNewItemInput({detail:{value:'保留的草稿'}});
  other(rows, null); await cloud.sync(); p.onUndoDelete();
  assert.equal(toasts.at(-1), '清单不存在'); assert(!p.data.undoToast);
  assert.equal(p.data.newItemTitle, '保留的草稿'); assert(!lists().find(list=>list.id==='a'));
  p.onHide();
});

test('item deletion skips the unchanged delete journal and schedules upload and undo', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rows = remote(); await cloud.login(); const p = detail(), store = wx.setStorageSync;
  remove('b');
  let journalWrites = 0;
  wx.setStorageSync = (k,v) => { if (k === 'cloudDeletes') { journalWrites++; throw Error('disk full'); } store(k,v); };
  wx.showToast = o => assert.fail(o.title);
  p.onSwipeDelete({detail:{id:'c'}}); assert.equal(journalWrites, 0);
  assert.match(p.data.undoToast, /书/); assert.equal(lists()[0].items.length, 0);
  t.mock.timers.tick(500); await tick(); assert.equal(rows.get('a').data.items.length, 0);
  wx.setStorageSync = store;
  p.onUndoDelete(); t.mock.timers.tick(500); await tick();
  assert.equal(rows.get('a').data.items[0].id, 'c'); p.onHide();
});

test('only the current reviewed name may be shared, including empty input and old servers', async () => {
  remote(); await cloud.login(); const p = detail();
  const event = value => ({detail:{value}});
  const title = () => p.onShareAppMessage({from:'button'}).title;
  const queue = [];
  handler = o => queue.push(o);
  phone.shareSenderName = 'Old'; p.onSend(); await tick();
  ok(queue.shift(), {id:'A'.repeat(26), name:'Old'}); await tick(); assert.match(title(), /^Old /);
  p.onNameInput(event('New')); assert(!p.data.ready); assert(!p.card); assert(!title().includes('Old'));
  p.onNameBlur(event('New')); await tick();
  p.onNameInput(event('')); assert(!p.data.ready);
  ok(queue.shift(), {id:'B'.repeat(26), name:'New'}); await tick(); assert(!p.data.ready);
  p.onNameBlur(event('')); await tick(); assert.equal(queue[0].data.list.name, undefined);
  ok(queue.shift(), {id:'C'.repeat(26)}); await tick(); assert.equal(title(), '搬家，共 1 件');
  p.onNameInput(event('Old')); p.toggleNotes(event(true)); await tick();
  ok(queue.shift(), {id:'D'.repeat(26), name:'Old'}); await tick(); assert.match(title(), /^Old /);
  p.onNameInput(event('New')); p.onNameBlur(event('New')); await tick();
  ok(queue.shift(), {id:'E'.repeat(26)}); await tick(); assert.equal(title(), '搬家，共 1 件');
  p.onCloseSheet();

  // Reopening after a failed local clear must prepare the empty name again.
  phone.shareSenderName = 'Old'; p.onSend(); await tick(); assert.match(title(), /^Old /);
  const store = wx.setStorageSync;
  wx.setStorageSync = (k,v) => { if (k === 'shareSenderName') throw Error('disk full'); store(k,v); };
  p.onClearName(); await tick(); assert.equal(title(), '搬家，共 1 件');
  p.onCloseSheet(); wx.setStorageSync = store; p.onSend(); await tick(); assert.match(title(), /^Old /);
  p.onClearName(); await tick(); assert.equal(phone.shareSenderName, ''); assert.equal(title(), '搬家，共 1 件');
  p.onNameInput(event('blocked')); p.onNameBlur(event('blocked')); await tick();
  queue.shift().success({statusCode:422}); await tick(); assert(!p.data.ready); assert(!p.card);
  p.onClearName(); await tick(); assert(p.data.ready); assert.equal(title(), '搬家，共 1 件');
  p.onCloseSheet();
});

test('nickname SDK detection compares all version parts and supports legacy environments', async () => {
  remote(); await cloud.login(); const p = detail();
  handler = o => ok(o, {id:'A'.repeat(26)});
  for (const [sdk, expected] of [['2.21.1','text'],['2.21.2','nickname'],['3.10.0','nickname']]) {
    wx.getAppBaseInfo = () => ({SDKVersion:sdk}); wx.getDeviceInfo = () => ({platform:'ios'});
    p.onSend(); await tick(); assert.equal(p.data.nameInputType, expected); p.onCloseSheet();
  }
  delete wx.getAppBaseInfo; wx.getSystemInfoSync = () => ({SDKVersion:'2.22.0'});
  p.onSend(); await tick(); assert.equal(p.data.nameInputType, 'nickname'); p.onCloseSheet();
});

test('legacy grapheme fallback keeps regional indicator pairs together', () => {
  const segmenter = Intl.Segmenter;
  try {
    Intl.Segmenter = undefined;
    const {truncate} = require('../utils/share');
    assert.equal(truncate('1234567890🇨🇳ZQ', 12), '1234567890🇨🇳…');
    assert.equal(truncate('🇨🇳🇺🇸ZQ', 3), '🇨🇳🇺🇸…');
  } finally { Intl.Segmenter = segmenter; }
});
