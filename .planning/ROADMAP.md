# Roadmap: 微信小程序清单工具

## Milestones

- ✅ **v1.2 纸与像素** — Phases 1-6 (shipped 2026-05-21)
- [x] **v2.0 物品资产清单** — Phases 7–8（PR #1 于 2026-12-21 合入 master，本机联调通过，未部署）

## Phases

<details>
<summary>✅ v1.2 纸与像素 (Phases 1-6) — SHIPPED 2026-05-21</summary>

- [x] Phase 1: Setup + Auth (2/2 plans) — completed 2026-05-04
- [x] Phase 2: Core Checklist (3/3 plans) — completed 2026-05-05
- [x] Phase 3: Organization (3/3 plans) — completed 2026-05-07
- [x] Phase 4: Data Portability (2/2 plans) — completed 2026-05-07
- [x] Phase 5: 纸与像素 UI Redesign (5/5 plans) — completed 2026-05-11
- [x] Phase 5.1: iOS CSV Export Fix (1/1 plan) — completed 2026-05-21
- [x] Phase 6: Checklist Visibility + Bulk Actions (1/1 plan) — completed 2026-05-21

详见 [v1.2 路线图](milestones/v1.2-ROADMAP.md)、[需求](milestones/v1.2-REQUIREMENTS.md) 和 [复盘](RETROSPECTIVE.md)。

</details>

### v2.0 物品资产清单

为 AI 录入与跨端同步引入本机后端，保留离线优先。先完成 7，再完成 8，开发者工具交互与真机验收待完成。

- [x] **Phase 7: Asset API and MCP (P1)** — [本机后端验收](phases/07-asset-api-and-mcp-p1/07-VERIFICATION.md)
- [x] **Phase 8: Offline moving (P2)** — [小程序验收](phases/08-offline-moving-p2/08-VERIFICATION.md)

## Phase Details

### Phase 7: Asset API and MCP (P1)
**Goal:** 独立 Go、PG17、sqlc、goose、PAT、REST、Streamable HTTP MCP，除照片和身份平台外覆盖资产、场景、REST 和 AI 工具（见私有方案文档）。
**Success Criteria:** Compose 实跑；真实 PG 两账号隔离反例、审计、确认预览和三阶段端到端通过。

### Phase 8: Offline moving (P2)
**Depends on:** Phase 7
**Goal:** 本地仓储、保留 general、迁移、三阶段按箱勾选与离线重放。
**Success Criteria:** Node 回归及离线重放测试、与 P1 联调通过。

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Setup + Auth | v1.2 | 2/2 | Complete | 2026-05-04 |
| 2. Core Checklist | v1.2 | 3/3 | Complete | 2026-05-05 |
| 3. Organization | v1.2 | 3/3 | Complete | 2026-05-07 |
| 4. Data Portability | v1.2 | 2/2 | Complete | 2026-05-07 |
| 5. 纸与像素 UI Redesign | v1.2 | 5/5 | Complete | 2026-05-11 |
| 5.1. iOS CSV Export Fix | v1.2 | 1/1 | Complete | 2026-05-21 |
| 6. Visibility + Bulk Actions | v1.2 | 1/1 | Complete | 2026-05-21 |
| 7. Asset API and MCP | v2.0 | 1/1 | Complete | 2026-12-21 |
| 8. Offline moving | v2.0 | 2/2 | Complete | 2026-12-21 |
