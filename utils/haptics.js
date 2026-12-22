const key = 'vibrateOnCheck';

function isEnabled() {
  try { return wx.getStorageSync(key) !== false; }
  catch (_) { return true; }
}

function vibrateOnCheck() {
  try {
    if (!isEnabled() || typeof wx.vibrateShort !== 'function') return;
    if (wx.canIUse && !wx.canIUse('vibrateShort.object.type')) return;
    wx.vibrateShort({ type: 'light', fail() {} });
  } catch (_) { /* Feedback is optional on unsupported devices. */ }
}

module.exports = { key, isEnabled, vibrateOnCheck };
