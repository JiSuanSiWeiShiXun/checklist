// Only the isolated local v1 format is accepted. A server cache is not a backup.
const LOCAL_OWNER = 'moving_local_owner_v1';
const phases = ['sorting', 'packing', 'unpacking', 'done'];
const decisions = ['undecided', 'keep', 'sell', 'discard', 'donate', 'give_away'];
const packing = ['pending', 'packed', 'skipped'];
const unpacking = ['pending', 'ok', 'damaged', 'missing', 'found_later'];
const damage = ['repair', 'stay', 'later'];
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && !!value.trim();
const id = value => text(value) && !(value in Object.prototype);
const version = value => Number.isSafeInteger(value) && value > 0;
const timestamp = value => text(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const boxCode = value => text(value) && value.length <= 24 && value.trim() === value;
function invalid(detail) { throw new Error('备份内容不完整，未覆盖本机数据：' + detail); }

function localSummary(state) {
  const scenes = Object.values(state.scenes).filter(scene => !scene.archived);
  const ids = new Set(scenes.map(scene => scene.id));
  const entries = Object.values(state.entries).reduce((n, row) => n + (ids.has(row.scene_id) ? row.quantity : 0), 0);
  return { scenes: scenes.length, entries, ids: Array.from(ids), titles: scenes.map(scene => scene.title),
    boxes: Object.keys(state.boxes).length, queued: state.queue.length };
}

function validateRestoreBackup(payload) {
  if (!record(payload) || payload.format !== 'qingdan-local-moving-v1' || payload.version !== 1 || !record(payload.moving)) {
    throw new Error('备份格式不受支持，未覆盖本机数据');
  }
  const { scenes, entries, boxes, queue, cursor, merges } = payload.moving;
  if (!record(scenes) || !record(entries) || !record(boxes) || !Array.isArray(queue) || cursor !== '0' || !record(merges)) invalid('数据表');
  const codes = new Map();
  for (const [key, scene] of Object.entries(scenes)) {
    if (!record(scene) || !id(key) || scene.id !== key || scene.type !== 'move' || !text(scene.title) ||
        Array.from(scene.title).length > 80 || !phases.includes(scene.phase) || !version(scene.version) ||
        typeof scene.archived !== 'boolean' || scene.planned_date !== null || scene.finalized_at !== null ||
        scene.to_location_id !== null) invalid('清单 ' + key);
    codes.set(key, new Set());
  }
  for (const [key, box] of Object.entries(boxes)) {
    if (!record(box) || !id(key) || box.id !== key || !codes.has(box.scene_id) || !boxCode(box.code) ||
        typeof box.label !== 'string' || typeof box.target_room !== 'string' || codes.get(box.scene_id).has(box.code)) invalid('箱子 ' + key);
    codes.get(box.scene_id).add(box.code);
  }
  const populated = new Set();
  for (const [key, row] of Object.entries(entries)) {
    if (!record(row) || !id(key) || row.id !== key || !codes.has(row.scene_id) || !text(row.title) ||
        !version(row.quantity) || row.quantity > 100000 || !text(row.unit) || !version(row.version) ||
        !decisions.includes(row.decision) || !(row.disposed_at === null || timestamp(row.disposed_at)) ||
        !packing.includes(row.pack_status) || !unpacking.includes(row.unpack_status) || !text(row.originalName) ||
        typeof row.spec !== 'string' || typeof row.distinction !== 'string' || typeof row.room !== 'string' ||
        !(row.damage_choice === '' || damage.includes(row.damage_choice)) || typeof row.fragile !== 'boolean' ||
        typeof row.valuable !== 'boolean' || row.projectedVersion !== undefined) invalid('物品 ' + key);
    populated.add(row.scene_id);
    if (row.pack_status === 'packed') {
      const box = boxes[row.box_id];
      if (!id(row.box_id) || !box || box.scene_id !== row.scene_id || row.box !== box.code) {
        invalid(`${row.title} 的箱号 ${row.box || row.box_id || '（空）'} 不存在或不属于该清单`);
      }
    } else if (row.box_id !== null || (row.box !== undefined && row.box !== '')) invalid(`${row.title} 的箱号 ${row.box || row.box_id || '（空）'} 不符`);
    const phase = scenes[row.scene_id].phase;
    if ((row.disposed_at && ['undecided', 'keep'].includes(row.decision)) ||
        (row.decision === 'undecided' && phase !== 'sorting') ||
        (row.pack_status !== 'pending' && (row.decision !== 'keep' || phase === 'sorting')) ||
        (row.unpack_status !== 'pending' && (row.pack_status !== 'packed' || !['unpacking', 'done'].includes(phase))) ||
        (row.decision === 'keep' && ['unpacking', 'done'].includes(phase) && row.pack_status === 'pending') ||
        (phase === 'done' && row.pack_status === 'packed' && row.unpack_status === 'pending') ||
        (row.damage_choice && (row.unpack_status !== 'damaged' || phase !== 'done'))) invalid(row.title + ' 的阶段记录');
  }
  if (populated.size !== codes.size) invalid('缺少清单物品');
  for (const [key, keys] of Object.entries(merges)) {
    if (!codes.has(key) || !Array.isArray(keys) || !keys.every(text)) invalid('合并记录');
  }
  validateQueue(queue, scenes, entries, codes);
  return payload.moving;
}

// Resolve references in queue order, without modifying the incoming snapshot.
function validateQueue(queue, scenes, entries, codes) {
  const seen = new Set(), projected = new Map(), phaseByScene = new Map();
  const rowFor = key => projected.get(key) || entries[key];
  for (const op of queue) {
    if (!record(op) || !id(op.client_op_id) || seen.has(op.client_op_id) || !record(op.context) || !record(op.guard)) invalid('排队记录');
    seen.add(op.client_op_id);
    const { context, guard, patch } = op;
    const scene = scenes[context.scene];
    const phase = phaseByScene.get(context.scene) || (scene && scene.phase);
    if (context.account !== LOCAL_OWNER || !codes.has(context.scene) || context.sceneTitle !== scene.title ||
        guard.scene !== scene.id || guard.version !== scene.version || guard.phase !== phase || !Array.isArray(guard.rows) ||
        (context.batch !== undefined && !id(context.batch))) invalid('操作所属清单');
    const members = new Set();
    for (const member of guard.rows) {
      if (!record(member) || !id(member.id) || members.has(member.id)) invalid('操作物品');
      members.add(member.id);
      const row = rowFor(member.id);
      if (!row || row.scene_id !== scene.id || member.version !== row.version ||
          member.status !== (phase === 'done' ? 'done' : phase === 'sorting' ? row.decision : phase === 'packing' ? row.pack_status : row.unpack_status) ||
          member.disposed !== !!row.disposed_at || member.code !== (row.box || '') || member.box_id !== (row.box_id || '')) invalid('操作物品状态');
    }
    if (op.to_phase !== undefined) {
      if (op.entity !== undefined || patch !== undefined || op.scene !== scene.id || guard.scope !== 'scene' || guard.target !== '' ||
          phases[phases.indexOf(phase) + 1] !== op.to_phase || guard.rows.some(r => ['pending', 'undecided'].includes(r.status))) invalid('阶段操作');
      for (const original of Object.values(entries)) {
        if (original.scene_id !== scene.id) continue;
        const row = rowFor(original.id);
        if (phase !== 'sorting' && row.decision !== 'keep') continue;
        if (phase === 'unpacking' && row.pack_status !== 'packed') continue;
        if (!members.has(row.id)) invalid('阶段操作缺少物品');
      }
      phaseByScene.set(scene.id, op.to_phase);
      continue;
    }
    if (!members.has(op.id)) invalid('操作目标');
    if (op.entity === 'check_box') {
      if (patch !== undefined || phase !== 'unpacking' || guard.scope !== 'box' || !codes.get(scene.id).has(guard.target) ||
          guard.rows.some(r => r.code !== guard.target) || !guard.rows.some(r => r.id === op.id && r.status === 'pending')) invalid('整箱操作');
      for (const original of Object.values(entries)) {
        if (original.scene_id === scene.id && rowFor(original.id).box === guard.target && !members.has(original.id)) invalid('整箱操作缺少物品');
      }
      for (const row of guard.rows) if (row.status === 'pending') projected.set(row.id, { ...rowFor(row.id), unpack_status: 'ok' });
      continue;
    }
    const row = rowFor(op.id);
    if (op.entity !== 'scene_items' || guard.scope !== 'row' || guard.target !== op.id || members.size !== 1 ||
        op.base_version !== row.version || !timestamp(op.updated_at) || !record(patch) ||
        ['title', 'spec', 'distinction', 'decision', 'disposed_at', 'pack_status', 'box_id', 'box', 'unpack_status', 'damage_choice']
          .some(key => context[key] !== row[key])) invalid('物品操作');
    const next = { ...row };
    const keys = Object.keys(patch);
    if (phase === 'packing' && patch.pack_status === 'packed' && row.decision === 'keep') {
      const code = patch.existing_box || patch.box;
      if (keys.length !== 2 || !boxCode(code) ||
          (patch.existing_box && !codes.get(scene.id).has(code))) invalid('装箱操作的箱号 ' + (code || '（空）'));
      codes.get(scene.id).add(code);
      Object.assign(next, { box: code, box_id: null });
    } else if (keys.length !== 1) invalid('物品操作内容');
    else if (phase === 'sorting' && decisions.includes(patch.decision)) {
      if (patch.decision !== row.decision) next.disposed_at = null;
    } else if (['sorting', 'done'].includes(phase) && typeof patch.disposed === 'boolean' && !['undecided', 'keep'].includes(row.decision)) {
      next.disposed_at = patch.disposed ? op.updated_at : null;
    } else if (phase === 'packing' && row.decision === 'keep' && ['skipped', 'pending'].includes(patch.pack_status)) {
      Object.assign(next, { box: '', box_id: null });
    } else if (!(phase === 'unpacking' && row.pack_status === 'packed' && unpacking.includes(patch.unpack_status)) &&
               !(phase === 'done' && row.unpack_status === 'damaged' && damage.includes(patch.damage_choice)) &&
               !(phase !== 'done' && text(patch.distinction) && Array.from(patch.distinction).length <= 60)) invalid('操作取值');
    projected.set(op.id, Object.assign(next, patch));
  }
}
module.exports = { LOCAL_OWNER, validateRestoreBackup, localSummary };
