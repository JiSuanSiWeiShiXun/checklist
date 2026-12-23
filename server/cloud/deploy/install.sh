#!/usr/bin/env bash
# Install qingdan-cloud on the host. Run as root from /opt/qingdan/deploy.
# The binary must already be present at /opt/qingdan/qingdan-cloud.
set -euo pipefail
umask 077

ROOT=${QINGDAN_ROOT:-/opt/qingdan}
HUBU_DIR=${HUBU_DIR:-/opt/hubu/deploy}
HUBU_PROJECT=${HUBU_PROJECT:-hubu-cloud}
ENV_FILE=/etc/qingdan/env
BINARY=${1:-$ROOT/qingdan-cloud}
[[ $EUID -eq 0 ]] || { echo 'run as root' >&2; exit 1; }
[[ -f $BINARY && -x $BINARY ]] || { echo "missing executable: $BINARY" >&2; exit 1; }
[[ -f $HUBU_DIR/.env ]] || { echo "missing Hubu env: $HUBU_DIR/.env" >&2; exit 1; }
[[ -f $ROOT/compose.yml && -f $ROOT/init-qingdan.sh ]] || { echo "missing qingdan deploy files in $ROOT" >&2; exit 1; }
[[ -f $ROOT/schema.sql ]] || { echo "missing schema: $ROOT/schema.sql" >&2; exit 1; }

get_dotenv() {
  local key=$1 value
  value=$(awk -F= -v key="$key" '$1 == key {sub(/^[^=]*=/, ""); print; exit}' "$HUBU_DIR/.env")
  if [[ $value == \"*\" && $value == *\" ]]; then value=${value:1:${#value}-2}; fi
  if [[ $value == \'*\' && $value == *\' ]]; then value=${value:1:${#value}-2}; fi
  printf '%s' "$value"
}

app_secret=$(get_dotenv QINGDAN_APP_SECRET)
[[ -n $app_secret && $app_secret != *$'\n'* && $app_secret != *$'\r'* ]] || { echo 'QINGDAN_APP_SECRET missing from Hubu env' >&2; exit 1; }
# The AppID is public configuration. Supply it during install, or keep it in Hubu .env.
app_id=${QINGDAN_WX_APPID:-$(get_dotenv QINGDAN_WX_APPID)}
app_id=${app_id:-$(get_dotenv QINGDAN_APPID)}
[[ -n $app_id && $app_id != *$'\n'* && $app_id != *$'\r'* ]] || { echo 'set QINGDAN_WX_APPID to the Mini Program AppID' >&2; exit 1; }
backup_recipient=${QINGDAN_BACKUP_RECIPIENT:-}
[[ $backup_recipient =~ ^[A-Fa-f0-9]{40}$ ]] || { echo 'set QINGDAN_BACKUP_RECIPIENT to the Hubu GPG fingerprint' >&2; exit 1; }

mkdir -p -- "$ROOT" /etc/qingdan
if [[ $(readlink -f -- "$BINARY") == $(readlink -f -- "$ROOT/qingdan-cloud") ]]; then
  chmod 0755 "$BINARY"
else
  install -o root -g root -m 0755 "$BINARY" "$ROOT/qingdan-cloud"
fi

db_secret=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
[[ ${#db_secret} -eq 64 ]] || { echo 'random password generation failed' >&2; exit 1; }
db_host=${QINGDAN_DB_HOST:-postgres}
cat >"$ENV_FILE" <<EOF
QINGDAN_DATABASE_URL=postgres://qingdan_app:${db_secret}@${db_host}:5432/qingdan?sslmode=disable
QINGDAN_WX_APPID=${app_id}
QINGDAN_APP_SECRET=${app_secret}
QINGDAN_LISTEN_ADDR=0.0.0.0:8097
EOF
chown root:root "$ENV_FILE"
chmod 0600 "$ENV_FILE"

install -d -o root -g root -m 0755 /etc/cron.d
install -d -o root -g root -m 0700 /var/backups/qingdan
cat >/etc/cron.d/qingdan <<EOF
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 3 * * * root cd $ROOT && BACKUP_DIR=/var/backups/qingdan BACKUP_RECIPIENT=$backup_recipient bash $ROOT/deploy/database.sh backup
EOF
chown root:root /etc/cron.d/qingdan
chmod 0644 /etc/cron.d/qingdan

export QINGDAN_DB_SECRET=$db_secret QINGDAN_DB_HOST=$db_host HUBU_DIR HUBU_PROJECT
"$ROOT/init-qingdan.sh"

cd "$ROOT"
QINGDAN_HUBU_NETWORK=${QINGDAN_HUBU_NETWORK:?set the verified Hubu internal network name} \
  docker compose -p qingdan-cloud -f compose.yml config --quiet
QINGDAN_HUBU_NETWORK=$QINGDAN_HUBU_NETWORK \
  docker compose -p qingdan-cloud -f compose.yml up -d --force-recreate

echo 'qingdan-cloud installed'
