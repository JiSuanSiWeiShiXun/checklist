#!/usr/bin/env bash
# Install qingdan-cloud from the flat /opt/qingdan directory. Run as root.
set -euo pipefail
umask 077
ROOT=${QINGDAN_ROOT:-/opt/qingdan}
HUBU_DIR=${HUBU_DIR:-/opt/hubu/deploy}
HUBU_PROJECT=${HUBU_PROJECT:-hubu-cloud}
HUBU_BACKUP_ENV=${HUBU_BACKUP_ENV:-/opt/hubu/backup.env}
ENV_FILE=/etc/qingdan/env
BINARY=${1:-$ROOT/qingdan-cloud}
[[ $EUID -eq 0 ]] || { echo 'run as root' >&2; exit 1; }
[[ -f $BINARY && -x $BINARY ]] || { echo "missing executable: $BINARY" >&2; exit 1; }
[[ -f $HUBU_DIR/.env ]] || { echo "missing Hubu env: $HUBU_DIR/.env" >&2; exit 1; }
[[ -f $ROOT/compose.yml && -f $ROOT/init-qingdan.sh && -f $ROOT/database.sh ]] || { echo "missing qingdan deploy files in $ROOT" >&2; exit 1; }
[[ -f $ROOT/schema.sql ]] || { echo "missing schema: $ROOT/schema.sql" >&2; exit 1; }
[[ -f $HUBU_BACKUP_ENV ]] || { echo "missing Hubu backup env: $HUBU_BACKUP_ENV" >&2; exit 1; }
get_dotenv() {
  local key=$1 value
  value=$(awk -F= -v key="$key" '$1 == key {sub(/^[^=]*=/, ""); print; exit}' "$HUBU_DIR/.env")
  if [[ $value == \"* && $value == *\" ]]; then value=${value:1:${#value}-2}; fi
  if [[ $value == \'* && $value == *\' ]]; then value=${value:1:${#value}-2}; fi
  printf '%s' "$value"
}
app_secret=$(get_dotenv QINGDAN_APP_SECRET)
[[ -n $app_secret && $app_secret != *$'\n'* && $app_secret != *$'\r'* ]] || { echo 'QINGDAN_APP_SECRET missing from Hubu env' >&2; exit 1; }
app_id=${QINGDAN_WX_APPID:-$(get_dotenv QINGDAN_WX_APPID)}
app_id=${app_id:-$(get_dotenv QINGDAN_APPID)}
[[ -n $app_id && $app_id != *$'\n'* && $app_id != *$'\r'* ]] || { echo 'set QINGDAN_WX_APPID to the Mini Program AppID' >&2; exit 1; }
unset BACKUP_RECIPIENT GNUPGHOME BACKUP_DIR
. "$HUBU_BACKUP_ENV"
backup_recipient=${BACKUP_RECIPIENT:-}
backup_gnupg_home=${GNUPGHOME:-}
[[ $backup_recipient =~ ^[A-Fa-f0-9]{40}$ ]] || { echo 'BACKUP_RECIPIENT missing or invalid in Hubu backup.env' >&2; exit 1; }
[[ -d $backup_gnupg_home ]] || { echo 'GNUPGHOME missing or not a directory in Hubu backup.env' >&2; exit 1; }
mkdir -p -- "$ROOT" /etc/qingdan
if [[ $(readlink -f -- "$BINARY") == $(readlink -f -- "$ROOT/qingdan-cloud") ]]; then chmod 0755 "$BINARY"; else install -o root -g root -m 0755 "$BINARY" "$ROOT/qingdan-cloud"; fi
db_secret=
if [[ -r $ENV_FILE ]]; then
  old_url=$(awk -F= '$1 == "QINGDAN_DATABASE_URL" {sub(/^[^=]*=/, ""); print; exit}' "$ENV_FILE")
  if [[ $old_url =~ ^postgres://qingdan_app:([A-Fa-f0-9]{64})@[^/:?]+:5432/qingdan\?sslmode=disable$ ]]; then db_secret=${BASH_REMATCH[1]}; fi
fi
if [[ -z $db_secret ]]; then db_secret=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n'); [[ ${#db_secret} -eq 64 ]] || { echo 'random password generation failed' >&2; exit 1; }; fi
db_host=${QINGDAN_DB_HOST:-postgres}
env_tmp=$(mktemp /etc/qingdan/.env.XXXXXXXX)
trap 'rm -f -- "$env_tmp"' EXIT
cat >"$env_tmp" <<EOF
QINGDAN_DATABASE_URL=postgres://qingdan_app:${db_secret}@${db_host}:5432/qingdan?sslmode=disable
QINGDAN_WX_APPID=${app_id}
QINGDAN_WX_SECRET=${app_secret}
QINGDAN_LISTEN_ADDR=0.0.0.0:8097
EOF
chown root:root "$env_tmp"; chmod 0600 "$env_tmp"; mv -- "$env_tmp" "$ENV_FILE"; trap - EXIT
install -d -o root -g root -m 0755 /etc/cron.d; install -d -o root -g root -m 0700 /var/backups/qingdan
cat >/etc/cron.d/qingdan <<EOF
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
25 3 * * * root cd $ROOT && GNUPGHOME=$(printf '%q' "$backup_gnupg_home") BACKUP_DIR=/var/backups/qingdan BACKUP_RECIPIENT=$(printf '%q' "$backup_recipient") bash $ROOT/database.sh backup || logger -t qingdan 'backup failed'
EOF
chown root:root /etc/cron.d/qingdan; chmod 0644 /etc/cron.d/qingdan
export QINGDAN_DB_SECRET=$db_secret QINGDAN_DB_HOST=$db_host HUBU_DIR HUBU_PROJECT
"$ROOT/init-qingdan.sh"
cd "$ROOT"
QINGDAN_HUBU_NETWORK=${QINGDAN_HUBU_NETWORK:?set the verified Hubu internal network name} docker compose -p qingdan-cloud -f compose.yml config --quiet
QINGDAN_HUBU_NETWORK=$QINGDAN_HUBU_NETWORK docker compose -p qingdan-cloud -f compose.yml up -d --force-recreate
echo 'qingdan-cloud installed'
