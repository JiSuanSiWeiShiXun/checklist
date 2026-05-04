# Phase 02: Core Checklist - Context

**Gathered:** 2026-05-05 (power mode)
**Status:** Ready for planning

<domain>
## Phase Boundary

实现清单的 CRUD（创建、编辑、删除）和分层项目结构（嵌套分组、勾选/取消、折叠/展开）。用户可以在首页创建清单、点击卡片进入详情页、在详情页中添加/删除/勾选嵌套项目。

不包含：分类管理（Phase 3）、搜索（Phase 3）、排序置顶（Phase 3）、CSV 导出导入（Phase 4）。

</domain>

<decisions>
## Implementation Decisions

### 数据存储
- **D-01:** 清单数据使用统一数组存储，key 为 `checklists`，值为数组 `[{id, title, description, items, createdAt, updatedAt}]`。一次 I/O，简单可靠。
- **D-02:** 清单 ID 使用 UUID（手写轻量实现），避免时间戳冲突。
- **D-03:** 嵌套分组使用树形结构（`items.children[]` 递归）。3-4 层深度可控，WXML 支持递归模板。Phase 3 拖拽排序时再考虑扁平化方案。

### 清单 UI 与交互
- **D-04:** 创建清单使用弹窗表单（t-dialog），输入标题和可选描述。轻量快捷，不需跳转页面。
- **D-05:** 清单详情页使用 `wx.navigateTo` 全屏独立页面（`/pages/detail`），带导航栏返回按钮。这是行业最佳实践（Todoist、Apple Reminders、Microsoft To Do 均如此），NN/G 推荐全屏用于需要专注的复杂交互。
- **D-06:** 首页清单卡片显示：标题 + TDesign 进度条 + 分类标签（Phase 3 预留位置）+ 最后修改时间。
- **D-07:** 清单内项目使用 `t-cell` + `t-checkbox` 渲染，通过 `padding-left` 缩进表示层级。TDesign 自带样式一致性，`t-checkbox` 支持 indeterminate（三态勾选）。

### 交互行为
- **D-08:** 叶子节点：点击整行切换勾选（Fitts 定律，NN/G 和 Material Design 3 推荐）。父节点：点击标题区域展开/折叠分组，checkbox 显示三态（全勾/全不勾/部分勾选）。
- **D-09:** 添加项目使用底部固定输入框（始终可见）。删除项目使用长按弹出确认菜单（简单实现，Phase 3 可升级为左滑删除 `t-swipe-cell`）。
- **D-10:** 折叠/展开分组：点击分组标题前的箭头图标触发。符合 Accordion 标准模式。
- **D-11:** 删除清单使用 `wx.showModal` 弹窗确认，防止误操作。

### 空状态与边界情况
- **D-12:** 清单内无项目时：显示友好空状态（"还没有项目，点击下方 + 添加"）+ 底部输入框引导操作。
- **D-13:** 全部完成时：进度条变满（100%），显示 "全部完成" 文字提示。

### 架构
- **D-14:** 各页面直接使用 `wx.setStorageSync` / `wx.getStorageSync` 操作清单数据。Phase 2 规模小，不需要独立工具模块。后续如发现复用需求增加再提取。

### Claude's Discretion
- 进度条颜色、动画细节
- UUID 具体实现方式
- 空状态图标/插画样式

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Phase requirements
- `.planning/REQUIREMENTS.md` — FR-002（清单管理）、FR-003（分层结构）
- `.planning/ROADMAP.md` — Phase 2 section: goal, success criteria, 3 plans

### Phase 1 context (upstream dependencies)
- `.planning/phases/01-setup-auth/01-CONTEXT.md` — app.js globalData contract, loginReady Promise
- `.planning/phases/01-setup-auth/01-RESEARCH.md` — TDesign component usage patterns, storage contract

### No external specs
No external specs — requirements are fully captured in decisions above

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **app.js globalData**: `userInfo` pattern established — checklist data can follow same `wx.setStorageSync('checklists', [...])` contract
- **pages/index/index.js**: existing `onCreateChecklist()` handler (currently shows "即将上线" toast) — replace with dialog open logic
- **pages/index/index.wxml**: existing empty state, FAB button, category tabs area — add checklist card list between category tabs and empty state
- **TDesign components**: already registered (t-button, t-icon, t-navbar, t-search, t-cell) — need to add t-dialog, t-checkbox, t-input, t-linear-progress

### Established Patterns
- Page lifecycle: `async onLoad()` with `await getApp().loginReady` — all new pages follow this
- Storage: `wx.setStorageSync('userInfo', {...})` — checklist uses same pattern with `'checklists'` key
- Styling: TDesign blue `#0052d9` accent, `#f5f5f5` background, rpx units

### Integration Points
- Index page FAB → opens create dialog → adds to `checklists` array → renders card list
- Index page checklist card → `wx.navigateTo` to `/pages/detail?id=xxx`
- Detail page → reads full checklist from `checklists` array → renders tree → writes back on save

</code_context>

<specifics>
## Specific Ideas

- 用户偏好全屏详情页带导航栏返回按钮（用户原话："有导航栏，然后覆盖整个页面，可以返回上级菜单的按钮保留"）
- 清单卡片显示分类标签为 Phase 3 预留，Phase 2 显示固定文本或占位

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 02-core-checklist*
*Context gathered: 2026-05-05*
