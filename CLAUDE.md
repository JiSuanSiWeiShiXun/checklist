<!-- GSD:project-start source:PROJECT.md -->
## Project

**微信小程序清单工具**

Qingdan 是离线优先的微信分层清单与个人物品库。小程序和 AI 共用搬家场景，依次取舍、打包、拆箱核对；保留通用清单。

**Core Value:** 让用户快速创建和管理分层清单，在需要时逐一确认，防止遗漏。

### Constraints

- **Tech stack**: 原生微信小程序 + 独立 Go / PostgreSQL 17 服务，REST 和 MCP 共用业务规则
- **Budget**: 为跨端同步及 AI 录入，主人已解除纯前端和零成本硬约束；本期仅本机，不采购或部署
- **Storage**: 10MB 本地存储上限，对纯文本清单足够
- **Offline**: 必须支持离线使用
<!-- GSD:project-end -->

<!-- GSD:stack-start source:STACK.md -->
## Technology Stack

Technology stack not yet documented. Will populate after codebase mapping or first phase.
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, or `.github/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->



<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
