---
status: passed
---
2026-12-21：go vet ./... 通过；./local.ps1 -Test 在临时 PG17 通过 5 组测试（RLS 原始 SQL 及跨账号 API/MCP/游标、撤销过期 PAT、三阶段与回写预览撤销、导入重放与冲突、工具 schema）。./local.ps1 启动独立 Compose，真实 127.0.0.1:18771 GET me、MCP initialize 得 qingdan-api 1.0.0，撤销后返回 401。未替用户改客户端配置，也未进行公网测试。仅本地验证。
