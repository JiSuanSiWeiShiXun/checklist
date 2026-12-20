const store = require('./store');
const { generateUUID } = require('./uuid');

const API = 'http://127.0.0.1:18771/qingdan/api/v1';
const OWNER = 'moving_owner_v1';
const phases = ['sorting', 'packing', 'unpacking', 'done'];
const phaseNames = ['取舍', '打包', '拆箱核对', '已完成'];
const labels = {
  undecided: '待取舍', keep: '带走', sell: '出售', discard: '丢弃', donate: '捐赠', give_away: '送人',
  packed: '已装箱', skipped: '随身带', ok: '完好', damaged: '损坏', missing: '丢失', found_later: '已找回',
};

function request(token, path, body, key) {
  const header = { Authorization: 'Bearer ' + token };
  if (key) header['Idempotency-Key'] = key;
  return new Promise((resolve, reject) => wx.request({
    url: API + path, method: body ? 'POST' : 'GET', data: body, header, timeout: 10000,
    success({ statusCode, data }) {
      if (statusCode === 200) return resolve(data);
      const error = new Error(statusCode === 401 ? '令牌已失效，请重新连接' : '同步失败，操作仍在本机');
      error.status = statusCode;
      reject(error);
    },
    fail: () => reject(new Error('暂时离线，操作保存在本机')),
  }));
}

// A single durable value contains the last server state, its cursor and the
// ordered outbox. Never persist a projected toggle independently of its op.
function load(owner) {
  return store.get('moving_v1:' + owner) || { scenes: {}, boxes: {}, entries: {}, queue: [], cursor: '0' };
}
function save(owner, state) {
  store.set('moving_v1:' + owner, state);
}
function pick(row, keys) {
  const out = {};
  keys.split(' ').forEach(k => { out[k] = row[k]; });
  return out;
}
function apply(state, entity, row) {
  const id = row.id;
  if (entity === 'scenes' && row.type === 'move') {
    if (row.deleted_at) delete state.scenes[id];
    else state.scenes[id] = pick(row, 'id title phase version archived planned_date');
  } else if (entity === 'boxes' && state.scenes[row.scene_id]) {
    if (row.deleted_at) delete state.boxes[id];
    else state.boxes[id] = pick(row, 'id scene_id code label target_room');
  } else if (entity === 'scene_items' && state.scenes[row.scene_id]) {
    if (row.deleted_at) delete state.entries[id];
    else {
      const entry = pick(row, 'id scene_id title quantity version decision disposed_at pack_status box_id unpack_status');
      entry.fragile = !!(row.snapshot && row.snapshot.fragile);
      entry.valuable = !!(row.snapshot && row.snapshot.valuable);
      state.entries[id] = entry;
    }
  }
}
function project(state) {
  // load() returns a fresh value; never write this derived copy back.
  state.queue.forEach(op => {
    if (op.to_phase) {
      const scene = state.scenes[op.scene];
      if (scene) scene.phase = op.to_phase;
    } else {
      const row = state.entries[op.id];
      if (!row) return;
      const patch = op.patch;
      if (patch.decision && patch.decision !== row.decision) row.disposed_at = null;
      if (patch.disposed !== undefined) row.disposed_at = patch.disposed ? op.updated_at : null;
      if (patch.pack_status) {
        row.box_id = null;
        row.box = patch.box || '';
      }
      Object.assign(row, patch);
    }
  });
  return state;
}
function group(state, id) {
  const scene = state.scenes[id];
  if (!scene) return null;
  const phase = scene.phase;
  const groups = new Map();
  let total = 0, completed = 0;
  Object.values(state.entries).forEach(row => {
    if (row.scene_id !== id) return;
    if (phase === 'packing' && row.decision !== 'keep') return;
    if (phase === 'unpacking' && row.pack_status !== 'packed') return;
    let status = row.decision;
    let code = '';
    if (phase !== 'sorting' && row.decision === 'keep') {
      status = phase !== 'packing' && row.pack_status === 'packed' ? row.unpack_status : row.pack_status;
      code = row.box || (state.boxes[row.box_id] || {}).code || '';
    }
    const title = phase === 'sorting' ? '待搬物品' : code || (row.pack_status === 'skipped' ? '随身带' : phase === 'done' ? '其他' : '未分箱');
    const key = code ? 'box:' + code : title;
    if (!groups.has(key)) groups.set(key, { key, code, title, rows: [], pending: 0 });
    const section = groups.get(key);
    const pending = status === 'pending' || status === 'undecided';
    total++;
    if (pending) section.pending++;
    else completed++;
    const label = labels[status] || (phase === 'packing' ? '待打包' : '待核对');
    section.rows.push({ ...row, label: label + (row.disposed_at ? ' · 已处理' : ''), pending,
      warning: status === 'damaged' || status === 'missing' });
  });
  const list = Array.from(groups.values()).sort((a, b) => a.code.localeCompare(b.code));
  return { ...scene, phaseName: phaseNames[phases.indexOf(phase)], total, completed, groups: list };
}

function createMoving(send = request) {
  let owner = store.get(OWNER) || '';
  let token = '';
  let running = null;
  let session = 0;

  function snapshot(id) {
    const state = project(load(owner));
    const scenes = Object.values(state.scenes).filter(s => !s.archived);
    const selected = scenes.find(s => s.id === id) || scenes[0];
    const scene = selected ? group(state, selected.id) : null;
    return { owner, connected: !!token, scenes, scene, queued: state.queue.length,
      migrated: !!state.migrated, conflict: !!state.conflict, blocked: !!state.blocked };
  }
  async function connect(value) {
    if (running) throw new Error('请等待同步完成');
    const pat = value.trim();
    if (!pat) throw new Error('请输入个人令牌');
    const attempt = ++session;
    const user = await send(pat, '/me');
    if (attempt !== session) throw new Error('已取消连接');
    if (!user.sub || typeof user.sub !== 'string') throw new Error('无法确认账号');
    store.set(OWNER, user.sub);
    owner = user.sub;
    token = pat;
  }
  function disconnect() {
    session++;
    store.remove(OWNER);
    owner = '';
    token = '';
  }
  function enqueue(updates) {
    if (!owner) throw new Error('请先连接账号');
    const state = load(owner);
    if (state.blocked) throw new Error('请先处理暂停的队列');
    updates.forEach(({ id, patch }) => {
      const row = state.entries[id];
      if (!row) throw new Error('物品已变更，请刷新');
      state.queue.push({ entity: 'scene_items', id, patch, base_version: row.version,
        updated_at: new Date().toISOString(), client_op_id: generateUUID() });
    });
    save(owner, state);
  }
  function advance(id, expectedPhase) {
    const { scene } = snapshot(id);
    if (scene && expectedPhase !== scene.phase) throw new Error('阶段已变化，请重新确认');
    if (!scene || scene.id !== id || scene.completed < scene.total || scene.phase === 'done') {
      throw new Error('请先完成本阶段核对');
    }
    const state = load(owner);
    if (state.blocked) throw new Error('请先处理暂停的队列');
    state.queue.push({ scene: id, to_phase: phases[phases.indexOf(scene.phase) + 1], client_op_id: generateUUID() });
    save(owner, state);
  }
  async function flush(account, pat) {
    // Acknowledge only the exact head we sent. Read again after every await:
    // the user may have checked more items while the request was in flight.
    while (token === pat && owner === account) {
      const cache = load(account);
      if (cache.blocked) return;
      const head = cache.queue[0];
      if (head) {
        let result;
        try {
          result = head.to_phase
            ? await send(pat, '/scenes/' + head.scene + '/advance', { to_phase: head.to_phase }, head.client_op_id)
            : await send(pat, '/sync/push', { operations: [head] });
        } catch (err) {
          if ([400, 404, 409].includes(err.status)) {
            const state = load(account);
            state.blocked = true;
            save(account, state);
          }
          throw err;
        }
        const state = load(account);
        if (!state.queue.length || state.queue[0].client_op_id !== head.client_op_id) return;
        state.queue.shift();
        state.blocked = false;
        if (head.to_phase) apply(state, 'scenes', result.scene);
        else {
          const ack = result.results[0];
          if (ack.client_op_id !== head.client_op_id) throw new Error('同步响应不匹配');
          if (ack.conflicts.length) state.conflict = true;
          apply(state, 'scene_items', ack.row);
          // Later edits to the same item were made on top of this one.
          const next = state.queue.find(op => op.id === head.id);
          if (next) next.base_version = ack.row.version;
          if (!ack.conflicts.length && ack.row.box_id && head.patch.box && !state.boxes[ack.row.box_id]) {
            state.boxes[ack.row.box_id] = { id: ack.row.box_id, code: head.patch.box, scene_id: ack.row.scene_id };
          }
        }
        save(account, state);
        continue;
      }
      // A page may contain an older version than a push just acknowledged.
      // Publish only a complete pull; preserve edits queued during the pull.
      let page;
      do {
        page = await send(pat, '/sync/changes?limit=100&since=' + encodeURIComponent(cache.cursor));
        if (owner !== account || token !== pat) return;
        page.changes.forEach(change => apply(cache, change.entity, change.row));
        cache.cursor = page.cursor;
      } while (page.has_more);
      const state = load(account);
      const { scenes, boxes, entries, cursor } = cache;
      save(account, { ...state, scenes, boxes, entries, cursor });
      if (!state.queue.length) break;
    }
  }
  function sync() {
    if (running) return running;
    if (!token) return Promise.resolve();
    running = flush(owner, token).catch(err => {
      if (err.status === 401) token = '';
      throw err;
    }).finally(() => { running = null; });
    return running;
  }
  function resetBlocked() {
    if (running || !token) throw new Error('请连接后再试');
    const state = load(owner);
    if (state.blocked) {
      // Only explicitly confirmed by the user. Later operations may depend
      // on the failed phase transition, so do not silently rebase them.
      state.queue = [];
      state.blocked = false;
    }
    state.conflict = false;
    save(owner, state);
  }
  async function migrate() {
    if (!token) throw new Error('请先连接账号');
    const account = owner;
    const backup = store.backupLegacy();
    // Server deduplicates by content, including retries from another device.
    const result = await send(token, '/import/local', backup);
    const state = load(account);
    state.migrated = true;
    save(account, state);
    return result.scenes.length;
  }
  return { connect, disconnect, snapshot, enqueue, advance, sync, migrate, resetBlocked };
}

module.exports = { createMoving, phases, phaseNames, labels };
