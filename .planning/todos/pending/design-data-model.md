---
name: design-data-model
description: 设计清单的数据结构模型
type: todo
date: 2026-04-23
priority: P1
---

# Todo: 设计清单数据结构

## 任务描述

定义清单、分类、项目的数据模型，为后续 phase 做准备。

需要设计的数据结构：
- Category（分类）
- List（清单）
- Group（分组/嵌套容器）
- Item（项目/todo item）

## 考虑要点

- 分层嵌套结构如何表示？（如：客厅 > 家电 > 电视机）
- 勾选状态如何存储？
- 排序信息如何存储？
- 置顶标记如何存储？
- 创建/修改时间如何记录？
- CSV 导出的数据格式如何设计？

## 输出

产出数据结构设计文档或 JSON Schema 定义。