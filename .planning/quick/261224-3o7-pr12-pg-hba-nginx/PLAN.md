# PR12 部署脚本修复与本机演练

## 目标
修复 qingdan-cloud 部署文件的 pg_hba 安全校验、nginx 目标站点选择、cron 加密备份环境和重复安装幂等性，恢复变量命名，集中线上文件布局，并用一次性本机容器验证安装、隔离、重启、nginx 撤回和备份恢复。

## 步骤
1. 检查现有脚本、Hubu 参考脚本和 Go 配置，修复部署文件及说明。
2. 运行 shell 语法检查、Go 测试、diff 检查和密钥扫描。
3. 通过本机 Docker 一次性环境演练 PostgreSQL 顺序初始化、TCP 权限隔离、重复安装和重启恢复。
4. 演练三站点 nginx 只改 youling.org.cn 并完全撤回，演练 cron GPG 成功及失败日志。
5. 写中文报告到指定临时路径，清理容器，提交并推送 PR #12 分支。

## 验收
- pg_hba 临时检查、reload、错误计数和失败回滚均实现。
- nginx 找不到或多于一个目标 HTTPS server 时停止。
- cron 使用 /opt/hubu/backup.env 的 GNUPGHOME、BACKUP_RECIPIENT，并在 03:25 记录失败。
- /opt/qingdan 单目录布局，AppSecret 使用 QINGDAN_WX_SECRET，重复安装不轮换数据库密码。
- 本机输出关键行写入报告，线上未连接，微信未上传。
