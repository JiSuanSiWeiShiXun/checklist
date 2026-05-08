---
created: 2026-05-09T15:30:00Z
title: 修复详情页右上角编辑导出按钮被微信菜单按钮遮挡问题
area: ui
files:
  - pages/detail/detail.wxml:1-16
  - pages/detail/detail.wxss
---

## Problem

详情页面自定义导航栏的"编辑"和"导出"按钮被微信小程序右上角的菜单和退出按钮（胶囊按钮）遮挡。这不仅仅是刘海屏安全区域的问题，而是微信胶囊按钮占据了右上角空间，自定义header需要为右侧留出足够间距。

用户反馈当前"编辑"和"导出"按钮的样式也过于简陋，需要重新设计。

影响页面：
- pages/detail/detail — 主要问题，自定义导航栏+编辑/导出按钮被遮挡
- pages/index/index — 已有搜索和编辑按钮在header中，也可能受影响

## Solution

1. 使用 `wx.getMenuButtonBoundingClientRect()` 获取微信胶囊按钮的位置和尺寸
2. 为自定义header右侧预留胶囊按钮的占位空间（胶囊按钮右边距 + 宽度 + 安全间距）
3. 重新设计编辑/导出按钮的视觉样式，使其更精致简洁
