#!/bin/sh
# Only restore a trusted archive to a fresh cluster. No target project argument,
# published ports, application service, external volumes or original credentials.
set -eu
umask 077
[ "$#" -eq 1 ] || { echo 'usage: restore-drill.sh BACKUP_DIR' >&2; exit 2; }
archive=$(cd "$1" && pwd)
(
  cd "$archive"
  set -- data.dump
  if [ -f counts.txt ]; then set -- "$@" counts.txt; else
    echo 'Legacy archive: no source counts; compare restored counts manually.' >&2
  fi
  expected=$(cat SHA256SUMS)
  actual=$(sha256sum "$@")
  test "$actual" = "$expected"
)
cd "$(dirname "$0")/.."
suffix=$(openssl rand -hex 10)
project=qingdan-drill-$(printf '%s' "$suffix" | tr -d '\r\n')
test "${#project}" -eq 34
mkdir -p .secrets
QINGDAN_SECRET_DIR=./.secrets/$project
export QINGDAN_SECRET_DIR
sh scripts/init-secrets.sh "$QINGDAN_SECRET_DIR"
compose() { docker compose -p "$project" -f compose.yaml "$@"; }
cleanup() {
  compose down -v --remove-orphans
  docker image rm "$project-api:local" >/dev/null 2>&1 || :
  rm -f "$QINGDAN_SECRET_DIR/admin" "$QINGDAN_SECRET_DIR/app" "$QINGDAN_SECRET_DIR/issuer"
  rmdir "$QINGDAN_SECRET_DIR"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
compose up -d --wait db
compose run --build --rm --no-deps -T migrate bootstrap
compose exec -T db sh -ec '
  export PGPASSWORD="$(cat /run/secrets/admin)"
  exec pg_restore -U postgres -d qingdan --single-transaction --exit-on-error --no-password
' < "$archive/data.dump"
compose run --rm --no-deps -T migrate
compose run --rm --no-deps -T migrate verify-restore
counts=$(compose exec -T db sh -ec '
  export PGPASSWORD="$(cat /run/secrets/admin)"
  exec psql -XqAt -w -U postgres -d qingdan -v ON_ERROR_STOP=1
' < scripts/counts.sql)
printf '%s\n' "$counts"
if [ -f "$archive/counts.txt" ]; then
  expected=$(cat "$archive/counts.txt")
  test "$counts" = "$expected" || { echo 'Restored row counts differ from backup' >&2; exit 1; }
fi
