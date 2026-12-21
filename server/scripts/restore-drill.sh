#!/bin/sh
# Only restore a trusted archive to a fresh cluster. No target project argument,
# published ports, application service, external volumes or original credentials.
set -eu
umask 077
[ "$#" -eq 1 ] || { echo 'usage: restore-drill.sh BACKUP_DIR' >&2; exit 2; }
archive=$(cd "$1" && pwd)
(cd "$archive" && test "$(sha256sum data.dump)" = "$(cat SHA256SUMS)")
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
compose exec -T db sh -ec '
  export PGPASSWORD="$(cat /run/secrets/admin)"
  exec psql -X -U postgres -d qingdan -v ON_ERROR_STOP=1
' <<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relrowsecurity AND relforcerowsecurity) <> 9
 OR has_table_privilege('qingdan_app','access_tokens','INSERT')
 OR has_any_column_privilege('qingdan_app','access_tokens','UPDATE')
 OR NOT has_table_privilege('qingdan_issuer','access_tokens','INSERT') THEN
  RAISE EXCEPTION 'role or isolation check failed';
 END IF;
END $$;
SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM items) AS items,
 (SELECT count(*) FROM scenes) AS scenes, (SELECT count(*) FROM scene_items) AS entries,
 (SELECT count(*) FROM events) AS events, (SELECT count(*) FROM requests) AS requests;
SQL
