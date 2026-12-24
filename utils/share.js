const { generateUUID } = require('./uuid');
const auth = require('./hubu');
const cloud = require('./cloud');

// Project by allow-list before transmission, and again before saving a received copy.
function project(list, notes, fresh = false) {
  function copy(items) {
    return (items || []).map(node => ({
      title: node.title, children: copy(node.children), isGroup: !!node.isGroup,
      ...(notes && node.note ? { note: node.note } : {}),
      ...(fresh ? { id: generateUUID(), checked: false } : {}),
    }));
  }
  return {
    title: list.title, items: copy(list.items),
    ...(list.name ? { name: list.name } : {}),
    ...(notes && list.description ? { description: list.description } : {}),
    ...(fresh ? { id: generateUUID(), categoryId: 'default', createdAt: Date.now(), updatedAt: Date.now() } : {}),
  };
}
function graphemes(value) {
  const text = String(value || '');
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter('zh', { granularity: 'grapheme' }).segment(text), part => part.segment);
  }
  const result = [];
  const regional = /^[\u{1f1e6}-\u{1f1ff}]$/u;
  for (const part of Array.from(text)) {
    const previous = result.length ? result[result.length - 1] : '';
    const flag = regional.test(previous) && regional.test(part);
    if (!result.length || (!flag && part !== '\u200d' && !previous.endsWith('\u200d') && !/[\ufe00-\ufe0f\u{1f3fb}-\u{1f3ff}\u0300-\u036f]/u.test(part))) result.push(part);
    else result[result.length - 1] += part;
  }
  return result;
}
function truncate(value, limit) {
  const parts = graphemes(value);
  return parts.length > limit ? parts.slice(0, Math.max(0, limit - 1)).join('') + '…' : parts.join('');
}
function cardTitle(title, count, name = '') {
  const listTitle = truncate(title, name ? 18 : 23);
  return name ? `${truncate(name, 12)} 分享给你：${listTitle}` : `${listTitle}，共 ${count} 件`;
}
// Keep the in-flight promise too: cancelling or toggling notes back is not a new submission.
const prepared = new Map();
async function create(list, notes, name = '') {
  const epoch = cloud.epoch();
  if (!epoch) throw Error();
  const copy = project(list, notes);
  const trimmedName = String(name || '').trim();
  delete copy.name;
  if (trimmedName) copy.name = trimmedName;
  const key = JSON.stringify([epoch, copy]);
  for (const [id, entry] of prepared) if (entry.until <= Date.now()) prepared.delete(id);
  if (!prepared.has(key)) {
    const request = submit(epoch, copy, notes).catch(e => { prepared.delete(key); throw e; });
    prepared.set(key, { request, until: Date.now() + 300000 });
  }
  const { path, name: reviewedName } = await prepared.get(key).request;
  if (epoch !== cloud.epoch()) throw Error();
  const reviewed = { ...copy };
  delete reviewed.name;
  if (reviewedName && reviewedName === trimmedName) reviewed.name = reviewedName;
  return { copy: reviewed, path };
}
async function submit(epoch, list, notes) {
  const code = await auth.code();
  if (epoch !== cloud.epoch()) throw Error();
  const { id, name } = await auth.api('share', { epoch, code, list, notes });
  if (!/^[A-Z2-7]{26}$/.test(id)) throw Error();
  return { path: '/pages/friend/friend?share=' + id, name };
}

// Draw only approved item titles. Never let WeChat capture the private page.
async function preview(items, meta = {}) {
  try {
    const canvas = wx.createOffscreenCanvas({ type: '2d', width: 500, height: 400 });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffd21f'; ctx.fillRect(0, 0, 500, 400);
    // Older test doubles and runtimes have no text measurement. Keep the old
    // fallback drawing there while real canvases use measured truncation.
    if (!ctx.measureText) {
      ctx.fillStyle = ctx.strokeStyle = '#111'; ctx.font = '36px sans-serif'; ctx.lineWidth = 3;
      items.slice(0, 3).forEach(({ title }, i) => {
        const y = 90 + i * 84;
        ctx.strokeRect(42, y - 27, 28, 28);
        ctx.fillText(title, 92, y);
      });
      if (items.length > 3) ctx.fillText('……', 42, 342);
      return await new Promise((resolve, fail) => wx.canvasToTempFilePath({ canvas, fail,
        success: res => resolve(res.tempFilePath || '/static/share-friend.png') }));
    }
    const fit = (text, width, font) => {
      ctx.font = font;
      const parts = graphemes(text);
      if (!ctx.measureText) return parts.join('');
      if (ctx.measureText(parts.join('')).width <= width) return parts.join('');
      while (parts.length && ctx.measureText(parts.join('') + '…').width > width) parts.pop();
      return parts.join('') + '…';
    };
    ctx.fillStyle = '#111';
    ctx.font = '28px sans-serif';
    ctx.fillText(fit(meta.title || '', 430, '28px sans-serif'), 35, 43);
    ctx.font = '20px sans-serif';
    ctx.fillText(`共 ${meta.count || items.length} 件`, 35, 72);
    ctx.lineWidth = 3;
    items.slice(0, 3).forEach(({ title }, i) => {
      const y = 112 + i * 68;
      ctx.fillStyle = '#fff'; ctx.fillRect(32, y - 27, 436, 48);
      ctx.strokeStyle = '#111'; ctx.strokeRect(32, y - 27, 436, 48);
      ctx.fillStyle = '#111';
      ctx.fillText(fit(title, 404, '20px sans-serif'), 48, y + 2);
    });
    ctx.fillStyle = '#111'; ctx.font = '20px sans-serif';
    if (items.length > 3) ctx.fillText(`还有 ${items.length - 3} 件`, 35, 350);
    else if (!items.length) ctx.fillText('没有东西', 35, 150);
    return await new Promise((resolve, fail) => wx.canvasToTempFilePath({ canvas, fail,
      success: res => resolve(res.tempFilePath || '/static/share-friend.png') }));
  } catch (_) { return '/static/share-friend.png'; }
}
module.exports = { project, create, preview, truncate, cardTitle };
