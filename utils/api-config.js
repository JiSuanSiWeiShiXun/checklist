// Build-time allowlist only. Leave unprovisioned environments offline; never
// derive the PAT destination from user input, storage or the launch query.
const origins = Object.freeze({ develop: '', trial: '', release: '' });

function apiRoot() {
  const env = wx.getAccountInfoSync().miniProgram.envVersion;
  if (env === 'develop' && wx.getDeviceInfo().platform === 'devtools') {
    return 'http://127.0.0.1:18771/qingdan/api/v1';
  }
  const origin = origins[env];
  if (!Object.prototype.hasOwnProperty.call(origins, env) ||
      !/^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(origin)) {
    throw new Error('当前版本未配置可信同步地址，仍可离线使用');
  }
  return origin + '/qingdan/api/v1';
}

module.exports = { apiRoot };
