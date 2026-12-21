---
status: passed
---
2026-12-21，新基线本机验收：

- `npm test` 7 套通过，覆盖通用清单、仓储、Page 模拟、断网重启、重复请求与并发编辑、分账户缓存、令牌失效和冲突处理。`npm run test:microcopy` 通过。
- 所有已跟踪 JS 通过 `node --check`；使用 miniprogram-compiler 0.2.3 的 wcc / wcsc 编译 7 个 WXML、8 个 WXSS 通过。
- `server` 下 `go vet ./...`、`go test ./...`、`./local.ps1 -Test` 通过，真实临时 PG17 跑完 P1 五组集成用例。`./local.ps1` 启动本机服务，Node 模拟 wx 存储和网络接入真实 REST：离线重启、13 条操作顺序重放、两箱及异常报告、层级与分类迁移去重均通过。临时测试令牌已撤销。
- 未在微信开发者工具 GUI 或真机上操作；不验证微信登录、物品详情编辑、照片和公网接入。
