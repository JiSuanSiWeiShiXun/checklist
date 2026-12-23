#!/usr/bin/env bash
set -euo pipefail
ROOT=${QINGDAN_ROOT:-/opt/qingdan}
[[ $EUID -eq 0 ]] || { echo 'run as root' >&2; exit 1; }
[[ $# -ge 4 ]] || { echo 'usage: rollback.sh LIVE_NGINX EXPECTED_SHA256 BACKUP_DIR NGINX_CONTAINER' >&2; exit 2; }
cd "$ROOT"
QINGDAN_HUBU_NETWORK=${QINGDAN_HUBU_NETWORK:?set the verified Hubu internal network name} \
  docker compose -p qingdan-cloud -f compose.yml down
QINGDAN_ROUTE_FILE=${QINGDAN_ROUTE_FILE:-$ROOT/deploy/qingdan-routes.conf} \
  "$ROOT/deploy/apply-nginx.sh" remove "$1" "$2" "$3" "$4"
echo 'qingdan-cloud rolled back; database and encrypted backups were retained'
