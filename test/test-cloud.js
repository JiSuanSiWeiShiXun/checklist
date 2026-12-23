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
