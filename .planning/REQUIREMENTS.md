---
name: core-features
description: 微信小程序清单工具的核心功能需求
type: requirement
date: 2026-04-23
---

# REQ-001: 微信小程序清单工具核心功能

## 功能概述

一个纯前端的微信小程序清单工具，用于：
- 买菜清单（记下要买的菜，到市场后逐一勾选）
- 搬家清点（日常记录重要设备，搬家时核对）

## 功能列表

### FR-001: 微信登录
- 支持微信原生授权登录
- 获取用户昵称、头像用于显示

### FR-002: 清单管理
- 创建新清单（标题、可选描述）
- 编辑清单内容
- 删除清单

### FR-003: 清单内容 - 分层结构
- 清单内支持添加项目（todo item）
- 项目支持勾选/取消勾选
- 支持任意嵌套的分组（如：客厅 > 家电 > 电视机）
- 支持折叠/展开分组

### FR-004: 分类管理
- 用户自定义分类标签
- 新建清单默认放入「默认分类」
- 清单可移动到其他分类

### FR-005: 搜索
- 支持搜索清单标题
- 支持搜索清单内项目内容

### FR-006: 排序与置顶
- 默认按最近修改时间排序
- 支持手动拖拽调整顺序
- 支持多个清单置顶，置顶清单显示在最上方
- 置顶清单有明显的置顶标识

### FR-007: CSV 导出
- 支持导出单个清单为 CSV 文件
- 通过 wx.saveFileToDisk 调用系统保存对话框
- 用户可选择保存到手机文件系统或其他 App

### FR-008: CSV 导入
- 支持导入 CSV 文件恢复清单
- 解析 CSV 内容并创建新清单或追加项目

## 数据存储

- 运行时数据：wx.setStorage（本地存储）
- 容量上限：10MB / 小程序 / 用户
- 长期备份：用户手动导出 CSV 到手机文件系统

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FR-001: 微信登录 | Phase 1 | Pending |
| FR-002: 清单管理 | Phase 2 | Pending |
| FR-003: 清单内容 - 分层结构 | Phase 2 | Pending |
| FR-004: 分类管理 | Phase 3 | Pending |
| FR-005: 搜索 | Phase 3 | Pending |
| FR-006: 排序与置顶 | Phase 3 | Pending |
| FR-007: CSV 导出 | Phase 4 | Pending |
| FR-008: CSV 导入 | Phase 4 | Complete |

**Coverage:** 8/8 v1 requirements mapped

---

# Milestone v1.2 Requirements: 纸与像素 — Qingdan Design System 替换

## UI-TOKENS — 设计系统基础设施
- [x] **TOKEN-01**: `app.wxss` 注入全部设计 tokens（颜色、字体、间距、圆角、阴影）为 CSS 自定义属性
- [x] **TOKEN-02**: 全局背景色替换为 `--paper #F8F4EC`，所有页面容器使用设计系统背景
- [x] **TOKEN-03**: `app.json` 更新 navBar/tabBar 颜色为设计系统色值
- [x] **TOKEN-04**: 全局字体栈设置为 `PingFang SC → Noto Sans SC → sans-serif`（中文）和 `Inter → sans-serif`（拉丁）

## ICONS — Lucide 图标系统
- [x] **ICON-01**: 复制全部 25 个 Lucide SVG 图标到 `static/icons/` 目录
- [x] **ICON-02**: 首页 emoji（🔍、📌、≡、+）替换为 Lucide SVG 图标
- [x] **ICON-03**: 详情页 emoji（返回箭头、编辑/导出文字旁的装饰、✓）替换为 Lucide SVG 图标
- [x] **ICON-04**: 空状态 emoji 替换为 SVG 图标（56px 居中）
- [ ] **ICON-05**: 登录页、我的页 emoji 替换为 Lucide SVG 图标

## HOME-PAGE — 首页视觉重设计
- [ ] **HOME-01**: 页面背景改为奶油色 `#F8F4EC`
- [ ] **HOME-02**: FAB 改为赤陶色 `#D6492A` 圆形按钮，暖色投影
- [ ] **HOME-03**: 分类标签改为胶囊 pill 样式（`border-radius: 999rpx`）
- [ ] **HOME-04**: 清单卡片重构：奶油色背景上的白色卡片 + `--hairline` 边框 + `--shadow-1`
- [ ] **HOME-05**: 卡片内部布局：12px 圆角图标块 + 标题 + 分类标签 + 时间 + 进度
- [ ] **HOME-06**: 置顶分区 section header 样式（小字 + `--ink-3` + 计数）
- [ ] **HOME-07**: 搜索栏改为药丸形状（pill search），paper-deep 背景

## DETAIL-PAGE — 详情页视觉重设计
- [x] **DETAIL-01**: MPHeader 风格导航栏（白色 + 滚动变奶油色半透明）
- [ ] **DETAIL-02**: 标题区块：大标题 + 进度文字（赤陶色数字）+ 3px 发丝进度条
- [x] **DETAIL-03**: 自定义 Checkbox 组件：22x22px、6px 圆角、赤陶色 fill、inset shadow
- [ ] **DETAIL-04**: 分组卡片：白色圆角卡片 + `--hairline` 边框，group header 用 `--surface-alt`
- [ ] **DETAIL-05**: 嵌套子组：缩进 + 上分隔线 + 折叠箭头
- [ ] **DETAIL-06**: 已勾选项目：`--done #7A8B6E` 删除线
- [x] **DETAIL-07**: 底部输入栏重构：搜索式 pill input，赤陶色 FAB 添加按钮
- [x] **DETAIL-08**: Modal/对话框改为设计系统风格（12px 圆角按钮、`--paper` 背景 input）

## LOGIN-PAGE — 登录页视觉重设计
- [ ] **LOGIN-01**: 移除渐变，使用纯奶油色背景
- [ ] **LOGIN-02**: 品牌 mark（88x88 圆角方块 + 勾）替代默认头像
- [ ] **LOGIN-03**: 标题 "清单" + 副标题 "把要做的事，列清楚。"
- [ ] **LOGIN-04**: 微信登录按钮改为 `#07C160` 绿色 + 微信图标
- [ ] **LOGIN-05**: 提示文案：小字 `--ink-3`，居中

## MINE-PAGE — 我的页视觉重设计
- [ ] **MINE-01**: 头像 + 昵称区块重构：Avatar 字母回退（彩色背景）
- [ ] **MINE-02**: 设置项重构：白色圆角卡片 + icon + label + chevron，52px 行高
- [ ] **MINE-03**: CSV 导入按钮改为 SecondaryButton 样式（白色背景 + hairline 边框）
- [ ] **MINE-04**: 退出登录按钮：`--danger` 红色文字 + hairline 边框

## MICROCOPY — 微文案替换
- [x] **COPY-01**: 空状态文案：首页 "还没有清单。点右下角加一个。" / 搜索 "没找到。换个词试试。"
- [x] **COPY-02**: 删除确认："删除这份清单？删除后无法恢复。"
- [x] **COPY-03**: 全部完成文案："全部完成"（不使用感叹号）
- [x] **COPY-04**: toast 消息："已保存到手机"、"已添加到清单"
- [x] **COPY-05**: 移除所有 UI chrome 中的 emoji（保留用户输入的内容中的 emoji）

## Future Requirements（本里程碑不处理）

## Out of Scope（明确排除）

- 后端服务/数据库 — 纯前端方案，通过 CSV 导出/导入解决长期备份
- 家庭共享清单 — 个人使用场景
- 云同步 — 增加复杂度，当前版本不考虑
- 清单模板 — 基础功能完成后再考虑
- 业务逻辑变更 — 数据模型、CSV 导入导出、分类管理、搜索、拖拽排序等功能保持不变

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| TOKEN-01 | Phase 5 | Complete |
| TOKEN-02 | Phase 5 | Complete |
| TOKEN-03 | Phase 5 | Complete |
| TOKEN-04 | Phase 5 | Complete |
| ICON-01 | Phase 5 | Complete |
| ICON-02 | Phase 5 | Complete |
| ICON-03 | Phase 5 | Complete |
| ICON-04 | Phase 5 | Complete |
| ICON-05 | Phase 5 | Pending |
| HOME-01 | Phase 5 | Pending |
| HOME-02 | Phase 5 | Pending |
| HOME-03 | Phase 5 | Pending |
| HOME-04 | Phase 5 | Pending |
| HOME-05 | Phase 5 | Pending |
| HOME-06 | Phase 5 | Pending |
| HOME-07 | Phase 5 | Pending |
| DETAIL-01 | Phase 5 | Complete |
| DETAIL-02 | Phase 5 | Pending |
| DETAIL-03 | Phase 5 | Complete |
| DETAIL-04 | Phase 5 | Pending |
| DETAIL-05 | Phase 5 | Pending |
| DETAIL-06 | Phase 5 | Pending |
| DETAIL-07 | Phase 5 | Complete |
| DETAIL-08 | Phase 5 | Complete |
| LOGIN-01 | Phase 5 | Pending |
| LOGIN-02 | Phase 5 | Pending |
| LOGIN-03 | Phase 5 | Pending |
| LOGIN-04 | Phase 5 | Pending |
| LOGIN-05 | Phase 5 | Pending |
| MINE-01 | Phase 5 | Pending |
| MINE-02 | Phase 5 | Pending |
| MINE-03 | Phase 5 | Pending |
| MINE-04 | Phase 5 | Pending |
| COPY-01 | Phase 5 | Pending |
| COPY-02 | Phase 5 | Pending |
| COPY-03 | Phase 5 | Pending |
| COPY-04 | Phase 5 | Pending |
| COPY-05 | Phase 5 | Pending |
