#!/bin/sh
# Only exec into an explicitly selected, already running Qingdan database.
set -eu
umask 077
[ "$#" -eq 2 ] || { echo 'usage: backup.sh PROJECT NEW_BACKUP_DIR' >&2; exit 2; }
project=$1
case "$project" in qingdan|qingdan-*) ;; *) echo 'expected a Qingdan project' >&2; exit 2;; esac
compose=$(cd "$(dirname "$0")/.." && pwd)/compose.yaml
mkdir -m 700 "$2"
cd "$2"
docker compose -p "$project" -f "$compose" exec -T db sh -ec '
  export PGPASSWORD="$(cat /run/secrets/admin)"
  exec pg_dump --format=custom --no-password --username=postgres --dbname=qingdan
' > data.partial
docker compose -p "$project" -f "$compose" exec -T db pg_restore --list < data.partial > /dev/null
mv data.partial data.dump
sha256sum data.dump > SHA256SUMS
