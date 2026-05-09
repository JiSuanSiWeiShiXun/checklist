# 微信小程序清单工具

## What This Is

一个纯前端的微信小程序清单工具，支持微信登录、创建分层清单、逐一勾选确认。用户场景包括买菜清单（记下要买的菜，到市场后逐一勾选）和搬家清点（日常记录重要设备，搬家时核对防止错漏）。

## Core Value

让用户快速创建和管理分层清单，在需要时逐一确认，防止遗漏。

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] 微信原生授权登录
- [ ] 创建、编辑、删除清单（标题+可选描述）
- [ ] 清单内项目可任意嵌套分组，支持折叠/展开
- [ ] 用户自定义分类标签，新建清单默认放入「默认分类」
- [ ] 搜索清单标题和清单内项目内容
- [ ] 按修改时间排序，支持手动拖拽调整 + 多个置顶
- [ ] CSV 导出/导入（用户可导出重要清单备份到手机文件系统）
- [ ] 纯前端，数据存储在微信本地缓存（wx.setStorage）

### Out of Scope

- 后端服务/数据库 — 用户希望纯前端方案，通过 CSV 导出/导入解决长期备份
- 家庭共享清单 — 个人使用场景，不需要多人协作
- 云同步 — 增加复杂度，当前版本不考虑
- 清单模板 — 基础功能完成后再考虑

## Context

- 技术栈：微信小程序（纯前端）
- 存储：wx.setStorage（本地存储，10MB 上限）
- 长期备份：用户手动导出 CSV 到手机文件系统（wx.saveFileToDisk）
- 目标用户：个人用户，日常清单管理（买菜、搬家等）

## Constraints

- **Tech stack**: 纯微信小程序前端，不依赖后端服务
- **Budget**: 零成本运营，不产生云服务费用
- **Storage**: 10MB 本地存储上限，对纯文本清单足够
- **Offline**: 必须支持离线使用

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| 本地存储 vs 云开发 | 零成本 + 离线可用 + 开发简单，CSV 导出解决长期备份 | ✓ 选择本地存储 |
| CSV 导出/导入 | 用户自己权衡哪些清单需要备份，不占用微信存储空间 | ✓ 采用 |
| 分类管理 | 用户自定义分类，非系统预设，更灵活 | ✓ 采用 |
| 排序方式 | 默认按修改时间，支持拖拽 + 多个置顶 | ✓ 采用 |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---

*Last updated: 2026-05-09 — Milestone v1.2 Qingdan Design System 替换*

## Current Milestone: v1.2 纸与像素 — Qingdan Design System 替换

**Goal:** 将现有 TDesign/web 风格 UI 完整替换为"清单 Qingdan"设计系统的纸与像素风格

**Target features:**
- 全局设计 tokens（奶油色 `#F8F4EC`、赤陶色 `#D6492A`、暖墨色系、圆角 12px/24rpx、柔和阴影）
- Lucide SVG 图标系统（25 个 1.5px monoline 图标）替代 emoji
- 首页、详情页、登录页、我的页视觉重设计
- 自定义 Checkbox 组件（赤陶色 fill，3 态：未勾选/已勾选/部分勾选）
- 微文案替换为 Qīngdān voice（冷静、无 emoji、中文优先）
- **不改变**业务逻辑（数据模型、CSV 导入导出、分类管理、搜索、拖拽排序）
