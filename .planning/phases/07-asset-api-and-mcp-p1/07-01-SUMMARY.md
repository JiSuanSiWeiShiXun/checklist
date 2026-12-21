---
phase: 07-asset-api-and-mcp-p1
plan: 01
status: complete
---
P1：独立 Compose、PG17/goose/sqlc、PAT、数据隔离、REST、21 个工具及提示/资源，操作说明见 server/README.md。没有触及身份平台、生产或远端。所有者从已验证 PAT 传入，用户按 sub 创建。使用本地 Go 工具链先构建 Linux 二进制再打 scratch 镜像，降低 Docker 对外网的依赖。
