// Presentation only. Never pass the visible subset back as a guard roster.
function protectUnitBreaks(value) {
  return String(value || '').replace(/(\d+(?:\.\d+)?)(\s*)(W|V|A|Hz|GB|TB|MB|cm|mm|m|英寸|厘米|毫米|盒|个|件|条|套|台|只|本|张|瓶|包|组)(?=\b|[\u4e00-\u9fff]|$)/gi, '$1\u00a0$3');
}

function unitLabel(rows) {
  if (!rows.length) return '0 件';
  const units = new Map();
  for (const row of rows) {
    const unit = String(row.unit || '件').trim() || '件';
    units.set(unit, (units.get(unit) || 0) + (row.quantity || 1));
  }
  return Array.from(units, ([unit, count]) => `${count} ${unit}`).join('、');
}

function countLabel(rows) {
  if (!rows.length) return '空箱';
  return `${unitLabel(rows)}（${rows.length} 条记录）`;
}
function boxLayout(scene, list, code) {
  const packing = scene.phase === 'packing';
  const unpacking = scene.phase === 'unpacking';
  const groups = new Map(scene.groups.filter(g => g.code).map(g => [g.code, g]));
  const rail = scene.boxList.map(box => {
    const group = groups.get(box.code);
    const rows = group ? group.rows : [];
    const checked = rows.filter(r => !r.pending).length;
    const exceptions = rows.filter(r => r.warning).length;
    const pendingRows = rows.filter(r => r.pending);
    const chars = Array.from(box.code);
    const shortCode = chars.length > 4 ? '…' + chars.slice(-4).join('') : box.code;
    return { code: box.code, shortCode, room: box.room, roomShort: Array.from(box.room || '').slice(0, 3).join(''),
      compact: Array.from(box.code).length > 4, total: rows.length, checked, exceptions,
      pending: rows.length - checked, pieces: group ? group.pending : 0,
      countLabel: countLabel(rows), piecesLabel: unitLabel(pendingRows) };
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
      specText: protectUnitBreaks(Array.from(new Set([spec, distinction].filter(Boolean))).join(' ')), distinction, damageLabel, disposal, disposed_at, warning, pending, label, pack_status });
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
