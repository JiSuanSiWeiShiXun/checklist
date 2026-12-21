# 本机搬家备份

微信官方 Storage 文档按小程序和用户说明隔离，但没有承诺开发版、体验版和正式版之间的额外隔离；因此本实现按同一 AppID 可能共用存储来设计。本机模式把搬家数据保存在独立的 `moving_v1:moving_local_owner_v1` 存储项中，不会覆盖普通清单、分类或服务器账号缓存。

1. 点「备份」生成 `qingdan-local-moving-v1` JSON 文件，再点「转发到微信」，建议发给文件传输助手并核实文件可用。文件含物品明细，请勿误发。
2. 点「恢复」，从微信聊天里选择 JSON。先校验清单、物品、箱号和排队操作，再查看本机现有和恢复后的数量及会消失的清单。确认后才会替换本机搬家数据。
3. 覆盖前会另存当前数据；空间不够则不覆盖。「撤销恢复」只能退回最近一次恢复前的状态，恢复后新做的修改也会撤销。
4. 文件不可用时，本机设置里可以复制备份和从剪贴板恢复。复制后会回读核对，若内容不完整请改用文件。

文件流程使用微信基础库的 [wx.getFileSystemManager](https://developers.weixin.qq.com/miniprogram/dev/api/file/wx.getFileSystemManager.html)（1.9.9 起）、[wx.chooseMessageFile](https://developers.weixin.qq.com/miniprogram/dev/api/media/image/wx.chooseMessageFile.html)（2.5.0 起，按扩展名筛选需 2.6.0）和 [wx.shareFileMessage](https://developers.weixin.qq.com/miniprogram/dev/api/share/wx.shareFileMessage.html)（2.16.1 起，必须由用户点击触发）。

备份中的 `moving` 对象与将来的服务器搬家数据按下面的关系保存：

- `scenes` 对应搬家场景（服务器 `scenes`）。
- `entries` 对应场景物品（服务器 `scene_items`），名称、原名、规格、房间、数量、单位、取舍、装箱、拆箱、损坏去向等快照字段一并保留。
- `boxes` 对应箱子（服务器 `boxes`）。
- `queue` 是尚未完成本机提交的有序操作，恢复后仍会按顺序执行，不会因为备份而丢失。
- `merges` 是仅用于本机显示的合并确认记录，不会删除原物品记录。

本版本只提供本机模式的导出和恢复，不会把备份上传服务器，也不会自动登录。后续服务器版可以读取上述稳定字段并按服务器版本规则生成场景、场景物品和箱子；导入前仍应显示预览并由用户确认。
