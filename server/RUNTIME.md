# 隔离运行与恢复演练

以下是独立项目模板，不含正式主机、域名、网关配置或部署动作。命令在 `server/` 执行，需要 Docker Compose 2.24.4+、Go 1.26.8、POSIX sh、OpenSSL、sha256sum。使用与目标 Linux 容器相符的 `GOARCH` 构建，跨架构时另行指定。所有演练只用合成数据或获授权的可信备份。

## 检查模板（不启动）

```sh
mkdir -p bin
CGO_ENABLED=0 GOOS=linux go build -trimpath -o bin/qingdan-api .
# 仅示例：另行指定专用、尚不存在的私密目录；不要指向开发或既有数据库的凭据。
export QINGDAN_PROD_SECRET_DIR="${HOME}/.qingdan-example-secrets"
sh scripts/init-secrets.sh "$QINGDAN_PROD_SECRET_DIR"
docker compose -f compose.yaml -f compose.prod.yaml --profile admin config --quiet
```

- 独立项目 `qingdan-prod`，仅 `127.0.0.1:18772` 映射 API；保留 `/qingdan/`，无公网监听、反代或证书配置。API 512 MiB，PG17 1 GiB。数据库禁用 TCP、独立卷、私有 Unix socket、SCRAM；不要对服务挂载其它项目的卷。不要混入 `compose.test.yaml`，该覆盖文件仅供随机测试项目。
- `admin`、`issuer`、`app` 分别是 32 随机字节的十六进制文件。父目录 0700，文件仅按需单独挂载到容器（非 root 需可读）；宿主机限制 Docker 权限。仅一次性迁移容器读取三者，先检查 goose 版本与缺失迁移，仅为缺少的角色建立 NOLOGIN 占位，迁移成功后才在同一事务中启用两个登录并设置密码。已有 001、003 的数据库直接升级到 004，升级前停止服务并备份。API 只使用 app，签发程序只使用 issuer。PG 管理员凭据只用于初始化和管理，**不要直接替换文件来轮换已初始化的管理员密码**。旧版未指定通道的令牌在迁移时撤销，按 [README](README.md) 重新签发。不要将秘密写入命令行或日志。
- 新模板使用 `data_v2`，**不删除、不自动升级旧卷**。正式环境从空库开始，不沿用 `337c75a` 之前的试用数据和搬家缓存，详见 README。对后续兼容版本，如要切换有数据的旧服务，先停止写入，使用原版本的备份流程取得完整 PG 自定义归档，并在隔离环境恢复、核对账号和清单、预演回退。此处脚本不对既有数据库做覆盖式恢复。旧版客户端先确认本机队列已同步，未确认前保留原环境和缓存。
- `/qingdan/healthz` 存活，`/qingdan/readyz` 也检查数据库；SIGTERM/SIGINT 最多排空 28 秒。连接池 12，最多 16 个并发业务请求。全局每秒 120、突发 240，账号每秒 20、突发 100；429/503 请退避并用原幂等键重试。请求截止 20 秒，SQL 8 秒，锁 2 秒，读/写超时 12/25 秒。列表在 PG 按 ID 过滤、游标翻页，`limit` 最大 500；MCP `get_scene`、`manage_boxes` 列表同样使用 `cursor`。批量输入最多 200，单行 32 KiB，非分页聚合最多 2000 行、单次行集 8 MiB；超限返回 413，不会静默截断或部分写入。大清单须在导入前手工分批，保留原始备份。
- 公网启用前需另行确定部署位置、TLS 和客户端合法域名，在网关限制请求体、连接数和来源速率，不对外暴露健康探针；应用不信任客户端转发头。仅在 `utils/api-config.js` 中为 `develop` 真机、`trial` 和 `release` 预置审核通过的 HTTPS 源（不含路径），开启微信域名校验并真机验收。默认无可信域名，禁止发送 PAT。

## 手机试用收尾

切换环境前，逐设备在原试用库核对账号、同步完毕并处理冲突和超限操作，在账号设置中「清理当前账号的搬家缓存」，再撤销试用令牌。旧版无清理入口或仍有未同步操作时，保留原环境，按 [README](README.md) 的手机试用收尾步骤处理。不要把试用缓存、队列或游标带到正式库或恢复库。

## 备份与异机恢复演练

```sh
# 示例：明确选择正在运行的本机测试项目，输出目录必须不存在
mkdir -p backups
archive="backups/$(date -u +%Y%m%dT%H%M%SZ)"
sh scripts/backup.sh qingdan "$archive"
# 在隔离的另一台演练机上准备同版代码与 bin/qingdan-api，传入解密后的归档目录
sh scripts/restore-drill.sh "$archive"
```

`backup.sh` 只在指定项目执行 `pg_dump -Fc`，用同一只读快照保存九张业务表的 `counts.txt`，全量读档并对两份文件计算 SHA-256。备份完成不等于已验证可恢复。归档含个人数据和令牌摘要，不含集群级密码；校验和不证明来源。建议每日备份、加密后异机留存，单独保管密钥并按保留策略清理。每月及升级前执行恢复演练：校验可信归档 → 新随机项目、新卷及独立随机凭据 → 引导角色 → 事务式 `pg_restore` → 执行迁移 → 逐表检查 FORCE RLS、tenant 策略与列授权，用真实 app、issuer 登录分别在回滚事务内验证两个合成账号的读写与隔离，自动比对各表计数。探针所需的两个临时父记录仅写入演练库，计数前删除。旧归档缺少计数时会警告，必须人工比对。记录耗时和结果；失败不得切换。脚本不启动 API，不发布端口，结束时仅清理演练项目。实际异机调度、加密存储和灾难切换需由环境负责人安排。

在编译后运行 `sh scripts/test-restore.sh`，用临时项目验证正常归档和三种必须失败的情况：计数不一致、撤销 app 的 items 读取权限、删除 boxes 隔离策略。`/readyz` 只检查连接，不能代替演练。
