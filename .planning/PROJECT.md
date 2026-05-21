# 微信小程序清单工具

## What This Is

一个纯前端的微信小程序清单工具，支持微信登录、创建分层清单、逐一勾选确认。用户场景包括买菜清单（记下要买的菜，到市场后逐一勾选）和搬家清点（日常记录重要设备，搬家时核对防止错漏）。

## Core Value

让用户快速创建和管理分层清单，在需要时逐一确认，防止遗漏。

## Requirements

### Validated

- ✓ 微信原生授权登录 — v1.2 (chooseAvatar + nickname flow)
- ✓ 创建、编辑、删除清单（标题+可选描述） — v1.2
- ✓ 清单内项目可任意嵌套分组，支持折叠/展开 — v1.2 (recursive tree component)
- ✓ 用户自定义分类标签，新建清单默认放入「默认分类」 — v1.2
- ✓ 搜索清单标题和清单内项目内容 — v1.2 (recursive search utility)
- ✓ 按修改时间排序，支持手动拖拽调整 + 多个置顶 — v1.2
- ✓ CSV 导出/导入（用户可导出重要清单备份到手机文件系统） — v1.2
- ✓ 纯前端，数据存储在微信本地缓存（wx.setStorage） — v1.2
- ✓ Qingdan Design System UI tokens (cream paper + terracotta accent) — v1.2
- ✓ Lucide SVG icons replacing all emoji — v1.2
- ✓ Show/hide completed checklists toggle — v1.2
- ✓ Bulk check-all/reset-all actions — v1.2
- ✓ iOS CSV export fallback via openDocument — v1.2

### Active

(None — all v1.2 requirements shipped)

### Out of Scope

- 后端服务/数据库 — 用户希望纯前端方案，通过 CSV 导出/导入解决长期备份
- 家庭共享清单 — 个人使用场景，不需要多人协作
- 云同步 — 增加复杂度，当前版本不考虑
- 清单模板 — 基础功能完成后再考虑

## Context

- **技术栈**: 微信小程序（纯前端）+ Lucide SVG icons + Qingdan Design System tokens
- **存储**: wx.setStorage（本地存储，10MB 上限）
- **长期备份**: 用户手动导出 CSV 到手机文件系统（wx.saveFileToDisk / wx.openDocument iOS fallback）
- **目标用户**: 个人用户，日常清单管理（买菜、搬家等）
- **代码规模**: 47 文件，~5430 LOC (JS/WXML/WXSS)
- **Git history**: 74 commits, started 2026-02-12, last activity 2026-05-21

## Constraints

- **Tech stack**: 纯微信小程序前端，不依赖后端服务
- **Budget**: 零成本运营，不产生云服务费用
- **Storage**: 10MB 本地存储上限，对纯文本清单足够
- **Offline**: 必须支持离线使用

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| 本地存储 vs 云开发 | 零成本 + 离线可用 + 开发简单，CSV 导出解决长期备份 | ✓ Good |
| CSV 导出/导入 | 用户自己权衡哪些清单需要备份，不占用微信存储空间 | ✓ Good |
| 分类管理 | 用户自定义分类，非系统预设，更灵活 | ✓ Good |
| 排序方式 | 默认按修改时间，支持拖拽 + 多个置顶 | ✓ Good |
| TDesign Miniprogram | 快速启动，组件库现成可用 | ✓ Good |
| Recursive tree component | WXML 不支持递归模板，用自引用组件实现嵌套 | ✓ Good |
| Qingdan Design System | 奶油色 + 赤陶色视觉风格，脱离 TDesign/web 风格 | ✓ Good |
| Lucide SVG icons | 1.5px monoline 风格一致，替换所有 emoji | ✓ Good |
| iOS CSV export fallback | wx.saveFileToDisk 不支持 iOS，用 openDocument 替代 | ✓ Good |

---
*Last updated: 2026-05-21 after v1.2 milestone*