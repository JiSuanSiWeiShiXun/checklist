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
    ...(notes && list.description ? { description: list.description } : {}),
    ...(fresh ? { id: generateUUID(), categoryId: 'default', createdAt: Date.now(), updatedAt: Date.now() } : {}),
  };
}
// Keep the in-flight promise too: cancelling or toggling notes back is not a new submission.
const prepared = new Map();
async function create(list, notes) {
  const epoch = cloud.epoch();
  if (!epoch) throw Error();
  const copy = project(list, notes);
  const key = JSON.stringify([epoch, copy]);
  for (const [id, entry] of prepared) if (entry.until <= Date.now()) prepared.delete(id);
  if (!prepared.has(key)) {
    const request = submit(epoch, copy, notes).catch(e => { prepared.delete(key); throw e; });
    prepared.set(key, { request, until: Date.now() + 300000 });
  }
  const path = await prepared.get(key).request;
  if (epoch !== cloud.epoch()) throw Error();
  return { copy, path };
}
async function submit(epoch, list, notes) {
  const code = await auth.code();
  if (epoch !== cloud.epoch()) throw Error();
  const { id } = await auth.api('share', { epoch, code, list, notes });
  if (!/^[A-Z2-7]{26}$/.test(id)) throw Error();
  return '/pages/friend/friend?share=' + id;
}

// Draw only approved item titles. Never let WeChat capture the private page.
async function preview(items) {
  try {
    const canvas = wx.createOffscreenCanvas({ type: '2d', width: 500, height: 400 });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffd21f'; ctx.fillRect(0, 0, 500, 400);
    ctx.fillStyle = ctx.strokeStyle = '#111'; ctx.font = '36px sans-serif'; ctx.lineWidth = 3;
    items.slice(0, 3).forEach(({ title }, i) => {
      const y = 90 + i * 84;
      ctx.strokeRect(42, y - 27, 28, 28);
      ctx.fillText(title, 92, y);
    });
    if (items.length > 3) ctx.fillText('……', 42, 342);
    return await new Promise((resolve, fail) => wx.canvasToTempFilePath({ canvas, fail,
      success: res => resolve(res.tempFilePath || '/static/share-friend.png') }));
  } catch (_) { return '/static/share-friend.png'; }
}
module.exports = { project, create, preview };
