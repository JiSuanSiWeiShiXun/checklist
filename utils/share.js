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
async function create(list, notes) {
  if (!cloud.enabled()) throw Error();
  if (!wx.getStorageSync('cloudBase')) await cloud.sync();
  const epoch = wx.getStorageSync('cloudBase').epoch;
  if (!epoch) throw Error();
  const copy = project(list, notes);
  const code = await auth.code();
  if (!cloud.enabled()) throw Error();
  const { id } = await auth.api('share', { epoch, code, list: copy, notes });
  if (!/^[A-Z2-7]{26}$/.test(id)) throw Error();
  return '/pages/friend/friend?share=' + id;
}
module.exports = { project, create };
