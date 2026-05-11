# 清单 — WeChat Mini Program UI Kit

A pixel-recreation of the Qīngdān checklist mini-program. Click-thru prototype showing the 4 core screens.

## Screens (interactive)

1. **Home** — list of lists; pinned + recent sections; category filter pills; search; FAB to create. Long-press the `···` to open the action sheet.
2. **List Detail** — checkbox rows, nested groups (`客厅 > 家电`), collapse/expand, progress hairline. FAB to add an item.
3. **Action Sheet** — pin/unpin, move category, rename, export CSV, delete. Bottom sheet pattern.
4. **Settings** — avatar + nickname, storage usage, CSV import/export entry points, version, sign out.
5. **Login** — single WeChat OAuth button (toggle from Settings → Sign out).

## Files

- `index.html` — entry. Renders the phone shell and mounts the app.
- `data.js` — sample lists/categories/user (plain JS).
- `icons.jsx` — Lucide SVG icon library, `<Icon name=... />`.
- `components.jsx` — primitives: `MPHeader`, `Checkbox`, `PrimaryButton`, `FAB`, `CategoryChip`, `PinBadge`, `SearchBar`, `ActionSheet`, `Toast`, `Avatar`. All use the `C.*` color tokens mirrored from `colors_and_type.css`.
- `screens.jsx` — `LoginScreen`, `HomeScreen`, `ListDetailScreen`, `SettingsScreen`, plus `Section`, `ListSummaryRow`, `GroupCard`, `SubgroupBlock`, `ItemRow`, `EmptyState`.
- `app.jsx` — top-level `App`: state, screen routing, mutation helpers (toggle item, toggle group, pin, delete, add).

## What's faked

- WeChat OAuth — tap the button, you're "logged in".
- CSV export/import — toast confirmation only.
- Drag-reorder — visual handle present, no DnD wiring.
- Category management screen — entry point only.

These are deliberate. The kit's job is visual fidelity + interaction feel, not production logic.

## Deviations from the platform

- Mini-program nav-bar capsule (`···` + `○`) rendered statically. In the real platform the right glyph is the close button.
- The status bar above the chrome is a generic iOS status bar (the kit isn't trying to mimic Android).
