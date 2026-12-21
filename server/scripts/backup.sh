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
db() { docker compose -p "$project" -f "$compose" exec -T db "$@"; }
# Use one MVCC snapshot even if a writer commits while pg_dump is running.
work=$(db mktemp -d)
cleanup() { db sh -ec 'rm -f "$1/counts" "$1/ok"; rmdir "$1"' sh "$work"; }
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
{
  cat <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snapshot \gset
\setenv SNAPSHOT :snapshot
\o :counts
SQL
  cat "${compose%/*}/scripts/counts.sql"
  cat <<'SQL'
\o
\! pg_dump -Fc -w -U postgres -d qingdan --snapshot="$SNAPSHOT" && touch "$WORK/ok"
COMMIT;
SQL
} | db sh -ec '
  export PGPASSWORD="$(cat /run/secrets/admin)" WORK="$1"
  psql -XqAt -w -U postgres -d qingdan -v ON_ERROR_STOP=1 -v counts="$WORK/counts"
  test -f "$WORK/ok"
' sh "$work" > data.partial
db cat "$work/counts" > counts.txt
test "$(wc -l < counts.txt)" -eq 9
db pg_restore --file=/dev/null < data.partial
mv data.partial data.dump
sha256sum data.dump counts.txt > SHA256SUMS
