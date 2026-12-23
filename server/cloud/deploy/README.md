# 清单云部署

在开发机或构建机上交叉编译 Linux 静态程序，再把程序、本目录文件和 `server/cloud/schema.sql` 平铺复制到服务器 `/opt/qingdan/`，不要创建 `deploy/` 子目录。确认 Hubu 的 `/opt/hubu/backup.env` 含 `BACKUP_RECIPIENT`、`GNUPGHOME`、`BACKUP_DIR`，公钥目录可读。

## 安装

在构建机执行。`GOARCH` 按服务器 `uname -m` 选择：`x86_64` 用 `amd64`，`aarch64` 用 `arm64`。

```sh
cd /path/to/qingdan/server
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags '-s -w' -o qingdan-cloud ./cloud
ssh root@SERVER 'install -d -m 0755 /opt/qingdan'
scp qingdan-cloud cloud/schema.sql cloud/deploy/* root@SERVER:/opt/qingdan/
```

在服务器执行：

```sh
cd /opt/qingdan
chmod 0755 qingdan-cloud *.sh
QINGDAN_HUBU_NETWORK='部署会话核对的 Hubu 内部网络名' QINGDAN_WX_APPID='小程序 AppID' /opt/qingdan/install.sh
```

`install.sh` 从 `/opt/hubu/deploy/.env` 读取 `QINGDAN_APP_SECRET`，以 `QINGDAN_WX_SECRET` 写入 root 600 的 `/etc/qingdan/env`，不会打印。首次安装生成 `qingdan_app` 密码，重复安装复用现有合法 URL 中的密码。Compose 项目固定为 `qingdan-cloud`，PostgreSQL 不重启，外层网关文件不由安装覆盖。

## 检查和网关

```sh
cd /opt/qingdan
QINGDAN_HUBU_NETWORK='已核对的网络名' docker compose -p qingdan-cloud -f compose.yml config --quiet
QINGDAN_HUBU_NETWORK='已核对的网络名' docker compose -p qingdan-cloud -f compose.yml ps
cat /etc/cron.d/qingdan
LIVE=/opt/litellm/nginx/nginx.conf
EXPECTED=$(sha256sum "$LIVE" | awk '{print $1}')
/opt/qingdan/apply-nginx.sh apply "$LIVE" "$EXPECTED" /var/backups/qingdan-nginx litellm-nginx
curl -fsS -o /dev/null -w '%{http_code}\n' -H 'Host: youling.org.cn' https://youling.org.cn/v1/qingdan/share/INVALID
```

网关脚本只修改 `server_name` 含完整项 `youling.org.cn` 的 HTTPS server。找不到或找到多个会停止，先在候选文件上 `nginx -t`，写入或 reload 失败会恢复原文件。location 仅放行 `account`、`sync`、`share`、`share/{id}`，透传 Authorization 和 X-Qingdan-Epoch，写 X-Real-IP，按来源限速，1 MiB 请求体，禁缓存和访问日志。

## 备份和恢复

cron 每天 03:25 读取 Hubu `backup.env` 的 `GNUPGHOME` 和 `BACKUP_RECIPIENT`，只把 `BACKUP_DIR` 改为 `/var/backups/qingdan`，失败写 `logger -t qingdan`，保留 7 份。手动运行与 cron 相同的命令如下。

```sh
cd /opt/qingdan
. /opt/hubu/backup.env
BACKUP_DIR=/var/backups/qingdan bash /opt/qingdan/database.sh backup || logger -t qingdan 'backup failed'
ls -1t /var/backups/qingdan/qingdan-*.dump.gpg | head -7
BACKUP_DIR=/var/backups/qingdan bash /opt/qingdan/database.sh restore /var/backups/qingdan/某份.dump.gpg qingdan_recovery
```

恢复到独立空库核对清单、分享和代次，确认后由部署会话决定切换，不能覆盖在线 `qingdan`。

## 退回

退回前重新计算当时线上文件摘要。数据库和密文会保留。

```sh
cd /opt/qingdan
LIVE=/opt/litellm/nginx/nginx.conf
EXPECTED=$(sha256sum "$LIVE" | awk '{print $1}')
QINGDAN_HUBU_NETWORK='已核对的网络名' /opt/qingdan/rollback.sh "$LIVE" "$EXPECTED" /var/backups/qingdan-nginx litellm-nginx
```
