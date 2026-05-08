---
phase: 04-data-portability
source: 04-QUESTIONS.json (8 questions, all answered)
generated: "2026-05-07"
style: Minimalism (极简主义)
---

# Phase 4: Data Portability — Context & Decisions

## Visual Style

**极简主义 (Minimalism)** — 延续 Phase 3 的极简风格。导出/导入入口保持简洁，不增加多余装饰。

## CSV 导出

### Q-01: 编码格式
**Decision: 纯 UTF-8（无 BOM）**

标准 UTF-8 编码，符合 CSV 规范。不写入 BOM。

### Q-02: 层级结构编码
**Decision: 缩进列（缩进深度）**

增加 indent 列，根项目为 0，一级子项为 1，以此类推。导入时根据缩进值重建父子关系。人类可读，解析简单。

### Q-03: 导出入口
**Decision: 两者都加**

首页长按菜单和详情页菜单都加导出入口。用户可以从两个位置触发导出。

### Q-04: 导出字段范围
**Decision: 全量导出（含元数据）**

导出所有字段（id、createdAt、updatedAt、categoryId、pinned 等）。适合完整备份/恢复。

## CSV 导入

### Q-05: 导入触发
**Decision: 「我的」页面加导入按钮**

在「我的」页面添加「导入 CSV」按钮，点击后调用 wx.chooseMessageFile 选择 CSV 文件。

### Q-06: 导入冲突处理
**Decision: 始终创建新清单 + 重名后缀**

不论是否重名，都创建新清单。检测到同名时自动添加后缀（如「买菜清单 (1)」）。不弹窗询问，保持简洁。

### Q-07: 导入层级重建
**Decision: 与导出方式一致**

使用缩进列解析器重建嵌套的 items.children[] 树。导出和导入使用相同的编码/解析方案。

## CSV 格式

### Q-08: 列定义
**Decision: 清单元数据行 + 项目行**

CSV 结构：列头为 type, indent, title, checked, ...（元数据列）。清单元数据作为特殊标记行（type=checklist_title, type=checklist_desc），项目行 type=item。

## Technical Context

### Existing Data Model
```javascript
// Checklist (from wx.setStorageSync('checklists'))
{
  id: string,           // UUID
  title: string,
  description: string,
  items: Array<{        // Nested tree
    id: string,
    title: string,
    checked: boolean,
    children: [...],    // Recursive
    collapsed: boolean,
    indeterminate: boolean
  }>,
  createdAt: number,
  updatedAt: number,
  categoryId: string,
  pinned: boolean
}

// Category (from wx.setStorageSync('categories'))
{
  id: string,
  name: string,
  createdAt: number
}
```

### Key Constraints
- Pure UTF-8 (no BOM) encoding
- WeChat Mini Program has no native file picker — use `wx.chooseMessageFile`
- Export via `wx.saveFileToDisk` for system save dialog
- CSV must handle Chinese characters correctly
- Max 10MB local storage limit

### Reusable Assets
- `utils/uuid.js` — `generateUUID()` for new checklist creation on import
- `pages/detail/detail.js` — has checklist data, will add export button
- `pages/index/index.wxml` — long-press menu, will add export option
- `pages/mine/mine.js` — will add import button (page exists at `pages/mine/`)
