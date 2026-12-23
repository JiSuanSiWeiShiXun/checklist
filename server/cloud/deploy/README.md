# 清单云安装与本机演练

本目录把清单服务装在 `/opt/qingdan`，Compose 项目名固定为 `qingdan-cloud`。服务使用服务器已有的 `alpine:3.23@sha256:469c9ea410b9215eaee7976ba6c0639039b444be8e5d638f7abbada189971eb2`，以 65534 用户、只读根文件系统、去掉全部能力、禁止提权和 64 MiB 上限运行，Go 限额为 48 MiB。日志为 `10m`、最多 3 个文件，策略为 `unless-stopped`。容器挂到部署会话核对过的 Hubu 外部内部网，以及自己的普通网，端口只发布 `172.18.0.1:8097`。

## 安装

部署会话先在 PR #12 分支构建静态程序，并把二进制、本目录文件和现有 `server/cloud/schema.sql` 放到 `/opt/qingdan`，其中 schema 放在 `/opt/qingdan/schema.sql`。例如在源码目录构建并复制 `CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /opt/qingdan/qingdan-cloud ./cloud`，再 `install -m 0644 schema.sql /opt/qingdan/schema.sql`。以下命令在服务器 root shell 执行，`QINGDAN_HUBU_NETWORK` 必须替换成实际核对过的 Hubu 内部网络名，AppID 是小程序公开配置。

```sh
cd /opt/qingdan
QINGDAN_HUBU_NETWORK='由部署会话核对的网络名' \
QINGDAN_WX_APPID='wxxxxxxxxxxxxxxxx' \
QINGDAN_BACKUP_RECIPIENT='离线核对的40位GPG指纹' \
  /opt/qingdan/deploy/install.sh /opt/qingdan/qingdan-cloud
sha256sum /opt/qingdan/qingdan-cloud
QINGDAN_HUBU_NETWORK='由部署会话核对的网络名' docker compose -p qingdan-cloud -f compose.yml ps
stat -c '%a %U:%G' /etc/qingdan/env
```

脚本从 `/opt/hubu/deploy/.env` 读取 `QINGDAN_APP_SECRET`，只写入 root 600 的 `/etc/qingdan/env`，不打印。数据库角色密码由 `/dev/urandom` 生成，写入同一文件，脚本只给 `qingdan_app` 两表 `SELECT, INSERT, UPDATE, DELETE` 权限，并在 pg_hba 前置拒绝 qingdan_app 访问 `keycloak`、`hubu`，以及 Hubu/keycloak 角色访问 `qingdan`。PostgreSQL 不重启，不修改 Hubu 仓库文件。安装同时创建 root 管理的 `/etc/cron.d/qingdan`，每天 03:15（服务器时区）运行一次加密备份，目录只保留最近 7 份。

服务调用微信 `cgi-bin/stable_token`，请求体只含 `grant_type=client_credential`、AppID 和 AppSecret，没有 `force_refresh`。服务会优先读取 `QINGDAN_APP_SECRET`，同时持有不会互相顶掉。

## 网关加入与检查

外层配置不能用仓库文件覆盖。先在当时线上文件上计算摘要，再由 `apply-nginx.sh` 在域名 HTTPS server 中加入独立 location，同时加入按 `$binary_remote_addr` 限速区。脚本先用容器内 `nginx -t` 检查候选字节，再原位写入并 reload。写入或 reload 失败会把原文件写回并再次检查。

```sh
LIVE=/opt/litellm/nginx/nginx.conf
EXPECTED=$(sha256sum "$LIVE" | awk '{print $1}')
/opt/qingdan/deploy/apply-nginx.sh apply "$LIVE" "$EXPECTED" /var/backups/qingdan-nginx litellm-nginx
curl -fsS -o /dev/null -w '%{http_code}\n' -H 'Host: youling.org.cn' "https://youling.org.cn/v1/qingdan/share/INVALID"
```

location 只匹配 `account`、`sync`、`share` 和 26 字符分享编号，透传 Authorization、X-Qingdan-Epoch 和真实来源地址，按来源限速，1 MiB 请求体，禁缓存和访问日志。网关层仍不应记录请求正文、通行证或分享编号。

日常检查不超过 5 分钟。

```sh
cd /opt/qingdan
QINGDAN_HUBU_NETWORK='已核对的网络名' docker compose -p qingdan-cloud -f compose.yml ps
QINGDAN_HUBU_NETWORK='已核对的网络名' docker compose -p qingdan-cloud -f compose.yml config --quiet
curl -fsS -o /dev/null -w '%{http_code}\n' -H 'Host: youling.org.cn' "https://youling.org.cn/v1/qingdan/share/INVALID" # 404
```

## 备份与恢复

沿用 Hubu 的 GPG 公钥加密方法，每日一次，密文目录只保留最近 7 份。不要在服务器保存解密私钥，也不要把 dump 写进仓库。

```sh
cd /opt/qingdan
export BACKUP_DIR=/var/backups/qingdan BACKUP_RECIPIENT='离线核对的40位GPG指纹'
bash deploy/database.sh backup
ls -1t "$BACKUP_DIR"/qingdan-*.dump.gpg | head -7
# 恢复到独立空库，核对后再由部署会话决定切换，绝不覆盖在线 qingdan
bash deploy/database.sh restore "$BACKUP_DIR/某份.dump.gpg" qingdan_recovery
```

恢复后核对清单、分享、账号数和代次，脚本会给恢复库的清单换代次。不要直接把旧快照覆盖在线库。安装后可用 `cat /etc/cron.d/qingdan`、`ls -l /var/backups/qingdan` 和 `journalctl -t cron` 检查调度与结果。

## 退回

退回保留数据库和密文，只停止服务并撤掉外层 location。`EXPECTED` 必须是撤回前线上配置的摘要，脚本同样先验证和 `nginx -t`。

```sh
LIVE=/opt/litellm/nginx/nginx.conf
EXPECTED=$(sha256sum "$LIVE" | awk '{print $1}')
QINGDAN_HUBU_NETWORK='已核对的网络名' \
  /opt/qingdan/deploy/rollback.sh "$LIVE" "$EXPECTED" /var/backups/qingdan-nginx litellm-nginx
```

## 本机演练记录

所有演练只使用本机一次性 Docker 资源，结束后清理了清单服务、PostgreSQL、nginx 容器和临时网络。没有连接腾讯云，没有上传微信，也没有生成二维码。

| 项目 | 命令或范围 | 结果和耗时 |
| --- | --- | --- |
| 应用全流程 | `pwsh -NoProfile -File server/cloud/check.ps1` | 通过。RS256 测试签名登录、同步、分享、好友免登录读取、注销、过期分享和恢复代次均在真实 PostgreSQL 容器中通过，4.44 秒 |
| 现有测试 | `Push-Location server; go test ./cloud` | 通过，0.35 秒 |
| 数据库权限 | 一次性 `postgres:17.12`，创建 `keycloak`、`hubu`、`qingdan` 及角色后执行 `init-qingdan.sh` | 通过。`qingdan_app` 仅有两张表四种读写权限，不能连接 `keycloak`、`hubu`，两库角色不能连接 `qingdan`，PostgreSQL 未重启 |
| 加密备份恢复 | `database.sh backup` 后执行 `database.sh restore <dump.gpg> qingdan_recovery` | 通过。GPG 密文成功解密，清单和分享存在，恢复库代次已轮换，测试容器约 5 秒 |
| 安装脚本 | 隔离 Docker-in-Docker root 环境执行 `install.sh`，含一次性 PostgreSQL、固定摘要 Alpine 服务和假的 Hubu `.env` | 通过。创建数据库、角色、root 600 env、`/etc/cron.d/qingdan` 和 `qingdan-cloud` 服务，安装约 9 秒 |
| 外层 nginx | 假 nginx 容器执行 `apply-nginx.sh apply`、`nginx -t`、reload、`remove`、再次 `nginx -t` | 通过。只加入和撤掉标记段，路由段、限速段和配置校验均通过，首次拉取 nginx 镜像约 10 秒 |
| 重启策略 | Compose 配置检查 `restart: unless-stopped`、只读根、65534 用户、`cap_drop: ALL`、64 MiB、`GOMEMLIMIT=48MiB`、日志 10m×3 | 通过配置校验。一次性演练未模拟腾讯云主机重启，应用镜像容器的主机级自动恢复仍交部署会话核对 |

### 文件清单和行数

| 文件 | 行数 |
| --- | ---: |
| `server/cloud/main.go`（改动处） | 7 行新增 |
| `server/cloud/share.go`（改动处） | 6 行新增 |
| `server/cloud/deploy/compose.yml` | 37 |
| `server/cloud/deploy/init-qingdan.sh` | 95 |
| `server/cloud/deploy/install.sh` | 73 |
| `server/cloud/deploy/database.sh` | 42 |
| `server/cloud/deploy/apply-nginx.sh` | 112 |
| `server/cloud/deploy/rollback.sh` | 11 |
| `server/cloud/deploy/qingdan-routes.conf` | 20 |
| `server/cloud/deploy/README.md` | 125 |
| `server/cloud/schema.sql`（复用） | 15 |

### 给部署会话照抄的命令

安装前把已核对的网络名和离线 GPG 指纹填入，命令会从 `/opt/hubu/deploy/.env` 读取 `QINGDAN_APP_SECRET`，不会把它放进命令行或输出。

```sh
cd /opt/qingdan
QINGDAN_HUBU_NETWORK='已核对的 Hubu 内部网络名' \
QINGDAN_WX_APPID='小程序 AppID' \
QINGDAN_BACKUP_RECIPIENT='40位GPG公钥指纹' \
  /opt/qingdan/deploy/install.sh /opt/qingdan/qingdan-cloud
```

退回前重新计算当时线上文件摘要，再执行。它会停止 `qingdan-cloud`，只移除清单标记段，数据库和密文保留。

```sh
LIVE=/opt/litellm/nginx/nginx.conf
EXPECTED=$(sha256sum "$LIVE" | awk '{print $1}')
QINGDAN_HUBU_NETWORK='已核对的 Hubu 内部网络名' \
  /opt/qingdan/deploy/rollback.sh "$LIVE" "$EXPECTED" /var/backups/qingdan-nginx litellm-nginx
```

### 没验证到的

真实微信内容安全接口、真实 Keycloak 公钥链路、公网入口来源防护、腾讯云实际网络名和 PostgreSQL 容器名、线上 GPG 指纹、线上 nginx 挂载路径、腾讯云主机重启后的实际恢复，以及 64 MiB 在线上流量下是否足够。演练使用测试签名和假的外层 nginx，未向微信或腾讯云发出请求。
