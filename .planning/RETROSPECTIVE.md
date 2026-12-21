# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.2 — 纸与像素 — Qingdan Design System 替换

**Shipped:** 2026-05-21
**Phases:** 7 | **Plans:** 17 | **Sessions:** ~15

### What Was Built
- WeChat Mini Program scaffold with login (chooseAvatar + nickname flow)
- Checklist CRUD with recursive tree component, nested items, 3-state checkboxes
- Custom category system, full-screen search overlay, drag reorder with pin/unpin
- CSV export/import with indent-based hierarchy encoding + iOS fallback
- Qingdan Design System tokens, Lucide icons, cream paper/terracotta accent UI
- Show/hide completed toggle, bulk check-all/reset actions

### What Worked
- Recursive tree-item component pattern for nested items (self-referencing JSON)
- CSV indent-based hierarchy encoding simple and reversible
- Global design tokens in app.wxss enabled consistent styling across all pages
- Decimal phase numbering (5.1, 6) cleanly handled urgent insertions without renumbering

### What Was Inefficient
- Some UI requirements (LOGIN, MINE pages) deferred mid-milestone without explicit tracking
- Phase 2 UAT deferred to Phase 3 completion, causing audit flags at milestone close
- Verification gaps for touch-based interactions required human testing late in milestone

### Patterns Established
- Decimal phase numbering for urgent insertions (5.1 iOS fix, 6 visibility toggle)
- Design tokens via CSS custom properties in app.wxss :root block
- SVG icons in static/icons/ with Lucide monoline style
- Overlay dialog pattern for category picker, create/edit dialogs

### Key Lessons
1. **Track deferred requirements explicitly** — Create a DEFERRED.md or update STATE.md when mid-milestone scope changes
2. **Run UAT earlier** — Complete UAT scenarios after each phase to avoid backlog at milestone close
3. **Human verification checkpoint** — Schedule real device testing early for touch-based interactions

### Cost Observations
- Model mix: ~60% sonnet, ~30% haiku, ~10% opus
- Sessions: ~15 (over 3 months)
- Notable: UI redesign phases (5-01 through 5-05) completed efficiently with parallel file modifications

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.2 | ~15 | 7 | Decimal phase numbering, design tokens pattern |

### Cumulative Quality

| Milestone | Tests | Coverage | Zero-Dep Additions |
|-----------|-------|----------|-------------------|
| v1.2 | UAT verified | Human-tested | TDesign removed, Lucide added |

### Top Lessons (Verified Across Milestones)

1. **Local storage + CSV backup works** — Zero-cost, offline-capable, user-controlled
2. **Recursive components for nested data** — Self-referencing JSON pattern reliable
3. **Design tokens centralize styling** — Single source of truth for colors, fonts, spacing