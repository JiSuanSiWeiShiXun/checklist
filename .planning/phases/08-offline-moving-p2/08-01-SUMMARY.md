---
phase: 08-offline-moving-p2
plan: 01
status: complete
---
小程序读写统一经 utils/store.js，保留旧 key 和树 ID，按 general 读取，提供一次性原始备份。打包忽略服务和开发资料。修正基线 1725259 明确变更的清空搜索测试期望；npm test 全部 6 套与 test:microcopy 通过。
