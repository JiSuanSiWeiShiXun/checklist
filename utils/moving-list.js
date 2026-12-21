// Keep the displayed subset separate from the complete roster used by guards.
function filterList(scene, filters = {}) {
  const query = filters.query || '';
  const needle = query.trim().toLowerCase();
  const pendingOnly = !!filters.pendingOnly;
  const rooms = new Set();
  for (const group of scene.groups) for (const row of group.rows) rooms.add(row.room || '');
  const options = [null, ...Array.from(rooms).sort()];
  const room = rooms.has(filters.room) ? filters.room : null;
  const active = !!needle || pendingOnly || room !== null;
  const visible = {}, counts = [];
  let count = 0;
  for (const group of scene.groups) {
    const before = count;
    for (const row of group.rows) {
      if (pendingOnly && !row.pending) continue;
      if (room !== null && (row.room || '') !== room) continue;
      if (needle && !row.title.toLowerCase().includes(needle)) continue;
      visible[row.id] = true;
      count++;
    }
    counts.push(count - before);
  }
  return { query, pendingOnly, room, active, count, visible, counts, options,
    roomIndex: options.indexOf(room), roomLabels: options.map(r => r === null ? '全部房间' : r || '未设房间') };
}

module.exports = { filterList };
