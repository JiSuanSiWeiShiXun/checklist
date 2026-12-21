// Presentation only. Never pass the visible subset back as a guard roster.
function boxLayout(scene, list, code) {
  const packing = scene.phase === 'packing';
  const unpacking = scene.phase === 'unpacking';
  const groups = new Map(scene.groups.filter(g => g.code).map(g => [g.code, g]));
  const rail = scene.boxList.map(box => {
    const group = groups.get(box.code);
    const rows = group ? group.rows : [];
    const checked = rows.filter(r => !r.pending).length;
    const exceptions = rows.filter(r => r.warning).length;
    return { code: box.code, room: box.room, roomShort: Array.from(box.room || '').slice(0, 3).join(''),
      compact: Array.from(box.code).length > 4, total: rows.length, checked, exceptions,
      pending: rows.length - checked, pieces: group ? group.pending : 0 };
  });
  let current = rail.find(b => b.code === code);
  if (unpacking && !current) current = rail.find(b => b.pending) || rail[0];
  const sections = new Map();
  const add = (key, title, row, order) => {
    if (!sections.has(key)) sections.set(key, { key, title, rows: [], order });
    // Do not duplicate snapshot identity, versions or queue metadata in setData.
    const { id, title: name, quantity, unit, fragile, valuable, spec, distinction,
      damageLabel, disposal, disposed_at, warning, pending, label, pack_status } = row;
    sections.get(key).rows.push({ id, title: name, quantity, unit, fragile, valuable, spec,
      distinction, damageLabel, disposal, disposed_at, warning, pending, label, pack_status });
  };
  let packed = 0, carried = 0;
  for (const group of scene.groups) {
    if (unpacking && (!current || group.code !== current.code)) continue;
    for (const row of group.rows) {
      if (row.pack_status === 'packed') packed++;
      if (row.pack_status === 'skipped') carried++;
      if (!list.visible[row.id]) continue;
      if (packing && row.pending) add('room:' + row.room, row.room || '未设房间', row, 0);
      else if (unpacking) add(row.pending ? 'todo' : 'review', row.pending ? '待核对' : '核对过，点一下可改', row, row.pending ? 0 : 1);
      else add(group.key, group.title, row, packing && group.code === code ? 1 : 2);
    }
  }
  const stats = packing ? [{ count: packed, label: `项装进 ${groups.size} 箱` }, { count: carried, label: '项随身带' },
    { count: scene.total - packed - carried, label: '项没装' }] : [];
  return { rail, current: current || null, sections: Array.from(sections.values()).sort((a, b) => a.order - b.order), stats };
}
module.exports = { boxLayout };
