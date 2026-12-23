const title = '万物皆可清单：出门、搬家、采购，一项项勾掉';

// Never fall back to the current page's path, query or screenshot.
function onShareAppMessage() {
  return { title, path: '/pages/index/index', imageUrl: '/static/share-friend.png' };
}

function onShareTimeline() {
  return { title, query: '', imageUrl: '/static/share-timeline.png' };
}

module.exports = { onShareAppMessage, onShareTimeline };
