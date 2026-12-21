// Keep the displayed subset separate from the complete roster used by guards.
function filterList(scene, filters = {}) {
  const query = filters.query || '';
  const needle = query.trim().toLowerCase();
  const pendingOnly = !!filters.pendingOnly;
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
  const active = !!needle || pendingOnly || room !== null;
  const visible = {}, counts = [], ambiguous = {}, editable = {};
  let count = 0;
  for (const group of scene.groups) {
    const before = count;
    for (const row of group.rows) {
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
  }
  return { query, pendingOnly, room, active, count, visible, counts, options, ambiguous, editable,
    roomIndex: options.indexOf(room), roomLabels: options.map(r => r === null ? '全部房间' : r || '未设房间') };
}

module.exports = { filterList };
