const { ChecklistError } = require('../../utils/checklists');
const { generateUUID } = require('../../utils/uuid');

// Old lists have no move fields. Absence means 带走 / 没装 (or 待处理).
const destinations = ['带走', '卖掉', '送人', '扔掉'];
// Old leaves also have children: []; retain the group identity when its last child leaves.
const group = node => !!(node.isGroup || (node.children && node.children.length));
const arrived = node => node.moveState === 'arrived' || node.moveState === 'broken';

function walk(items, visit, parent = null, depth = 0) {
  for (const node of items) {
    if (visit(node, parent, depth) !== false && group(node)) {
      walk(node.children, visit, node, depth + 1);
    }
  }
}

function locate(items, id) {
  let result;
  walk(items, (node, parent) => {
    if (node.id === id) result = { node, parent, siblings: parent ? parent.children : items };
    return !result;
  });
  return result;
}

function leaves(items) {
  const result = [];
  walk(items, node => { if (!group(node)) result.push(node); });
  return result;
}

function updateChecks(items) {
  let total = 0;
  let checked = 0;
  for (const node of items) {
    if (!group(node)) {
      if (node.indeterminate) node.indeterminate = false;
      total++;
      if (node.checked) checked++;
      continue;
    }
    const children = updateChecks(node.children);
    node.checked = children.total > 0 && children.checked === children.total;
    node.indeterminate = !node.checked && children.checked > 0;
    total += children.total;
    checked += children.checked;
  }
  return { total, checked };
}

function resetMove(node) {
  delete node.moveState;
  delete node.box;
  delete node.destination;
}

function setDestination(node, value) {
  if (group(node) || (node.destination || '带走') === value) return;
  resetMove(node);
  if (value !== '带走') node.destination = value;
}

function pack(node, box) {
  node.moveState = 'packed';
  node.box = box;
}

// True only if this action newly checked at least one item.
function toggle(node, tab, box) {
  if (!tab) {
    const children = leaves([node]);
    const checked = !children.every(item => item.checked);
    children.forEach(item => { item.checked = checked; });
    return checked;
  } else if (tab === 'sort' && node.destination) {
    if (node.moveState === 'handled') delete node.moveState;
    else node.moveState = 'handled';
    return node.moveState === 'handled';
  } else if (node.destination) {
    return false;
  } else if (tab === 'pack') {
    let packed = false;
    if (!group(node) && node.moveState) resetMove(node);
    else leaves([node]).forEach(item => {
      if (!item.destination && !item.moveState) {
        pack(item, box);
        packed = true;
      }
    });
    return packed;
  } else if (tab === 'arrive' && !group(node)) {
    if (!arrived(node)) node.moveState = 'arrived';
    else if (node.box) node.moveState = 'packed';
    else delete node.moveState;
    return arrived(node);
  }
  return false;
}

function toggleCondition(node) {
  if (arrived(node)) node.moveState = node.moveState === 'broken' ? 'arrived' : 'broken';
}

function add(list, titles, parentId, tab) {
  const parent = parentId && (!tab || tab === 'sort') && locate(list.items, parentId).node;
  if (parent) {
    if (!group(parent) && (parent.destination || parent.moveState || parent.box)) {
      throw new ChecklistError('请先把这件物品还原为「带走、没装」');
    }
    parent.children = parent.children || [];
    parent.collapsed = false;
  }
  const items = parent ? parent.children : list.items;
  for (const title of titles) {
    const node = { id: generateUUID(), title, checked: false, indeterminate: false, children: [], collapsed: false };
    if (tab === 'pack') pack(node, list.move.box);
    if (tab === 'arrive') node.moveState = 'arrived';
    items.push(node);
  }
}

function groupsFor(items, id) {
  const groups = [{ id: '', title: '不分组' }];
  walk(items, node => {
    if (node.id === id) return false; // Exclude the whole subtree, not just its root.
    if (group(node)) groups.push({ id: node.id, title: node.title });
  });
  return groups;
}

function detach({ node, parent, siblings }) {
  siblings.splice(siblings.indexOf(node), 1);
  if (parent && !siblings.length) parent.isGroup = true;
  return node;
}

function regroup(items, id, parentId) {
  const source = locate(items, id);
  if (!groupsFor(items, id).some(g => g.id === parentId)) return false;
  const parent = parentId && locate(items, parentId).node;
  const target = parent ? parent.children : items;
  if (target === source.siblings) return false;
  target.push(detach(source));
  if (parent) parent.collapsed = false;
}

function summary(items) {
  const kept = leaves(items).filter(n => !n.destination);
  return [
    ['到了', kept.filter(arrived)],
    ['坏了', kept.filter(n => n.moveState === 'broken')],
    ['没找到', kept.filter(n => !arrived(n))],
  ].map(([label, nodes]) => ({ label, count: nodes.length, names: nodes.map(n => n.title).join('、') }));
}

function finish(list) {
  if (!list.move) return false;
  function keep(node) {
    if (group(node)) {
      node.children = node.children.filter(keep);
      return node.children.length > 0; // A newly empty group isn't a missing item.
    }
    if (node.moveState === 'handled') return false;
    let reason;
    if (node.destination) reason = '搬家时没处理完';
    else if (node.moveState === 'broken') reason = '搬家时坏了';
    else if (!arrived(node)) reason = '搬家后没找到';
    if (reason) node.note = node.note ? `${node.note}；${reason}` : reason;
    resetMove(node);
    return true;
  }
  list.items = list.items.filter(keep);
  delete list.move;
}

// Project the same tree into rows. Never save section headings, counts or filtered trees.
function view(list, tab, folded) {
  const rows = [];
  const all = leaves(list.items);
  const kept = all.filter(node => !node.destination);
  const pending = all.filter(node => node.destination);
  const total = kept.length;
  const packed = kept.filter(node => node.moveState).length;
  const received = kept.filter(arrived).length;
  const section = (title, count = '') => rows.push({ id: `section-${rows.length}`, section: title, count });
  const row = (node, depth, props) => rows.push({
    id: node.id, title: node.title, note: node.note || '', depth: Math.min(depth, 6), ...props,
  });

  if (tab === 'sort') section(`带走 ${total} 件`);
  if (tab === 'pack') section(total === packed ? '全部装好了 ✓' : `还没装 ${total - packed} 件`);
  if (tab === 'arrive') section(total === received ? '全部到齐 ✓' : `还差 ${total - received} 件`);
  if (tab !== 'arrive') {
    walk(list.items, (node, parent, depth) => {
      const isGroup = group(node);
      const children = isGroup ? leaves(node.children) : [node];
      const visible = tab ? children.filter(n => !n.destination && (tab !== 'pack' || !n.moveState)) : children;
      if (tab && !visible.length) return false;
      let count = '';
      if (isGroup) {
        if (!tab) count = `${children.filter(n => n.checked).length}/${children.length}`;
        if (tab === 'sort') count = `${visible.length} 件`;
        if (tab === 'pack') count = `还剩 ${visible.length}`;
      }
      row(node, depth, {
        group: isGroup, count, collapsed: !tab && node.collapsed,
        checked: !tab && node.checked, indeterminate: !tab && node.indeterminate,
        add: !tab || (tab === 'sort' && isGroup),
        destination: tab === 'sort' && !isGroup ? '带走' : '',
      });
      return tab || !node.collapsed;
    });
  }
  if (tab === 'sort' && pending.length) {
    section('要处理的', `${pending.filter(n => n.moveState === 'handled').length}/${pending.length}`);
    pending.forEach(n => row(n, 0, { destination: n.destination, checked: n.moveState === 'handled' }));
  }
  if (tab === 'pack' || tab === 'arrive') {
    const packing = tab === 'pack';
    if (packing) section('已经装好');
    const boxes = new Map(list.move.boxes.map(name => [name, []]));
    boxes.set('', []);
    kept.forEach(n => {
      if (!packing || n.moveState) boxes.get(n.box || '').push(n);
    });
    boxes.forEach((items, name) => {
      if (!items.length) return;
      const count = packing ? `${items.length} 件` : `${items.filter(arrived).length}/${items.length}`;
      const closed = folded.includes(name);
      rows.push({ id: `box-${name}`, boxTitle: name || '当时没勾装箱', name, count, closed });
      if (!closed) items.forEach(n => row(n, 1, {
        checked: packing || arrived(n),
        condition: !packing && arrived(n) ? (n.moveState === 'broken' ? '坏了' : '完好') : '',
      }));
    });
  }
  return { rows, total, packed, received, allComplete: !!all.length && all.every(n => n.checked) };
}

module.exports = {
  destinations, locate, group, leaves, updateChecks, setDestination,
  toggle, toggleCondition, add, groupsFor, detach, regroup, summary, finish, view,
};
