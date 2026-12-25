---
status: complete
---
# PR12 真实模拟器复核

旧左滑图的生成记录在前一工人的 Orca 对话中：确认图和撤销图直接来自网页示意图 qd-del-a.png 和 qd-del-b.png，左滑图在后者上用 PIL 覆盖了局部区域。旧分享图的生成记录在可读取的对话及续页中查不到，来源未确认。旧工人的两组图片已删除，主人提供的示意图保留。

清单行改用普通 view 和水平 transform，行高由内容撑开。删除区宽 80px，关闭时不渲染，横滑方向锁定后更新位移并将更新间隔限制为 32ms。勾选、折叠、添加和长按沿用原事件。模拟器还发现只读好友页出现添加按钮和分组方框、长发送者昵称挤掉导航栏结尾，已按原分享规格修正。

## 微信开发者工具实际验证

- 使用 iPhone 12/13 Pro 模拟器和本地虚构数据，通过 miniprogram-automator 截图原始画面。分享请求和好友获取均使用本地 mock；预览为实际运行时生成的卡片图片，通过 wx.previewImage 打开。
- 触摸输入验证单件和分组左滑。通过 automator CDP 的 WXML tap 事件点击删除、撤销，行序列从 g1/i1/i2/i3 变为 g1/i1/i2，再恢复为 g1/i1/i2/i3。坐标 tap 在此模拟器自动化接口未触发该控件，改用 WXML 节点事件，未直接调用页面删除或撤销方法。
- 勾选、展开折叠、添加定位、长按编辑均通过 WXML 节点事件验证；添加中的黄色行滑开后保持背景，点另一行勾选同时收回删除按钮。26 行列表用斜向上触摸滚动约 358px，所有 swipeX 仍为 0。
- 真实截图使用 qd112-real- 前缀：del-full、del-swipe、del-group-swipe、del-confirm、del-undo、del-adding、del-adding-swipe，card-panel、card-preview、card-friend、card-friend-long-name（均为 PNG）；好友页包含多分组、长标题和物品名、备注、短列表以及空昵称和超长昵称。

## 常规检查

- npm test（9 个套件）、npm run test:microcopy、server 下 go test ./...、go vet ./cloud、PowerShell 7 的 cloud/check.ps1 全通过。
- 现有单元测试覆盖空组、嵌套计数、撤销与并发/同步写入、分享投影、昵称和旧客户端等边界。未实机验证微信原生手势、系统昵称授权审核、好友选择发送、正式服务上的跨端同步；本次不操作服务器和发布流程。
- git diff --check 通过，gitleaks dir --redact 扫描无泄漏。
