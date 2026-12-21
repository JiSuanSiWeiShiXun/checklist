# qingdan-api（本机试用）

在 `server/` 下运行，需要 Docker Desktop（Linux 容器，amd64）、Compose v2.24.4+、可用的 Go 1.26.8 工具链和 PowerShell。`local.ps1` 交叉编译静态 Go 二进制再构建镜像，不需在容器里下载依赖。Compose 仅映射 `127.0.0.1:18771`，独立 PG17 没有宿主机端口。首次由脚本在 `.secrets/` 生成独立随机凭据。新数据卷 `data_v2` 不会自动读取旧卷；**已有数据先备份和恢复演练，切勿用空库直接替换原服务**。独立运行模板及演练说明见 [RUNTIME.md](RUNTIME.md)。无照片、微信登录、统一登录或生产路由。

**试用数据边界**：正式环境从空库开始，不沿用 `337c75a` 之前的搬家试用数据或本机搬家缓存（即使标有 `format: 2`）。请用新试用账号开始，勿将旧队列同步至新库。此版 Compose 改用全新空卷 `data_v2`，不导入或删除原试用卷。更换数据卷后必须重新签发令牌。无论试用版本，所有没有 `format: 2` 标记的搬家缓存或队列都会停止同步，核对账号后点「重置旧版搬家缓存」并确认，再同步。重置仅移除所选账号的旧搬家缓存和未同步队列，不清除 `checklists`、`categories` 或迁移备份。不要清空微信存储。

```powershell
cd server
./local.ps1 -Test  # 在随机项目和临时卷跑 PG 集成测试，结束后只清理该测试项目
./local.ps1        # build + compose up -d；迁移服务运行 goose 后退出
# 正式个人数据请填本人已核实的 Keycloak sub（UUID），不要使用按应用划分的 subject。
$sub = [guid]::NewGuid().ToString()  # 仅测试账号！每个不同的 sub 都是独立账号
$env:QINGDAN_PAT = (docker compose run --rm --no-deps -T issuer issue $sub rest confirm 1h).Trim()
$headers = @{Authorization="Bearer $env:QINGDAN_PAT"}
$api = 'http://127.0.0.1:18771/qingdan/api/v1'
Invoke-RestMethod "$api/me" -Headers $headers
```

账户由本机容器命令管理，不对 HTTP 开放签发。`issue SUB rest|mcp read|write|confirm [有效期]` 只允许一个通道，权限依次为只读、读写、读写并可预览及确认。默认 30 天、最长 90 天，格式 `qd.SUB.TOKEN_ID.随机串`，只输出一次，库中只存摘要和元数据。`users.keycloak_sub` 与内部 owner UUID 一致，以后可直接用经校验的 sub 查询；尚不验证 OAuth。显示名/邮箱未登记时为空，以 sub 确认身份。给每个客户端单独签发；不要把 PAT 写入项目、命令历史、日志或截图。用完执行：

```powershell
$tokenID = $env:QINGDAN_PAT.Split('.')[2]
docker compose run --rm --no-deps -T issuer revoke $sub $tokenID
Remove-Item Env:QINGDAN_PAT
docker compose down  # 保留 qingdan_data_v2；不要带 -v
```

**安全与恢复边界**：账号隔离依赖服务正确设置每个事务的当前账号。FORCE RLS 能防止漏写过滤条件，但不能防住持有数据库运行凭据、可自行设置账号的人。请隔离数据库和各角色凭据。备份完成不等于已验证可恢复；需按 [恢复演练](RUNTIME.md) 实际恢复，核对权限、账号隔离和各表计数。

## 连到 AI 客户端

请为 AI 客户端单独签发 MCP 令牌，不能复用 REST 令牌。只需查询时选 `read`，一般录入选 `write`，确需推进等操作再选 `confirm`。重启终端后从密码管理器重新加载。Codex：

```powershell
$env:QINGDAN_MCP_PAT = (docker compose run --rm --no-deps -T issuer issue $sub mcp write 1h).Trim()
codex mcp add qingdan --url http://127.0.0.1:18771/qingdan/mcp --bearer-token-env-var QINGDAN_MCP_PAT
codex mcp list
```

Claude Code（支持环境变量展开的版本；PowerShell 单引号保留占位符）：

```powershell
claude mcp add --transport http --scope local qingdan http://127.0.0.1:18771/qingdan/mcp --header 'Authorization: Bearer ${QINGDAN_MCP_PAT}'
claude mcp get qingdan
```

先让客户端调用 `whoami`，再尝试：“录入电饭煲，位置旧家/厨房；建搬家场景，目的地新家，把电饭煲复制进去。”按场景查询 `get_scene`，重名会返回候选。服务使用官方 Go SDK 无会话 Streamable HTTP，提供 21 个工具、`moving_assistant` 和 `qingdan://scenes/{id}/report`。删除、推进、写回、撤销先 `dry_run:true`（回滚整个事务），核对预览并获得用户同意后用相同业务参数发送 `confirm:true` 及返回的 `preview_token`，不再传 `dry_run`。凭证与账号、PAT、通道、动作、参数和账号数据版本绑定，有效期 5 分钟；写操作、服务重启或超时后需重新预览。REST 的 DELETE、推进、写回同样适用。`undo_last` 按整次 MCP 操作撤销，遇到新修改或引用会拒绝。整箱 OK 只标记待核对项，不抹掉已报丢失/损坏。PAT 不适用于 Claude 网页版连接器。

## 小程序本机试用

1. 启动上面的 Compose 服务，用 MCP 或 REST 录入物品、创建 `move` 场景并复制物品进去。为小程序使用**相同的 `$sub`、单独的短期 PAT**（例如 `docker compose run --rm --no-deps -T issuer issue $sub rest confirm 1h`），注意不要录屏或共享终端；试用后按上文撤销该令牌。
2. 在本机微信开发者工具打开仓库根目录，开发配置 `urlCheck: false`。仅开发版模拟器使用回环 HTTP 地址；真机及体验、正式版必须在 `utils/api-config.js` 按环境预置 HTTPS 域名，未配置时仅离线使用。首页点「搬家」，或「我的 → 搬家与同步」，粘贴 PAT 连接，点「同步」拉取场景。
3. 点物品取舍，对不带走的物品可「标为已处理」。确认推进后输入或选择箱号再点物品装箱，也可选「随身带」。手输箱号去掉首尾空白后须非空且最多 24 个 UTF-16 码元，选已有箱号则原样使用。同一场景内箱号固定，删除或撤销建箱后也不能复用；要改号请新建箱子再把物品移过去。目标房间和备注仍可修改。「选此箱」只使用已有箱，若已删除，请按提示处理暂停的操作后重新选择。拆箱时逐件标记异常或整箱核对剩余物品；结束后请 AI 读取报告，预览并确认后再写回物品库。
4. 首次同步后可断网勾选。应用回前台或网络恢复时尝试重放队列；重启后仍可读写上次的本机缓存，但需重新输入 PAT 才能同步。主动断开会隐藏缓存，不会删除该账号的数据。离线也能进入下一阶段，联网后逐步核对服务器预览；若暂时取消，点固定提示继续确认。超限（413）的操作及依赖项会单独列出，不再自动重试，不影响其他操作同步。核对后点「撤回超限操作」，再按最新进度重做。多端冲突时队列暂停。先记下页面列出的本机操作，确认以服务器为准后，仅放弃所列操作，再按最新状态重新勾选。暂不处理或刷新失败，队列原样保留。
5. 旧清单仍可离线使用。仅在「搬家 → 账号 → 迁移本机通用清单」主动发起迁移。先核对完整目标账号、批次和标题，再确认上传该批快照为 `general`。本机按账号和批次备份；重试相同快照会复用同一批次，不读取旧的全局备份。后续编辑不会自动上传，主动迁移时若同一来源有变更或对应副本已删除，需另行预览、确认后另存副本。备份、按账号缓存和队列共用微信本机存储额度；请留足空间，不要在未同步时清除应用数据。

**手机试用收尾（每台设备、每个试用账号分别做）**：仍连接原试用库时同步，确认没有待同步、冲突或超限提示，另行保留需要的试用数据。在「搬家 → 账号」核对完整账号，点「清理当前账号的搬家缓存」并确认断开，最后撤销试用令牌。清理后重新联网并同步前不能离线查看。该按钮仅清除当前账号的搬家缓存和游标，不清理通用清单、分类、迁移备份或服务器数据。旧客户端没有此按钮时，先在原试用环境更新客户端，或保留原环境并使用全新账号和空缓存；不要为清理而连接新库，不要清空微信存储。仅断开、换令牌或撤销令牌不会删除缓存。

正式环境不得复用任何手机试用缓存和队列（包括 `format: 2`）。客户端目前按账号而非数据库实例识别缓存；切换数据库或回滚备份后，即使同一账号连接成功，旧游标也可能漏读，旧队列可能误写。未处理完的离线操作须先在原环境核对，不得直接重放到新库。

在 `server/` 下用 Node 18+ 联调真实服务（仅临时测试账号；撤销 PAT 不会删除该账号的样例数据）：

```powershell
$testSub = [guid]::NewGuid().ToString()
$env:QINGDAN_TEST_PAT = (docker compose run --rm --no-deps -T issuer issue $testSub rest confirm 5m).Trim()
try { node ../test/test-moving-live.js } finally {
  docker compose run --rm --no-deps -T issuer revoke $testSub $env:QINGDAN_TEST_PAT.Split('.')[2]
  Remove-Item Env:QINGDAN_TEST_PAT
}
```

## 同名物品与搬家列表

- MCP `create_items` 遇到同账号已有同名记录或批次内重名时，先返回 `possible_duplicates`（输入序号、候选 ID、规格、数量和版本）与 `duplicate_review`，整批不写入。先问用户：同一件则不新增；数量加一则用候选 ID 和 `expected_version` 更新 `quantity`；确实是另一件则补充型号、颜色或用途标签，保留原名称和顺序，带上 `duplicate_review` 再提交。候选或名称变化时重新核对。不会自动合并库存。
- 手机可按名称、规格和补充区别搜索，按原房间、未完成状态筛选。进度按全部条目；整箱确认含隐藏物品，保留已登记的异常。点「换箱」可选空箱；「新箱」在首次装入时创建。装入后的撤销是反向入队，不会删除箱子。
- 搬家条目使用复制时的品牌、型号、标签和尺寸快照。旧快照不会追溯添加原本未复制的字段。同名难以区分时点「同名，待补充区别」，填写 1–60 字；`scene_items` 的单字段 `distinction` 补丁只更新本次搬家快照，可离线排队，不修改库存。
- 同组同状态、标题及快照的原名、品牌、型号、尺寸、标签、单位、易碎、贵重、补充区别均相同的条目（不按原位置区分，缺少可靠身份字段时分行），经预览确认可在本机合并为一行，数量相加。撤销合并只恢复分行，已做的操作不回退。部分成员被筛掉时按原条目显示；整行操作用一个事务逐条校验，超过 200 条须先撤销合并。单条库存数量大于 1 时仍共用一个箱号和核对结果，不支持拆分数量或仅标记部分损坏。

## 搬家核对和写回

- 拆箱进度只计已装箱的物品。另列待处理、损坏、丢失件数。取舍时选择出售、丢弃、捐赠、送人，不代表已经实际处理。在核对结果页仍可补记或撤销处理；写回后再补记只改变搬家记录。
- REST `POST /scenes/{id}/finalize` 与 MCP `finalize_scene` 都先传 `dry_run: true`。请逐项核对 `changes`、不写回清单 `skipped`（含 `reason`）和损坏件 `damaged`（含 `entry_id`、`choice` 和 `options`）。位置变更用 `before.location_path`、`after.location_path`（如「新家 / 书房」）核对，确认结果才包含目标 `location_id`。
- 写回按整行核对清单 `quantity`、`unit` 和 `inventory_quantity`、`inventory_unit`。数量或单位不符、旧快照未记录单位时，跳过该行，不拆分、不改变库存。确认时将每条实际结果保存至 `snapshot.writeback`（`written`、`reason`）；旧记录没有回执时须另行核对。目标房间是单个名称，不能含 `/`；历史非法房间在核对结束但尚未确认写回时仍可单独修改 `target_room`。
- 损坏件没有默认去向。手机可在写回前选择并同步，也可在写回参数里传 `damage_choices: [{"entry_id":"条目 UUID","choice":"repair"}]`。`repair` 表示已搬到新家、待维修，写入目标位置、`condition=broken`、`status=stored`；未设置新家、选择留在原处（`stay`）、稍后决定（`later`）或未选都保留库存原值。未决定的在核对结果页继续提醒。
- 确认使用相同参数、`confirm: true` 和本次 `preview_token`，不传 `dry_run`。改选或数据变化须重新预览。每张搬家清单只能写回一次，之后的库存变化请单独核对。
- 同步暂停不代表断网。可稍后处理保留队列，或核对将撤回的关联操作后采用服务器版本。对于可安全重试的单行版本冲突，也可按展示的服务器版本重新提交本机操作；合并行仍整批校验，再次变化会再次暂停。阶段、整箱或无法核实的冲突不会强制覆盖。

## REST 契约

设计背景见私有方案文档。除微信/绑定/照片外均在 `/qingdan/api/v1` 下。请求 JSON；CSV 导入为 UTF-8 原文。错误返回 `code/message/request_id`；跨账户对象 404。列表返回 `{items,cursor?}`，`limit` 默认 100，最大 500。PATCH 用 `expected_version` 或 `If-Match` 做乐观检查（冲突 409 附 `current`）。写入都可带 `Idempotency-Key`，同一用户重复相同请求复用结果，不同内容返回 409。请求体最大 5 MiB。价格字段 `purchase_price_cents` 是分，别名 `price` 是元。示例：

```text
POST /items                         {"items":[{"name":"电饭煲","location":"旧家/厨房"}]}
POST /scenes                        {"type":"move","title":"搬家","to_location":"新家"}
POST /scenes/{id}/copy-from-items   {"filter":{"locations":["旧家"]}}
POST /scenes/{id}/items:batch       {"updates":[{"entry":"电饭煲","decision":"keep"}]}
POST /scenes/{id}/advance           {"to_phase":"packing","dry_run":true}
POST /scenes/{id}/advance           {"to_phase":"packing","confirm":true,"preview_token":"<本次预览凭证>"}
PATCH /scene-items/{entry_id}       {"pack_status":"packed","box":"A01"}           # 输入箱号，可新建
PATCH /scene-items/{entry_id}       {"pack_status":"packed","existing_box":"A01"}  # 仅选已有箱
POST /scenes/{id}/advance           {"to_phase":"unpacking","dry_run":true}
POST /scenes/{id}/advance           {"to_phase":"unpacking","confirm":true,"preview_token":"<本次预览凭证>"}
POST /boxes/{box_id}/check-all      {}
POST /scenes/{id}/advance           {"to_phase":"done","dry_run":true}
POST /scenes/{id}/advance           {"to_phase":"done","confirm":true,"preview_token":"<本次预览凭证>"}
GET /scenes/{id}/report
POST /scenes/{id}/finalize          {"dry_run":true}
POST /scenes/{id}/finalize          {"confirm":true,"preview_token":"<本次预览凭证>"}
```

- `GET /sync/changes?since=0` 返回 `{changes:[{entity,row,action}],cursor,has_more}`；按实体 ID 覆盖，`deleted_at` 非空即移除，持久化后再推进游标。后续使用原样游标。事件包含历史快照，和幂等结果一样随数据增长，适用于个人本机规模。
- `POST /sync/push`：`{"operations":[{"client_op_id":"唯一值","entity":"scene_items","id":"条目 UUID","base_version":1,"updated_at":"2026-12-21T00:00:00Z","patch":{"decision":"keep"}}]}`。一次请求原子执行，支持五类业务表的更新；新增、删除、阶段推进用相应 REST 路由及幂等键。不同字段可合并；同字段变更或场景条目版本过期返回 409 `sync_conflict`，含 `current`、`local` 与 `conflicts`，不提交整批操作，等待用户选择。
- 整箱核对在 `/sync/push` 单独发送一条 `entity: "check_box"` 指令，带 `client_op_id`、首个待核对条目 `id` 和 `guard`（场景、版本、阶段、`scope: "box"`、原始箱号 `target`、包含异常项的完整 `rows` 名单）。服务端一次校验后在同一事务中仅标记待核对项，返回 `checked` 的 ID 与新版本；同键同参重试返回原收据。普通批量上限仍为 200，整箱仍受场景聚合上限约束。
- `POST /import/local` 接收 `{checklists,categories}`，按账号和旧清单 ID 逐份规范化去重，内容变化或目标已删除返回 409 `migration_changed` / `migration_deleted`，需预览后决定是否另存。无 ID 时仅按规范化内容识别。保留 general 层级、勾选、分类；CSV 接受旧清单或 `name,category,brand,model,quantity,price,purchase_date,location_path,tags,notes`（标签用 `|` 分隔）。场景 CSV 按旧清单格式，不包含完整搬家审计数据，不能替代数据库备份。

## 开发

修改 SQL 后在本目录用 sqlc v1.30.0 `sqlc generate` 再提交生成文件。`go vet ./...`、`go test ./...`（普通环境跳过真实 PG 用例，集成测试容器单独挂载签发凭据）、`./local.ps1 -Test`。迁移仅由独立管理员连接执行；运行时拒绝 superuser/BYPASSRLS。每个业务事务用参数化 `set_config(...,true)` 设本地 owner；复合外键和 FORCE RLS 兜底，按 owner 串行执行防止增量流漏读。仅 `server/` 内的 Compose 服务属于本项目。
