const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../utils/hubu');
const cloud = require('../utils/cloud');
const { writeChecklists } = require('../utils/checklists');
const clone = structuredClone;
const old = [{id:'a', title:'搬家', items:[{id:'c',title:'书',checked:true,note:'自用'}]}, {id:'b', title:'旧空单'}];
let phone, calls, handler, logins;
global.getCurrentPages = () => [];
test.beforeEach(() => {
  phone = {checklists:clone(old)};
  calls = []; logins = 0;
  global.wx = {
    getStorageSync: k => clone(phone[k]), setStorageSync: (k,v) => { phone[k] = clone(v); },
    getStorageInfoSync: () => ({keys:Object.keys(phone)}),removeStorageSync:k=>{delete phone[k]},
    getSystemInfoSync: () => ({platform:'ios',system:'iOS 17.2',version:'8.0.56'}),
    getLaunchOptionsSync: () => ({scene:1001,query:{channel:'invite_number',openid:'not-public'}}),
    getAccountInfoSync: () => ({miniProgram:{version:'1.2.0'}}),
    login: o => o.success({code:'once'+(++logins)}),
    request: o => { calls.push(clone({data:o.data,url:o.url,header:o.header})); handler(o); },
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
function remote(){
  const records=new Map();
  handler=o=>{
    if(exchange(o))return token(o);
    if(o.method==='DELETE'){records.clear();return ok(o,{})}
    for(const r of o.data.changes)records.set(r.id,clone(r));
    ok(o,{epoch:'first',records:clone([...records.values()])});
  };
  return records;
}
test('upgrade preserves every old list until confirmed; offline edit survives lost response and is retried once online',async()=>{
  const rows=remote(), online=handler;
  handler=o=>exchange(o)?token(o):o.fail({});
  await cloud.login();assert.deepEqual(phone.checklists,old);assert.equal(rows.size,0);
  const op=phone.cloudPending[0].version;
  handler=online;await cloud.sync();assert.equal(rows.get('a').version,op);assert.equal(rows.size,2);
  phone.checklists[0].title='本机改动';
  handler=o=>o.fail({});await cloud.sync();
  assert.equal(rows.get('a').data.title,'搬家');handler=online;await cloud.sync();
  assert.deepEqual([...rows.values()].map(r=>r.data),phone.checklists);
  phone.checklists.pop();await cloud.sync();assert.equal(rows.get('b').data,null);
  cloud.logout();const saved=clone(phone.checklists);await cloud.login();await cloud.erase();
  assert.deepEqual(phone.checklists,saved);assert.equal(rows.size,0);assert.equal(cloud.enabled(),false);
});
test('in-flight edit is not overwritten, missing or corrupt server rows cannot erase local data',async()=>{
  const rows=remote();await cloud.login();const online=handler;
  handler=o=>{phone.checklists[0].title='改了';online(o)};
  await cloud.sync();assert.equal(phone.checklists[0].title,'改了');handler=online;await cloud.sync();
  assert.equal(rows.get('a').data.title,'改了'); const saved=clone(phone.checklists);
  rows.delete('b');await cloud.sync();assert.deepEqual(phone.checklists,saved);
  rows.set('b',{id:'b',version:'v',data:{id:'b',items:[null]}});await cloud.sync();assert.deepEqual(phone.checklists,saved);
});
test('simulated WeChat user-scoped storage: switching accounts isolates phones; same account restores on new phone',async()=>{
  const rows=remote();await cloud.login();const first=phone;auth.forget();
  phone={};assert.equal(cloud.enabled(),false);writeChecklists([{id:'different',title:'小号'}]);
  assert.deepEqual(first.checklists,old);assert.equal(rows.size,2);
  phone={};await cloud.login();assert.deepEqual(phone.checklists,old);assert.equal(rows.size,2);
});
test('explicit deletion wins over unchanged data; signout invalidates late replies',async()=>{
  const rows=remote();await cloud.login();rows.get('a').data=null;await cloud.sync();assert.equal(phone.checklists.length,1);
  handler=o=>{cloud.logout();ok(o,{epoch:'first',records:[{id:'a',version:'v',data:null},{id:'b',version:'v',data:null}]})};
  await cloud.sync();assert.deepEqual(phone.checklists,old.slice(1));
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
test('sender must opt in; a late note-inclusive response cannot override the current card or menu',async()=>{
  const p=page('detail');p.list=old[0];p.onSend();assert.equal(p.data.account,'login');assert.equal(logins,0);
  remote();await cloud.login();const queue=[];handler=o=>queue.push(o);
  p.onSend();await new Promise(setImmediate);
  p.toggleNotes({detail:{value:true}});await new Promise(setImmediate);
  p.toggleNotes({detail:{value:false}});await new Promise(setImmediate);
  assert.equal(queue.length,3);assert.deepEqual(queue.map(o=>o.data.notes),[false,true,false]);
  assert.equal(queue[0].data.list.items[0].note,undefined);assert.equal(queue[1].data.list.items[0].note,'自用');
  ok(queue[2],{id:'A'.repeat(26)});ok(queue[1],{id:'B'.repeat(26)});await new Promise(setImmediate);
  assert.equal(p.onShareAppMessage({from:'button'}).path,'/pages/friend/friend?share='+'A'.repeat(26));
  assert.equal(p.onShareAppMessage({from:'menu'}).path,'/pages/index/index');
});
test('guest can read and save once before login, with no prior account or bearer header',async()=>{
  const p=page('friend');handler=o=>ok(o,old[0]);await p.onLoad({share:'A'.repeat(26)});
  assert.equal(logins,0);assert.deepEqual(calls[0].header,{});assert.equal(p.data.account,undefined);
  p.save();p.save();assert.equal(phone.checklists.length,3);assert.equal(p.data.account,'saved');assert.equal(logins,0);
  assert.equal(phone.checklists[2].items[0].checked,false);assert.notEqual(phone.checklists[2].id,'a');
});
test('a missing cache is never mistaken for a user deleting every list',async()=>{
  const rows=remote();await cloud.login();delete phone.checklists;await cloud.sync();
  assert.equal(rows.size,2);assert.deepEqual(phone.checklists,old);
  phone.checklists=[];await cloud.sync();assert.equal(rows.get('a').data,null);assert.equal(rows.get('b').data,null);
});
test('a 200 response without acknowledgment cannot delete an upload; erase ignores a late pull',async()=>{
  handler=o=>exchange(o)?token(o):ok(o,{epoch:'first',records:o.data.changes.map(r=>({...r,data:null}))});
  await cloud.login();assert.deepEqual(phone.checklists,old);assert(phone.cloudPending);
  remote();await cloud.sync();let answer;
  handler=o=>o.method==='DELETE'?ok(o,{}):answer=()=>ok(o,{epoch:'first',records:phone.cloudBase.records.map(r=>({...r,data:null}))});
  cloud.sync();await new Promise(setImmediate);const erased=cloud.erase();answer();await erased;
  assert.deepEqual(phone.checklists,old);assert(!cloud.enabled());
});
test('network recovery replays the durable operation after the server committed but the response was lost', async () => {
  let app, network;
  global.App = value => { app = value; };
  wx.onNetworkStatusChange = fn => { network = fn; };
  require('../app');
  app.onLaunch({ scene: 1001 });
  const rows = remote(), online = handler;
  await cloud.login();
  const edited = clone(old);
  edited[0].title = '离线改名';
  writeChecklists(edited);
  handler = o => {
    online({ ...o, success: () => o.fail({}) });
  };
  await cloud.sync();
  assert.equal(rows.get('a').version, phone.cloudPending[0].version);
  assert.deepEqual(phone.checklists, edited);
  handler = online;
  network({ isConnected: true });
  await new Promise(setImmediate);
  assert.deepEqual(calls.at(-1).data, calls.at(-2).data);
  assert.equal(phone.cloudPending, undefined);
  assert.equal(rows.size, 2);
});

test('a fork acknowledges both copies and neither is submitted again', async () => {
  remote();
  await cloud.login();
  phone.checklists[0].title = '第二台';
  handler = o => {
    const [sent] = o.data.changes;
    const [first, other] = phone.cloudBase.records;
    const fork = { id: sent.version, version: sent.version,
      data: { ...sent.data, id: sent.version, title: '第二台（另一台手机改的）' } };
    ok(o, { epoch: 'first', records: [
      { ...first, version: 'new', data: { ...first.data, title: '第一台' } }, other, fork,
    ] });
  };
  await cloud.sync();
  assert.deepEqual(phone.checklists.map(r => r.title), ['第一台', '旧空单', '第二台（另一台手机改的）']);
  handler = o => ok(o, phone.cloudBase);
  await cloud.sync();
  assert.deepEqual(calls.at(-1).data.changes, []);
});
