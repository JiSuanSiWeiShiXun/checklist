const { exportChecklistToCSV } = require('./csv');

function offerCopy(data) {
  wx.showModal({
    confirmColor: '#111111',
    title: '导出 CSV',
    content: '文件未导出，是否将清单内容复制到剪贴板？',
    confirmText: '复制内容',
    success({ confirm }) {
      if (!confirm) return;
      wx.setClipboardData({
        data,
        fail: () => wx.showToast({ title: '未能复制，请检查授权', icon: 'none' }),
      });
    },
  });
}

module.exports = function exportFile(checklist) {
  const csv = exportChecklistToCSV(checklist);
  const { platform } = wx.getSystemInfoSync();
  // saveFileToDisk is desktop-only. On phones let the user choose a chat.
  const desktop = platform === 'windows' || platform === 'mac';
  const method = desktop ? 'saveFileToDisk' : 'shareFileMessage';
  if (typeof wx[method] !== 'function') return offerCopy(csv);

  const fs = wx.getFileSystemManager();
  const fileName = checklist.title.replace(/[/\\:*?"<>|]/g, '_').replace(/\.\./g, '_') + '.csv';
  const filePath = `${wx.env.USER_DATA_PATH}/export-${Date.now()}-${fileName}`;
  try {
    fs.writeFileSync(filePath, csv, 'utf8');
  } catch (error) {
    return offerCopy(csv);
  }
  const options = {
    filePath,
    fail(err) {
      if (!/cancel/i.test(err.errMsg)) offerCopy(csv);
    },
    complete() {
      try { fs.unlinkSync(filePath); } catch (error) { /* Best effort cleanup. */ }
    },
  };
  if (desktop) wx.saveFileToDisk(options);
  else wx.shareFileMessage({ ...options, fileName });
};
