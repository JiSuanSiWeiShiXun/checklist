// Only combine identical rows with the same available actions and box. Room
// filters are independent: never include a hidden member in a row action.
function collectMerges(group, visible, confirmed, merges) {
  const matching = new Map();
  for (const row of group.rows) {
    // Older projections had every spec except the original inventory name.
    if (!row.originalName || !row.identity) continue;
    const key = JSON.stringify([row.title, row.originalName, row.identity, row.distinction || '', row.label, row.damage_choice || '']);
    if (!matching.has(key)) matching.set(key, []);
    matching.get(key).push(row);
  }
  for (const rows of matching.values()) {
    if (rows.length < 2 || !rows.every(r => visible[r.id])) continue;
    const first = rows[0];
    const ids = rows.map(r => r.id);
    // A changed specification, quantity or roster needs a new confirmation.
    const key = JSON.stringify([first.title, first.originalName, first.identity, first.distinction || '',
      rows.map(r => [r.id, r.quantity || 1]).sort()]);
    const merged = confirmed.has(key);
    const quantity = rows.reduce((n, r) => n + (r.quantity || 1), 0);
    merges[first.id] = { ids, key, merged, quantity };
    if (merged) for (const id of ids.slice(1)) delete visible[id];
  }
}

// Keep the displayed subset separate from the complete roster used by guards.
function filterList(scene, filters = {}) {
  const query = filters.query || '';
  const needle = query.trim().toLowerCase();
  const pendingOnly = !!filters.pendingOnly;
  const fragile = !!filters.fragile, valuable = !!filters.valuable;
  const rooms = new Set(), names = new Map(), details = new Map();
  const detailKey = r => JSON.stringify([r.title, r.spec || '', r.distinction || '']);
  for (const group of scene.groups) for (const row of group.rows) {
    rooms.add(row.room || '');
    names.set(row.title, (names.get(row.title) || 0) + 1);
    const key = detailKey(row);
    details.set(key, (details.get(key) || 0) + 1);
  }
  const options = [null, ...Array.from(rooms).sort()];
  const room = rooms.has(filters.room) ? filters.room : null;
  const active = !!needle || pendingOnly || fragile || valuable || room !== null;
  const visible = {}, counts = [], ambiguous = {}, editable = {};
  const confirmed = new Set(scene.merges || []), merges = {};
  let count = 0;
  for (const group of scene.groups) {
    const before = count;
    for (const row of group.rows) {
      if ((fragile && !row.fragile) || (valuable && !row.valuable)) continue;
      if (pendingOnly && !row.pending) continue;
      if (room !== null && (row.room || '') !== room) continue;
      const detail = [row.spec, row.distinction].filter(Boolean).join(' ');
      if (needle && !(row.title + ' ' + detail).toLowerCase().includes(needle)) continue;
      if (names.get(row.title) > 1 && (!detail || details.get(detailKey(row)) > 1)) ambiguous[row.id] = true;
      if (ambiguous[row.id] || row.distinction) editable[row.id] = true;
      visible[row.id] = true;
      count++;
    }
    counts.push(count - before);
    collectMerges(group, visible, confirmed, merges);
  }
  return { query, pendingOnly, fragile, valuable, room, active, count, visible, counts, options, ambiguous, editable, merges,
    roomIndex: options.indexOf(room), roomLabels: options.map(r => r === null ? '全部房间' : r || '未设房间') };
}

module.exports = { filterList };
