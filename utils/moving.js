const store = require('./store');
const { generateUUID } = require('./uuid');

const { apiRoot } = require('./api-config');
const OWNER = 'moving_owner_v1';
const { LOCAL_OWNER, validateRestoreBackup, localSummary } = require('./local-backup');
const undoKey = slot => 'moving_v1:' + LOCAL_OWNER + ':restore_backup:' + slot;
const phases = ['sorting', 'packing', 'unpacking', 'done'];
const phaseNames = ['取舍', '打包', '拆箱核对', '核对结果'];
const damageOptions = { repair: '已搬到新家，待维修', stay: '留在原处', later: '稍后决定' };
const labels = {
  undecided: '待取舍', keep: '带走', sell: '出售', discard: '丢弃', donate: '捐赠', give_away: '送人',
  packed: '已装箱', skipped: '随身带', ok: '完好', damaged: '损坏', missing: '丢失', found_later: '已找回',
};

function boxMessage(details) {
  return details && ['box_unavailable', 'box_code_reserved'].includes(details.code) ? details.message : '';
}

function request(token, path, body, key) {
  const header = { Authorization: 'Bearer ' + token };
  if (key) header['Idempotency-Key'] = key;
  return new Promise((resolve, reject) => wx.request({
    url: apiRoot() + path, method: body ? 'POST' : 'GET', data: body, header, timeout: 10000,
    success({ statusCode, data }) {
      if (statusCode === 200) return resolve(data);
      const message = { 401: '令牌已失效，请重新连接', 403: '请确认令牌的通道和权限', 429: '请求过快，请稍后再同步' };
      const error = new Error(message[statusCode] || '同步失败，操作仍在本机');
      error.message = boxMessage(data) || error.message;
      error.status = statusCode;
      error.details = data;
      reject(error);
    },
    fail: () => reject(Object.assign(new Error('暂时离线，操作保存在本机'), { offline: true })),
  }));
}

// A single durable value contains the last server state, its cursor and the
// ordered outbox. Never persist a projected toggle independently of its op.
function cacheFor(owner) {
  const state = store.get('moving_v1:' + owner);
  if (state === undefined || state === '' || state === null) {
    return emptyState();
  }
  if (state.format !== 2 || !Array.isArray(state.queue) ||
      state.queue.some(op => !op || !op.context || !op.context.scene || !op.client_op_id)) return null;
  return state;
}
function load(owner) {
  const state = cacheFor(owner);
  if (!state) throw new Error('旧版搬家缓存无法同步，请先核对并重置');
  return state;
}
function save(owner, state) {
  store.set('moving_v1:' + owner, state);
}
function emptyState() {
  return { format: 2, scenes: {}, boxes: {}, entries: {}, queue: [], cursor: '0' };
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
    else state.scenes[id] = pick(row, 'id title phase version archived planned_date finalized_at to_location_id');
  } else if (entity === 'boxes' && state.scenes[row.scene_id]) {
    if (row.deleted_at) delete state.boxes[id];
    else state.boxes[id] = pick(row, 'id scene_id code label target_room');
  } else if (entity === 'scene_items' && state.scenes[row.scene_id]) {
    if (row.deleted_at) delete state.entries[id];
    else {
      const entry = pick(row, 'id scene_id title quantity version decision disposed_at pack_status box_id unpack_status');
      const snap = row.snapshot || {};
      entry.room = snap.location || '';
      entry.originalName = snap.name || '';
      const fields = [snap.name !== row.title && snap.name, snap.brand, snap.model, ...(snap.tags || []), snap.size_hint && snap.size_hint.toUpperCase()];
      entry.spec = Array.from(new Set(fields.filter(Boolean))).join(' ');
      entry.distinction = snap.distinction || '';
      entry.damage_choice = snap.damage_choice || '';
      entry.writeback = snap.writeback && { written: snap.writeback.written === true, reason: snap.writeback.reason || '' };
      // Null is a known empty field. Missing keys in historical snapshots
      // cannot be inferred from today's inventory or from display text.
      const identity = ['brand', 'model', 'size_hint', 'tags', 'unit', 'fragile', 'valuable'];
      if (identity.every(k => snap[k] !== undefined) && Array.isArray(snap.tags)) {
        entry.identity = identity.map(k => snap[k]);
      }
      entry.unit = snap.unit || '';
      entry.fragile = !!(row.snapshot && row.snapshot.fragile);
      entry.valuable = !!(row.snapshot && row.snapshot.valuable);
      state.entries[id] = entry;
    }
  }
}
function applyPatch(row, op) {
  const patch = op.patch;
  if (patch.decision && patch.decision !== row.decision) row.disposed_at = null;
  if (patch.disposed !== undefined) row.disposed_at = patch.disposed ? op.updated_at : null;
  if (patch.pack_status) {
    row.box_id = null;
    row.box = patch.existing_box || patch.box || '';
  }
  Object.assign(row, patch);
  return row;
}
function pendingRows(op) {
  return op.guard.rows.filter(row => row.status === 'pending');
}
function project(state, skipScene) {
  // load() returns a fresh value; never write this derived copy back.
  state.queue.forEach(op => {
    if (skipScene && op.context && op.context.scene === skipScene) return;
    if (op.to_phase) {
      const scene = state.scenes[op.scene];
      if (scene) scene.phase = op.to_phase;
    } else if (op.entity === 'check_box') {
      for (const row of pendingRows(op)) {
        if (state.entries[row.id]) state.entries[row.id].unpack_status = 'ok';
      }
    } else if (state.entries[op.id]) {
      const row = applyPatch(state.entries[op.id], op);
      // Stable across acknowledgements of our own edits, never sent as a guard.
      row.projectedVersion = (row.projectedVersion || row.version) + 1;
    }
  });
  return state;
}

// A box confirmation depends on every member and commits as a unit.
// Before a phase boundary, unrelated single-entry edits remain independent.
// Crossing that boundary makes every later edit in that scene dependent.
function dependents(queue) {
  const head = queue[0];
  const entries = new Set([head.id]);
  // If a later atomic batch depends on this entry, retain/drop the whole
  // batch even when the affected member isn't first in its request.
  const members = new Map();
  for (const op of queue) {
    if (!op.context.batch) continue;
    if (!members.has(op.context.batch)) members.set(op.context.batch, []);
    members.get(op.context.batch).push(op.id);
  }
  let crossed = false;
  return queue.filter(op => {
    if (op.context.scene !== head.context.scene) return false;
    if (op.to_phase) crossed = true;
    if (op.entity === 'check_box' && op.guard.rows.some(r => entries.has(r.id))) {
      for (const row of pendingRows(op)) entries.add(row.id);
      return true;
    }
    const batch = members.get(op.context.batch);
    if (batch && (batch.some(id => entries.has(id)) || (op.guard && op.guard.rows.some(r => entries.has(r.id))))) {
      for (const id of batch) entries.add(id);
      members.delete(op.context.batch);
    }
    return crossed || entries.has(op.id);
  });
}

function boxAvailable(state, scene, code) {
  if (!code) return true;
  return Object.values(state.boxes || {}).some(box => box && box.code === code &&
    (!scene || !box.scene_id || box.scene_id === scene));
}

// A queued `box` patch creates the box after the refresh; it is therefore a
// valid target for a later existing_box patch. Every other existing_box must
// point to a box returned by the authoritative pull before it can be retried.
function boxRecovery(queue, state) {
  const created = new Set(queue.filter(op => op.patch && op.patch.box).map(op =>
    `${op.context && op.context.scene || ''}\u0000${op.patch.box}`));
  return queue.filter(op => {
    const patch = op.patch || {};
    const code = patch.existing_box;
    if (!code) return false;
    const scene = op.context && op.context.scene || '';
    return !boxAvailable(state, scene, code) && !created.has(`${scene}\u0000${code}`);
  }).map(op => ({ id: op.client_op_id, code: op.patch.existing_box }));
}
function describe(row, boxes) {
  const box = row.box || (boxes[row.box_id] || {}).code || row.box_id;
  return [row.title, row.spec, row.distinction || (row.snapshot && row.snapshot.distinction), labels[row.decision], row.disposed_at ? '已处理' : '未处理',
    labels[row.pack_status] || '待打包', box && '箱号 ' + box,
    labels[row.unpack_status] || '待核对', damageOptions[row.damage_choice || (row.snapshot && row.snapshot.damage_choice)]].filter(Boolean).join(' · ');
}
// Only a rejected, guarded row in the current atomic request can be retried.
// The caller must confirm exactly the server version displayed, never a newer
// version fetched silently while the dialog was open.
function conflictView(state) {
  const conflict = state.conflict;
  if (!conflict) return null;
  const head = state.queue[0];
  const op = state.queue.find(o => o.client_op_id === conflict.id);
  if (!op || (op !== head && (!head.context.batch || op.context.batch !== head.context.batch))) return null;
  const row = conflict.current;
  // The rejected operation is only the first visible delta. Build the same
  // net value that will be written after its later queued edits (undo, merge,
  // or a second offline choice) instead of showing a stale intermediate.
  const local = { ...op.context };
  const start = state.queue.indexOf(op);
  for (const later of state.queue.slice(start)) {
    if (later.entity === 'scene_items' && later.id === op.id) applyPatch(local, later);
  }
  const code = conflict.code || (state.boxes[row.box_id] || {}).code || '';
  const packing = !!op.patch.pack_status;
  const canRetry = op.entity === 'scene_items' && op.guard && op.guard.scope === 'row' &&
    op.guard.target === row.id && op.guard.scene === row.scene_id && op.id === row.id &&
    row.version > op.base_version && (!row.box_id || !!code) &&
    (op.patch.disposed === undefined || row.decision === op.context.decision);
  return { ...conflict, code, local, canRetry: !!canRetry, key: conflict.id + ':' + row.version,
    title: local.title + (op.context.batch ? '（合并行第 ' + (state.queue.indexOf(op) + 1) + ' 条）' : '') +
      (packing ? '箱号' : '记录') + '冲突，等待选择',
    localText: describe(local, state.boxes), serverText: describe({ ...row, box: code }, state.boxes) };
}
function retryConflict(state, key) {
  const view = conflictView(state);
  if (!view || !view.canRetry || view.key !== key) throw new Error('请重新核对冲突');
  const op = state.queue.find(o => o.client_op_id === view.id);
  const row = view.current;
  const phase = op.guard.phase;
  const status = phase === 'done' ? 'done' : phase === 'sorting' ? row.decision :
    phase === 'packing' ? row.pack_status : row.unpack_status;
  // Keep the original scene version, phase and exact destination. The server
  // still checks the full batch atomically and may return a new conflict.
  op.guard.rows = [{ id: row.id, version: row.version, status, disposed: !!row.disposed_at,
    code: view.code, box_id: row.box_id || '' }];
  op.base_version = row.version;
  op.client_op_id = generateUUID();
  apply(state, 'scene_items', row);
  if (row.box_id && !state.boxes[row.box_id]) {
    state.boxes[row.box_id] = { id: row.box_id, scene_id: row.scene_id, code: view.code };
  }
  state.blocked = false;
  state.conflict = null;
  state.boxMessage = null;
}
function describeOp(op, boxes) {
  if (op.to_phase) return '进入' + phaseNames[phases.indexOf(op.to_phase)];
  return describe(applyPatch({ ...op.context }, op), boxes);
}
function describeList(ops, state) {
  const list = [];
  for (const op of ops) {
    if (op.entity === 'check_box') {
      for (const row of pendingRows(op)) {
        list.push(op.guard.target + ' · ' + ((state.entries[row.id] || {}).title || row.id) + ' · 完好');
      }
    } else list.push(describeOp(op, state.boxes));
  }
  return list;
}
function group(state, id, localMode = false) {
  const scene = state.scenes[id];
  if (!scene) return null;
  const phase = scene.phase;
  const groups = new Map();
  const report = { packed: 0, checked: 0, outstanding: 0, damaged: 0, missing: 0, undecidedDamage: 0, writebackWritten: 0, writebackSkipped: 0, writebackUnknown: 0 };
  let total = 0, completed = 0;
  Object.values(state.entries).forEach(row => {
    if (row.scene_id !== id) return;
    if (phase === 'packing' && row.decision !== 'keep') return;
    if (phase === 'unpacking' && (row.decision !== 'keep' || row.pack_status !== 'packed')) return;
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
    const disposal = !['keep', 'undecided'].includes(row.decision);
    const awaitingDisposal = phase === 'done' && disposal && !row.disposed_at;
    const pending = status === 'pending' || status === 'undecided' || awaitingDisposal;
    if (phase === 'done') {
      const n = row.quantity || 1;
      if (scene.finalized_at) {
        if (row.writeback && row.writeback.written) report.writebackWritten += n;
        else if (row.writeback && row.writeback.written === false) report.writebackSkipped += n;
        else report.writebackUnknown += n;
      }
      if (row.decision === 'keep' && row.pack_status === 'packed') {
        report.packed += n;
        if (!pending) report.checked += n;
        if (status === 'damaged' && (!row.damage_choice ||
            (!localMode && (row.damage_choice === 'later' || (row.damage_choice === 'repair' && !scene.to_location_id))))) report.undecidedDamage += n;
        if (status === 'missing' || status === 'damaged') report[status] += n;
      }
      if (pending) report.outstanding += n;
    }
    total++;
    if (pending) section.pending += row.quantity || 1;
    else completed++;
    const label = labels[status] || (phase === 'packing' ? '待打包' : '待核对');
    const damageLabel = phase === 'done' && status === 'damaged' ?
      (scene.finalized_at && row.writeback && row.writeback.written === false ?
        (row.writeback.reason || '未写回，需另行核对') :
        scene.finalized_at && !row.writeback ? '写回结果未记录，需另行核对' :
        !localMode && row.damage_choice === 'repair' && !scene.to_location_id ? '未设置新家，不写回' : damageOptions[row.damage_choice] || '待选择去向') : '';
    // Push acknowledgements can refresh individual rows before a full replay.
    // Local v1 snapshots predate identity. Derive it rather than trusting a
    // second copy from a backup; room and quantity are not specifications.
    const identity = localMode ? [row.spec, row.unit, row.fragile, row.valuable] :
      state.hasNamedIdentityProjection ? row.identity : undefined;
    section.rows.push({ ...row, damageLabel, identity,
      label: (awaitingDisposal ? '待' : '') + label + (row.disposed_at ? ' · 已处理' : ''), pending, disposal,
      warning: status === 'damaged' || status === 'missing' });
  });
  const list = Array.from(groups.values()).sort((a, b) => a.code.localeCompare(b.code));
  // A local new box may not have a server id until the first pack is acknowledged.
  const boxes = new Map();
  if (phase === 'packing' || phase === 'unpacking') {
    for (const box of Object.values(state.boxes)) {
      if (box.scene_id === id) boxes.set(box.code, { code: box.code, room: box.target_room || '', count: 0 });
    }
    // Creating a box and undoing the pack are separate durable operations.
    // Until the creation is acknowledged it is still a selectable empty box.
    for (const op of state.queue) {
      if (op.context.scene !== id || !op.patch || op.patch.pack_status !== 'packed') continue;
      const code = op.patch.box;
      if (code && !boxes.has(code)) boxes.set(code, { code, room: '', count: 0 });
    }
    for (const section of list) {
      if (!section.code) continue;
      const box = boxes.get(section.code) || { code: section.code, room: '' };
      box.count = section.rows.reduce((n, row) => n + (row.quantity || 1), 0);
      boxes.set(box.code, box);
    }
  }
  const boxList = Array.from(boxes.values()).sort((a, b) => a.code.localeCompare(b.code));
  return { ...scene, report, merges: (state.merges || {})[id] || [], boxList, phaseName: phaseNames[phases.indexOf(phase)], total, completed, groups: list };
}

function createMoving(send = request, options = {}) {
  let localMode = !!options.local;
  let owner = localMode ? LOCAL_OWNER : (store.get(OWNER) || '');
  let token = localMode ? 'local' : '';
  let localInitError = null;
  // An absent local cache is safe to initialize. A quota failure is kept as a
  // visible, retryable state rather than escaping from App.onLaunch and taking
  // the whole mini program down. An unreadable old cache remains untouched.
  function initializeLocal() {
    try {
      const raw = store.get('moving_v1:' + LOCAL_OWNER);
      if (raw === undefined || raw === '' || raw === null) save(LOCAL_OWNER, emptyState());
      localInitError = null;
    } catch (error) { localInitError = error; }
  }
  if (localMode) initializeLocal();
  function ensureLocalReady() {
    if (!localMode) throw new Error('请先进入本机模式');
    if (localInitError) throw new Error('本机搬家数据未初始化，请清理本机空间后重试');
  }
  function retryLocalInit() {
    if (!localMode) throw new Error('请先进入本机模式');
    initializeLocal();
    ensureLocalReady();
  }
  let running = null;
  let session = 0;
  let pending = null;
  let migration = null;

  function snapshot(id) {
    if (localMode && localInitError) return { owner, connected: false, localMode, localInitFailed: true,
      restoreUndoAvailable: false, obsolete: false, scenes: [], scene: null, queued: 0,
      conflict: null, blocked: false, awaitingPhase: null, pendingAdvance: null, discardList: [], rejected: null, serverSummary: '' };
    const state = cacheFor(owner);
    if (!state) return { owner, connected: !!token, localMode, localInitFailed: false, obsolete: true, scenes: [], scene: null, queued: 0,
      conflict: null, blocked: false, awaitingPhase: null, pendingAdvance: null, discardList: [], rejected: null, serverSummary: '' };
    const restoreUndoAvailable = localMode && !!state.undoSlot;
    const rejected = state.rejected && state.rejected[0];
    const discarded = state.blocked ? dependents(state.queue) : [];
    const conflict = conflictView(state);
    if (!state.blocked) project(state);
    else project(state, state.queue[0] && state.queue[0].context.scene);
    const scenes = Object.values(state.scenes).filter(s => !s.archived);
    const selected = scenes.find(s => s.id === id) || scenes[0];
    const scene = selected ? group(state, selected.id, localMode) : null;
    // Projected phase can be several confirmations ahead of the server.
    const advances = state.blocked ? [] : state.queue.filter(op => op.to_phase);
    const first = advances[0];
    const local = advances.reverse().find(op => scene && op.scene === scene.id) || first;
    const awaitingPhase = local ? { title: local.context.sceneTitle, next: phaseNames[phases.indexOf(local.to_phase)] } : null;
    const pendingAdvance = pending && pending.account === owner ? pending.view : null;
    if (awaitingPhase && pendingAdvance) {
      awaitingPhase.review = `核对服务器预览 · 「${pendingAdvance.title}」${pendingAdvance.next}`;
    }
    return { owner, connected: !!token, localMode, localInitFailed: false, restoreUndoAvailable, scenes, scene, awaitingPhase, queued: state.queue.length, obsolete: false,
      discardList: describeList(discarded, state),
      rejected: rejected ? { id: rejected[0].client_op_id, title: rejected[0].context.sceneTitle,
        list: describeList(rejected, state) } : null,
      blockedTitle: discarded.length ? discarded[0].context.sceneTitle : '',
      serverSummary: conflict ? conflict.serverText : state.boxMessage || '请重新获取服务器进度',
      migrated: !!state.migrated, conflict, boxRecovery: state.boxRecovery || null, blocked: !!state.blocked, blockedID: state.blocked && state.queue.length ? state.queue[0].client_op_id : null,
      pendingAdvance, localSummary: localMode ? localSummary(state) : null, localBackupAt: localMode ? store.get('moving_v1:' + LOCAL_OWNER + ':backup_at') || null : null };
  }
  function switchMode(mode) {
    if (running) throw new Error('请等待当前操作完成');
    session++;
    pending = migration = null;
    localMode = mode === 'local';
    if (localMode) {
      owner = LOCAL_OWNER;
      token = 'local';
      initializeLocal();
    } else {
      owner = store.get(OWNER) || '';
      token = '';
    }
  }
  function markLocalBackup() {
    ensureLocalReady();
    store.set('moving_v1:' + LOCAL_OWNER + ':backup_at', new Date().toISOString());
  }
  function createLocalScene(title, items) {
    ensureLocalReady();
    const name = String(title || '').trim();
    if (!name || Array.from(name).length > 80) throw new Error('请输入 1 至 80 个字的搬家名称');
    if (!Array.isArray(items) || !items.length) throw new Error('至少录入一件物品');
    const clean = items.map(item => {
      const itemName = String(item.name || item.title || '').trim();
      const quantity = Number(item.quantity || 1);
      if (!itemName || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000) throw new Error('物品名称或数量不正确');
      return { name: itemName, quantity, unit: String(item.unit || '件').trim() || '件',
        spec: String(item.spec || item.distinction || '').trim(), room: String(item.room || '').trim(), fragile: !!item.fragile, valuable: !!item.valuable };
    });
    const state = load(LOCAL_OWNER);
    const id = generateUUID();
    const scene = { id, type: 'move', title: name, phase: 'sorting', version: 1,
      archived: false, planned_date: null, finalized_at: null, to_location_id: null };
    state.scenes[id] = scene;
    clean.forEach(item => {
      const entryID = generateUUID();
      state.entries[entryID] = { id: entryID, scene_id: id, title: item.name, originalName: item.name,
        quantity: item.quantity, unit: item.unit, version: 1, decision: 'undecided', disposed_at: null,
        pack_status: 'pending', box_id: null, unpack_status: 'pending', room: item.room, spec: item.spec,
        distinction: '', damage_choice: '', fragile: item.fragile, valuable: item.valuable };
    });
    save(LOCAL_OWNER, state);
    return id;
  }
  function localBackup() {
    ensureLocalReady();
    const state = load(LOCAL_OWNER);
    return { format: 'qingdan-local-moving-v1', version: 1, exported_at: new Date().toISOString(),
      mapping: {
        scenes: 'moving.scenes → scenes',
        entries: 'moving.entries → scene_items + snapshot',
        boxes: 'moving.boxes → boxes',
        queue: 'moving.queue → ordered offline operations'
      },
      moving: { scenes: state.scenes, boxes: state.boxes, entries: state.entries,
        queue: state.queue, cursor: state.cursor, merges: state.merges || {} } };
  }
  function previewLocalRestore(payload) {
    ensureLocalReady();
    return localSummary(validateRestoreBackup(payload));
  }
  function removeSnapshot(slot) {
    // The primary key decides which snapshot is live. Cleanup failure cannot
    // undo that write or change the result we report to the user.
    try { store.remove(undoKey(slot)); } catch (error) { /* reused on next restore */ }
  }
  function localRestore(payload) {
    ensureLocalReady();
    const { scenes, boxes, entries, queue, cursor, merges } = validateRestoreBackup(payload);
    const { undoSlot: oldSlot, ...previous } = load(LOCAL_OWNER);
    // Publish the undo pointer with the new data in one atomic key write.
    // A failed second restore must not overwrite the first undo snapshot.
    const undoSlot = oldSlot === 1 ? 2 : 1;
    store.set(undoKey(undoSlot), previous);
    try {
      save(LOCAL_OWNER, { format: 2, scenes, boxes, entries, queue, cursor, merges, undoSlot });
    } catch (error) {
      removeSnapshot(undoSlot);
      throw error;
    }
    if (oldSlot) removeSnapshot(oldSlot);
    return localSummary(payload.moving);
  }
  function localUndoRestore() {
    ensureLocalReady();
    const { undoSlot } = load(LOCAL_OWNER);
    const previous = undoSlot && store.get(undoKey(undoSlot));
    if (!previous || previous.format !== 2) throw new Error('没有可撤销的恢复');
    save(LOCAL_OWNER, previous);
    removeSnapshot(undoSlot);
    return localSummary(previous);
  }
  function commitLocal() {
    const state = load(LOCAL_OWNER);
    if (!state.queue.length) return;
    for (const op of state.queue) {
      if (op.to_phase) {
        const scene = state.scenes[op.scene];
        if (scene) {
          scene.phase = op.to_phase;
          scene.version = (scene.version || 1) + 1;
        }
      } else if (op.entity === 'check_box') {
        for (const row of pendingRows(op)) if (state.entries[row.id]) {
          state.entries[row.id].unpack_status = 'ok';
          state.entries[row.id].version = (state.entries[row.id].version || 1) + 1;
        }
      } else {
        const row = state.entries[op.id];
        if (!row) continue;
        applyPatch(row, op);
        row.version = (row.version || 1) + 1;
        const code = op.patch && (op.patch.existing_box || op.patch.box);
        if (code) {
          let box = Object.values(state.boxes).find(item => item.scene_id === row.scene_id && item.code === code);
          if (!box) {
            box = { id: generateUUID(), scene_id: row.scene_id, code, label: code, target_room: '' };
            state.boxes[box.id] = box;
          }
          row.box_id = box.id;
          row.box = code;
        }
      }
    }
    state.queue = [];
    state.blocked = false;
    state.conflict = null;
    save(LOCAL_OWNER, state);
  }
  async function connect(value) {
    if (localMode) throw new Error('本机模式不需要连接服务器');
    if (running) throw new Error('请等待同步完成');
    const pat = value.trim();
    if (!pat) throw new Error('请输入个人令牌');
    const attempt = ++session;
    const user = await send(pat, '/me');
    if (attempt !== session) throw new Error('已取消连接');
    if (!user.sub || typeof user.sub !== 'string') throw new Error('无法确认账号');
    store.set(OWNER, user.sub);
    pending = migration = null;
    owner = user.sub;
    token = pat;
  }
  function disconnect() {
    if (localMode) { switchMode('local'); return; }
    session++;
    pending = migration = null;
    store.remove(OWNER);
    owner = '';
    token = '';
  }
  function setMerge(account, scene, key, merged) {
    if (!owner || account !== owner) throw new Error('请重新核对账号');
    const state = load(owner);
    if (!state.merges) state.merges = {};
    const keys = new Set(state.merges[scene] || []);
    if (merged) keys.add(key);
    else keys.delete(key);
    state.merges[scene] = Array.from(keys);
    save(owner, state);
  }
  function enqueue(updates, action) {
    if (action && action.owner !== owner) throw new Error('账号已变化，请重新核对');
    const guard = action && action.guard;
    if (!owner) throw new Error('请先连接账号');
    const state = load(owner);
    if (state.blocked) throw new Error('请先处理暂停的队列');
    if (guard && guard.scope === 'box') {
      const pending = pendingRows(action);
      if (!pending.length || guard.rows.some(r => !state.entries[r.id] || state.entries[r.id].scene_id !== guard.scene ||
          state.entries[r.id].version !== r.version)) throw new Error('物品已变更，请刷新');
      state.queue.push({ entity: 'check_box', id: pending[0].id, guard, client_op_id: generateUUID(),
        context: { account: owner, scene: guard.scene, sceneTitle: state.scenes[guard.scene].title } });
      save(owner, state);
      return;
    }
    const batch = guard && guard.scope === 'row' && guard.rows.length > 1 ? generateUUID() : null;
    if (batch && (guard.rows.length > 200 || guard.rows.length !== updates.length)) throw new Error('超过批量上限，请撤销合并后逐条操作');
    const guarded = guard && new Map(guard.rows.map(row => [row.id, row]));
    const entries = {};
    updates.forEach(({ id }) => { entries[id] = { ...state.entries[id] }; });
    const projected = project({ queue: state.queue, entries, scenes: {} });
    updates.forEach(({ id, patch }, index) => {
      const row = state.entries[id];
      if (!row || (guard && (row.scene_id !== guard.scene || !guarded.has(id) || guarded.get(id).version !== row.version))) {
        throw new Error('物品已变更，请刷新');
      }
      const context = pick(projected.entries[id], 'title spec distinction decision disposed_at pack_status box_id box unpack_status damage_choice');
      context.account = owner;
      context.scene = row.scene_id;
      context.sceneTitle = state.scenes[row.scene_id].title || row.scene_id;
      const op = { context, entity: 'scene_items', id, patch, base_version: row.version,
        updated_at: new Date().toISOString(), client_op_id: generateUUID() };
      if (batch) {
        if (guard.rows[index].id !== id) throw new Error('物品已变更，请刷新');
        context.batch = batch;
        op.guard = { ...guard, target: id, rows: [guard.rows[index]] };
      } else if (localMode && guard && guard.scope === 'scene') {
        // Bulk sorting has already checked the full scene. Persist one guard
        // per item without copying the entire list into every operation.
        op.guard = { ...guard, scope: 'row', target: id, rows: [guarded.get(id)] };
      } else if (guard && index === 0) op.guard = guard;
      applyPatch(projected.entries[id], op);
      state.queue.push(op);
    });
    save(owner, state);
  }
  function advance(id, expectedPhase, action) {
    if (action && action.owner !== owner) throw new Error('账号已变化，请重新核对');
    const guard = action && action.guard;
    const { scene } = snapshot(id);
    if (scene && expectedPhase !== scene.phase) throw new Error('阶段已变化，请重新确认');
    if (!scene || scene.id !== id || scene.completed < scene.total || scene.phase === 'done') {
      throw new Error('请先完成本阶段核对');
    }
    const state = load(owner);
    if (state.blocked) throw new Error('请先处理暂停的队列');
    state.queue.push({ guard, context: { account: owner, scene: id, sceneTitle: scene.title || id }, scene: id, to_phase: phases[phases.indexOf(scene.phase) + 1], client_op_id: generateUUID() });
    save(owner, state);
  }
  async function pull(cache, account, pat) {
    // Older projections omitted names, destinations or finalization. Replay only into this private
    // pull copy, after pending writes; a failed replay never publishes a cursor.
    if (!cache.hasReconciliationProjection) cache.cursor = '0';
    let page;
    do {
      page = await send(pat, '/sync/changes?limit=100&since=' + encodeURIComponent(cache.cursor));
      if (owner !== account || token !== pat) throw new Error('连接已变更');
      page.changes.forEach(change => apply(cache, change.entity, change.row));
      cache.cursor = page.cursor;
    } while (page.has_more);
  }
  async function flush(account, pat) {
    // Acknowledge only the exact head we sent. Read again after every await:
    // the user may have checked more items while the request was in flight.
    while (token === pat && owner === account) {
      const cache = load(account);
      if (cache.blocked) return;
      const head = cache.queue[0];
      if (head) {
        const batch = head.context.batch ? cache.queue.filter(op => op.context.batch === head.context.batch) : [head];
        if (batch.some(op => op.context.account && op.context.account !== account)) throw new Error('账号已变化，请重新核对');
        let result;
        try {
          if (head.to_phase) {
            const path = '/scenes/' + head.scene + '/advance';
            if (!head.proof) {
              if (pending && pending.op === head.client_op_id) return;
              const preview = await send(pat, path, { guard: head.guard, to_phase: head.to_phase, dry_run: true });
              if (owner !== account || token !== pat) return;
              if (!preview.preview_token || preview.scene.id !== head.scene || preview.scene.phase !== head.to_phase) {
                throw new Error('阶段预览不匹配');
              }
              pending = { account, op: head.client_op_id, proof: preview.preview_token, view: { id: generateUUID(),
                title: preview.scene.title, next: phaseNames[phases.indexOf(head.to_phase)], report: preview.report || null } };
              return;
            }
            result = await send(pat, path, { guard: head.guard, to_phase: head.to_phase, confirm: true, preview_token: head.proof }, head.client_op_id);
          } else {
            const operations = batch.map(({ context, ...operation }) => operation);
            result = await send(pat, '/sync/push', { operations });
          }
        } catch (err) {
          if (err.status === 413) {
            // Do not retry an unshippable operation forever or silently split
            // a confirmed box. Keep its dependent edits for explicit review.
            const state = load(account);
            if (!state.queue.length || state.queue[0].client_op_id !== head.client_op_id) return;
            const rejected = dependents(state.queue);
            const drop = new Set(rejected);
            state.queue = state.queue.filter(op => !drop.has(op));
            if (!state.rejected) state.rejected = [];
            state.rejected.push(rejected);
            save(account, state);
            continue;
          }
          if ([400, 404, 409].includes(err.status)) {
            const state = load(account);
            const details = err.details || {};
            if (details.code === 'preview_stale' && head.proof) {
              delete state.queue[0].proof;
              save(account, state);
              continue;
            }
            state.blocked = true;
            state.boxMessage = boxMessage(details);
            if (details.code === 'sync_conflict' && details.current && batch.some(op => op.client_op_id === details.client_op_id)) {
              state.conflict = { current: details.current, id: details.client_op_id, code: details.current_box_code || '' };
            }
            save(account, state);
          }
          throw err;
        }
        const state = load(account);
        if (!state.queue.length || state.queue[0].client_op_id !== head.client_op_id) return;
        if (!head.to_phase && result.results[0].conflicts.length) {
          state.blocked = true;
          state.conflict = { current: result.results[0].row, id: head.client_op_id };
          save(account, state);
          return;
        }
        state.queue.splice(0, batch.length);
        state.blocked = false;
        // Only an acknowledgement of our own preceding operation can resolve
        // an offline dependency. A pull must never rewrite a queued guard.
        if (head.to_phase) {
          apply(state, 'scenes', result.scene);
          for (const op of state.queue) {
            if (op.guard && op.guard.scene === head.scene) op.guard.version = result.scene.version;
          }
        } else {
          const acknowledged = new Map();
          if (head.entity === 'check_box') {
            const ack = result.results[0];
            const expected = new Map(pendingRows(head).map(r => [r.id, r.version + 1]));
            if (ack.client_op_id !== head.client_op_id || !Array.isArray(ack.checked)) throw new Error('整箱响应不匹配');
            for (const row of ack.checked) {
              if (!expected.has(row.id) || expected.get(row.id) !== row.version) throw new Error('整箱响应不匹配');
              expected.delete(row.id);
              Object.assign(state.entries[row.id], { version: row.version, unpack_status: 'ok' });
              acknowledged.set(row.id, row);
            }
            if (expected.size) throw new Error('整箱响应不完整');
          } else batch.forEach((op, i) => {
            const ack = result.results[i];
            if (!ack || ack.client_op_id !== op.client_op_id || ack.row.id !== op.id || ack.conflicts.length) {
              throw new Error('同步响应不匹配');
            }
            apply(state, 'scene_items', ack.row);
            acknowledged.set(op.id, ack.row);
            const code = op.patch.existing_box || op.patch.box;
            if (ack.row.box_id && code && !state.boxes[ack.row.box_id]) {
              state.boxes[ack.row.box_id] = { id: ack.row.box_id, code, scene_id: ack.row.scene_id };
            }
          });
          for (const op of state.queue) {
            if (op.entity !== 'check_box' && acknowledged.has(op.id)) op.base_version = acknowledged.get(op.id).version;
            if (op.guard) for (const row of op.guard.rows) {
              const ack = acknowledged.get(row.id);
              if (ack) row.version = ack.version;
            }
          }
        }
        save(account, state);
        continue;
      }
      // A page may contain an older version than a push just acknowledged.
      // Publish only a complete pull; preserve edits queued during the pull.
      await pull(cache, account, pat);
      const state = load(account);
      const { scenes, boxes, entries, cursor } = cache;
      save(account, { ...state, scenes, boxes, entries, cursor, hasNamedIdentityProjection: true, hasReconciliationProjection: true });
      if (!state.queue.length) break;
    }
  }
  function sync() {
    if (running) return running;
    if (localMode) {
      if (localInitError) return Promise.resolve();
      running = Promise.resolve().then(() => commitLocal()).finally(() => { running = null; });
      return running;
    }
    if (!token) return Promise.resolve();
    running = flush(owner, token).catch(err => {
      if (err.status === 401) token = '';
      throw err;
    }).finally(() => { running = null; });
    return running;
  }
  function approveAdvance(id) {
    if (!pending || pending.account !== owner || !token || running || pending.view.id !== id) throw new Error('请重新同步');
    const state = load(owner);
    if (!state.queue.length || state.queue[0].client_op_id !== pending.op) throw new Error('请重新同步');
    state.queue[0].proof = pending.proof;
    save(owner, state);
    pending = null;
  }
  async function resetBlocked(choice, id, key) {
    if (running || !token) throw new Error('请连接后再试');
    const account = owner, pat = token;
    const state = load(account);
    if (!state.blocked || !state.queue.length || state.queue[0].client_op_id !== id) {
      throw new Error('请重新核对');
    }
    if (choice === 'local') {
      retryConflict(state, key);
      save(account, state);
      return;
    }
    if (choice !== 'server' || (key && (!state.conflict || conflictView(state).key !== key))) throw new Error('请重新核对');
    const droppedOps = dependents(state.queue);
    const drop = new Set(droppedOps.map(op => op.client_op_id));
    // Commit the refresh and queue decision together. A failed pull or storage
    // write leaves the original queue and conflict intact for the next try.
    running = pull(state, account, pat).then(() => {
      if (owner !== account || token !== pat) throw new Error('连接已变更');
      const latest = load(account);
      if (!latest.blocked || latest.queue[0].client_op_id !== id) throw new Error('请重新核对');
      const queue = latest.queue.filter(op => !drop.has(op.client_op_id));
      const recovery = boxRecovery(queue, state);
      save(account, { ...latest, scenes: state.scenes, boxes: state.boxes, entries: state.entries,
        cursor: state.cursor, hasNamedIdentityProjection: true, hasReconciliationProjection: true, queue,
        blocked: recovery.length > 0, conflict: null, boxMessage: recovery.length ? '箱号已不存在，请重新选择精确箱号' : null, boxRecovery: recovery.length ? recovery : null });
    }).finally(() => { running = null; });
    return running;
  }
  function reselectBox(account, operationID, code) {
    if (running || account !== owner || !code) throw new Error('请重新核对账号与箱号');
    const state = load(owner);
    const selected = (state.boxRecovery || []).find(item => item.id === operationID);
    if (!state.blocked || !selected || !state.boxes || !Object.values(state.boxes).some(box => box.code === code)) {
      throw new Error('请先同步并选择已有箱号');
    }
    const op = state.queue.find(item => item.client_op_id === operationID);
    if (!op) throw new Error('请重新核对操作');
    op.patch.existing_box = code;
    const recovery = boxRecovery(state.queue, state);
    state.blocked = recovery.length > 0;
    state.boxMessage = recovery.length ? '箱号已不存在，请重新选择精确箱号' : null;
    state.boxRecovery = recovery.length ? recovery : null;
    save(owner, state);
  }
  function withdrawRejected(account, id) {
    if (running || !owner || account !== owner) throw new Error('请重新核对账号');
    const state = load(owner);
    if (!state.rejected || !state.rejected.length || state.rejected[0][0].client_op_id !== id) throw new Error('请重新核对操作');
    state.rejected.shift();
    save(owner, state);
  }
  function clearTrial(account) {
    if (running || !owner || account !== owner) throw new Error('请重新核对账号');
    const state = load(owner);
    if (state.queue.length || (state.rejected && state.rejected.length)) throw new Error('请先处理未同步操作');
    store.remove('moving_v1:' + owner);
    disconnect();
  }
  function resetTrial(account) {
    if (running || !owner || account !== owner || cacheFor(owner)) throw new Error('请重新核对账号与缓存');
    store.remove('moving_v1:' + owner);
  }
  function previewMigration() {
    if (!token) throw new Error('请先连接账号');
    load(owner);
    const snapshot = store.legacySnapshot();
    const view = { account: owner, batch: store.findLegacyBatch(owner, snapshot) || generateUUID(), titles: snapshot.checklists.map(row => row.title) };
    migration = { view, snapshot, session };
    return view;
  }
  async function migrate(view, approveChange = false) {
    const batch = migration;
    if (!token || !batch || batch.view !== view || view.account !== owner || session !== batch.session) throw new Error('请重新预览账号与清单');
    const account = owner;
    const backup = store.backupLegacy(account, view.batch, batch.snapshot);
    const pat = token;
    let result;
    try {
      const payload = approveChange && batch.proof ? { ...backup, confirm: true, preview_token: batch.proof } : backup;
      result = await send(pat, '/import/local', payload);
    } catch (err) {
      if (err.details && ['migration_changed', 'migration_deleted'].includes(err.details.code)) {
        const state = load(account);
        state.migrated = false;
        save(account, state);
        const preview = await send(pat, '/import/local', { ...backup, dry_run: true });
        batch.proof = preview.preview_token;
        err.changed = preview.changed;
        err.deleted = preview.deleted;
      }
      throw err;
    }
    const state = load(account);
    state.migrated = true;
    save(account, state);
    if (migration === batch) migration = null;
    return result.scenes.length;
  }
  return { connect, disconnect, snapshot, setMerge, enqueue, advance, sync, previewMigration, migrate, resetTrial, clearTrial, withdrawRejected, reselectBox, resetBlocked, approveAdvance, switchMode, retryLocalInit, createLocalScene, localBackup, markLocalBackup, previewLocalRestore, localRestore, localUndoRestore, get localMode() { return localMode; } };
}

module.exports = { createMoving, phases, phaseNames, labels, damageOptions, LOCAL_OWNER };
