# Cross-AI Plan Review — Phase 5: 纸与像素 UI Redesign

## Reviewer: Claude Code (this session — self-review)

### Summary
5 plans covering design tokens (05-01), home page (05-02), detail page + tree-item (05-03), login/mine/category-manage (05-04), and microcopy audit (05-05). Plans are well-structured with specific hex values, SVG file paths, and exact microcopy strings. Wave ordering is logical.

### Strengths
- Specific hex color values and CSS token names in every action
- Exact SVG file names (chevron-left.svg, plus.svg, etc.) in wxml replacements
- Line-number references for current files
- TDD applied appropriately to microcopy audit tasks (toast/modal string replacement)
- Acceptance criteria are grep-verifiable
- Must_haves truth statements are observable

### Concerns

**MEDIUM: Task count exceeds recommended threshold**
- 05-03 has 5 tasks (threshold is 4), 05-04 has 6, 05-05 has 6
- Risk: executor context exhaustion on larger plans
- Mitigation: acceptable for this phase since tasks are focused (all visual-only)

**MEDIUM: HOME-07 requirement (search pill shape) not explicitly tasked**
- Plan 05-02 frontmatter declares HOME-07 but no task action specifically targets search bar pill styling
- Should be added to Task 1 (wxss) or as a separate task

**LOW: TDesign npm dependency removal not explicitly planned**
- Plans replace t-button/t-cell in wxml/js but no task runs `npm uninstall tdesign-miniprogram` or removes from package.json
- 05-05 Task 6 verifies removal but doesn't specify the uninstall step

**LOW: TabBar PNG generation approach underspecified**
- 05-01 Task 4 says 'Use SVG-to-PNG conversion' or 'create placeholder PNGs' — not a concrete instruction
- Should specify exact tool (e.g., `convert` from ImageMagick) or provide inline SVG with colored paths

**LOW: WeChat MP SVG loading caveat**
- WeChat Mini Program may not support all SVG features. Plans use `<image src="/static/icons/*.svg">` which is correct, but some SVGs with complex gradients/filters won't render
- All Lucide icons are simple strokes so this should be fine, but worth noting

### Suggestions
1. Add explicit search bar pill styling task to 05-02 (HOME-07)
2. Make 05-01 Task 4 concrete: provide colored SVG templates or use a specific tool
3. Add `npm uninstall tdesign-miniprogram` to 05-05 Task 6
4. Consider splitting 05-04 into login+mine (05-04a) and category-manage (05-04b) if executor context is tight

### Risk Assessment: LOW
Plans are well-structured with concrete actions. Remaining gaps are minor and fixable during execution. No blockers to proceeding.
