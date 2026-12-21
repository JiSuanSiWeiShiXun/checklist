const assert = require('node:assert/strict');
const test = require('node:test');
const { createMoving } = require('../utils/moving');
let home;
global.Page = page => { home = page; };
global.getApp = () => ({ globalData: {} });
require('../pages/index/index');
function setup(data) {
  global.wx = {
    getStorageInfoSync: () => ({keys:Object.keys(data)}),
    getStorageSync: k => structuredClone(data[k]),
    setStorageSync: (k,v) => { data[k] = structuredClone(v); },
    removeStorageSync: k => { delete data[k]; }, showToast() {},
  };
  return { ...home, data: structuredClone(home.data), setData(fields) { Object.assign(this.data, fields); } };
}
for (const failure of ['read', 'quota', 'concurrent']) test('home preserves saved trees: ' + failure, () => {
  const original = [{ id: 'old', title: 'old', items: [{ id: 'child', title: 'child' }] }];
  const data = { checklists: structuredClone(original), categories: [{ id: 'default' }] };
  const page = setup(data);
  const read = wx.getStorageSync, write = wx.setStorageSync;
  if (failure === 'read') wx.getStorageSync = k => { if (k === 'checklists') throw Error('read'); return read(k); };
  if (failure === 'quota') wx.setStorageSync = (k,v) => { if (k === 'checklists' && JSON.stringify(v).length > JSON.stringify(original).length) throw Error('quota'); write(k,v); };
  try { page.onShow(); } catch (e) { assert.equal(e.message, failure); }
  wx.getStorageSync = read; wx.setStorageSync = write;
  if (failure === 'concurrent') {
    data.checklists[0].items[0].title = 'latest';
    data.checklists.push({ id: 'another', title: 'another' });
  }
  const create = () => { page.onCreateChecklist(); page.onNewTitleInput({ detail: {value:'new'} }); page.onConfirmCreate(); };
  create();
  if (failure !== 'concurrent') {
    assert.deepEqual(data.checklists, original);
    page.onShow(); create();
  } else {
    assert(data.checklists.some(c => c.id === 'another'));
    assert.equal(data.checklists.find(c => c.id === 'old').items[0].title,'latest');
  }
  assert(data.checklists.some(c => c.id === 'old'));
  assert(data.checklists.some(c => c.title === 'new'));
});
test('migration copies the approved batch to its account', async () => {
  const data = { checklists: [{ id:'a', title:'one' }] }; setup(data);
  const sent = [];
  const c = createMoving(async (pat,path,m) => {
    if (path === '/me') return { sub:pat };
    sent.push([pat, m.checklists[0].title]); return { scenes:[{}] };
  });
  await c.connect('A');
  const first = c.previewMigration();
  await c.migrate(first); c.disconnect();
  data.checklists = [{ id:'b', title:'two' }];
  await c.connect('B'); await c.migrate(c.previewMigration());
  assert.deepEqual(sent,[['A','one'],['B','two']]);
  await assert.rejects(c.migrate(first));
});
test('conflict retains both choices and dependent actions', async () => {
  const data = {}; setup(data);
  const scene = {id:'s',type:'move',phase:'sorting'};
  const row = {id:'r',scene_id:'s',version:1,decision:'undecided'};
  let calls=0;
  const c=createMoving(async (_,path,body) => {
    if(path === '/me') return {sub:'alice'};
    if(path.startsWith('/sync/changes')) return {changes:[{entity:'scenes',row:scene},{entity:'scene_items',row}],cursor:'1'};
    calls++;
    if (path.endsWith('/advance')) return {scene:{...scene,phase:body.to_phase}};
    return { results:[{client_op_id:body.operations[0].client_op_id,conflicts:['decision'],row:{...row,version:2,decision:'discard'}}] };
  });
  await c.connect('A'); await c.sync();
  c.enqueue([{id:'r',patch:{decision:'sell'}},{id:'r',patch:{disposed:true}}]);
  c.advance('s','sorting'); await c.sync(); await c.sync();
  assert.equal(calls,1); assert.equal(c.snapshot().queued,3);
  assert.equal(c.snapshot().conflict.current.decision,'discard');
  assert.equal(c.snapshot().conflict.local.decision,'sell');
});

for (const failure of ['response', 'marker']) test('resume same snapshot after ' + failure, async () => {
  const data = { checklists:[{id:'old', title:'one'}] }; setup(data);
  const write = wx.setStorageSync;
  let fail = true;
  const backups = () => Object.keys(data).filter(k => k.startsWith('legacy_backup_v2:'));
  wx.setStorageSync = (k,v) => {
    if (k.startsWith('legacy_backup_v2:') && backups().length) throw Error('quota');
    if (k.startsWith('moving_v1:') && failure === 'marker' && fail) throw Error('marker');
    write(k,v);
  };
  const send = async (_,path) => {
    if (path === '/me') return {sub:'A'};
    if (fail && failure === 'response') throw Error('response');
    return { scenes:[{}] };
  };
  let c = createMoving(send); await c.connect('A');
  const first = c.previewMigration();
  await assert.rejects(c.migrate(first), new RegExp(failure));
  fail = false;
  for (let i=0; i<2; i++) {
    c = createMoving(send); await c.connect('A');
    const view = c.previewMigration();
    await c.migrate(view);
    assert.equal(view.batch,first.batch);
    assert.equal(backups().length,1);
  }
  data.checklists[0].title = 'different';
  await assert.rejects(c.migrate(c.previewMigration()), /quota/);
  assert.equal(data[backups()[0]].checklists[0].title,'one');
});

test('old trial queue requires explicit account reset', async () => {
  const data = { checklists:[{id:'old'}], categories:[{id:'default'}], moving_owner_v1:'A',
    'legacy_backup_v2:A:pending':{checklists:[{id:'pending'}]},
    'moving_v1:A':{scenes:{},entries:{},boxes:{},cursor:'0',conflict:true,queue:[{scene:'s',to_phase:'packing',client_op_id:'old'}]} };
  setup(data);
  const expected = structuredClone(data); delete expected['moving_v1:A'];
  let sent=0;
  const c = createMoving(async (_,path)=>{if(path==='/me')return {sub:'A'}; sent++; throw Error('unexpected');});
  await c.connect('A'); await assert.rejects(c.sync(),/旧版/);
  assert(c.snapshot().obsolete); assert.equal(sent,0);
  assert.throws(()=>c.resetTrial('B')); assert(data['moving_v1:A']);
  c.resetTrial('A'); assert.deepEqual(data,expected);
});

test('reconcile only dependent operations after restart', async () => {
  const data = {}; setup(data);
  const scene = {id:'s',title:'home',type:'move',phase:'sorting'};
  const row = {id:'r',title:'book',scene_id:'s',version:1,decision:'sell'};
  const current = {...row,version:2,decision:'discard',disposed_at:null};
  const initial = [{entity:'scenes',row:scene},{entity:'scenes',row:{...scene,id:'other'}},
    ...[row,{...row,id:'b',decision:'undecided'},{...row,id:'c',scene_id:'other',decision:'undecided'}].map(row=>({entity:'scene_items',row}))];
  const sent=[];
  let offline=false;
  const send = async (_,path,m)=>{
    if(path==='/me') return {sub:'A'};
    if(offline) throw Error('offline');
    if(path.startsWith('/sync/changes')) return {changes:path.endsWith('=0')?initial:[{entity:'scene_items',row:current}],cursor:'1'};
    const op=m.operations[0];
    if(op.id==='r')throw Object.assign(Error('conflict'),{status:409,details:{code:'sync_conflict',current,client_op_id:op.client_op_id}});
    sent.push(op.id);
    return {results:[{client_op_id:op.client_op_id,conflicts:[],row:{...initial.find(e=>e.row.id===op.id).row,...op.patch,version:2}}]};
  };
  let c=createMoving(send); await c.connect('A'); await c.sync();
  c.enqueue([{id:'r',patch:{disposed:true}},{id:'b',patch:{decision:'keep'}}]);
  c.advance('s','sorting'); c.enqueue([{id:'b',patch:{pack_status:'packed',box:'A01'}},{id:'c',patch:{decision:'keep'}}]);
  await assert.rejects(c.sync(),/conflict/);
  c=createMoving(send); await c.connect('A'); await c.sync();
  const view=c.snapshot(); assert.equal(view.queued,5);
  assert.equal(view.conflict.local.decision,'sell'); assert(view.conflict.local.disposed_at);
  assert.match(view.discardList.join(' '), /出售.*已处理.*打包.*A01/);
  await assert.rejects(c.resetBlocked('local',view.blockedID));
  offline=true; await assert.rejects(c.resetBlocked('server',view.blockedID),/offline/);
  assert.equal(c.snapshot().queued,5);
  offline=false; await c.resetBlocked('server',view.blockedID);
  assert.equal(c.snapshot().queued,2); await c.sync(); assert.deepEqual(sent,['b','c']);
  assert.equal(c.snapshot('s').scene.phase,'sorting'); assert.equal(c.snapshot('s').scene.groups[0].rows[0].decision,'discard');
});

test('moving page asks before saving a deleted copy', async () => {
  const data = {checklists:[{id:'old',title:'groceries'}]}; setup(data);
  let copied=false, page, modal;
  const moving=createMoving(async (_,path,m)=>{
    if(path==='/me') return {sub:'A'};
    if(m.dry_run) return {changed:[],deleted:['groceries'],preview_token:'test'};
    if(m.confirm && m.preview_token==='test') {copied=true; return {scenes:[{}]};}
    throw Object.assign(Error('missing'),{details:{code:'migration_deleted'}});
  });
  await moving.connect('A');
  global.getApp=()=>({moving}); global.Page=p=>{page=p;};
  require('../pages/moving/moving');
  page.setData=fields=>Object.assign(page.data,fields); page.visible=true; page.render();
  wx.showModal=opts=>{modal=opts;};
  page.migrate(); modal.success({confirm:true}); await new Promise(setImmediate);
  assert.match(modal.content,/已删除.*groceries/); assert(!copied); assert(!moving.snapshot().migrated);
  modal.success({confirm:true}); await new Promise(setImmediate);
  assert(copied); assert(moving.snapshot().migrated);
});

test('tree checkbox and label bubble once; disclosure stops before the row', () => {
  const markup = require('node:fs').readFileSync(require.resolve('../components/tree-item/tree-item.wxml'), 'utf8');
  let methods;
  global.Component = definition => { methods = definition.methods; };
  require('../components/tree-item/tree-item');
  const emitted = [];
  const context = { data: { node: { id: 'leaf' } }, triggerEvent: name => emitted.push(name) };
  function tap(classes) {
    for (const name of classes) {
      const tag = markup.match(new RegExp('<[^>]+class="' + name + '(?: |\")[^>]*>'))[0];
      const handlers = [...tag.matchAll(/(bind|catch):?tap="(\w+)"/g)];
      assert(handlers.length <= 1);
      for (const [, type, fn] of handlers) {
        methods[fn].call(context);
        if (type === 'catch') return;
      }
    }
  }
  tap(['checkbox-box', 'checkbox-wrapper', 'tree-row']);
  assert.deepEqual(emitted, ['toggle']);
  tap(['tree-label', 'checkbox-wrapper', 'tree-row']);
  assert.deepEqual(emitted, ['toggle', 'toggle']);
  context.data.node.children = [{ id: 'child' }];
  tap(['tree-icon', 'tree-row']);
  assert.deepEqual(emitted, ['toggle', 'toggle', 'collapse']);
});
