const assert = require('node:assert/strict');
const test = require('node:test');
const { createMoving } = require('../utils/moving');
let home;
global.Page = page => { home = page; };
global.getApp = () => ({ globalData: {} });
require('../pages/index/index');
function setup(data) {
  global.wx = {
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
