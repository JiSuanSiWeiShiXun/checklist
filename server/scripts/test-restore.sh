#!/bin/sh
# Requires the same local Linux binary and tools as restore-drill.sh. No ports.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
project=qingdan-recovery-test-$(openssl rand -hex 10 | tr -d '\r\n')
export QINGDAN_SECRET_DIR=./.secrets/$project
mkdir -p .secrets
sh scripts/init-secrets.sh "$QINGDAN_SECRET_DIR"
compose() { docker compose -p "$project" -f compose.yaml "$@"; }
cleanup() {
  compose down -v
  docker image rm "$project-api:local" >/dev/null 2>&1 || :
  rm -f "$QINGDAN_SECRET_DIR/admin" "$QINGDAN_SECRET_DIR/app" "$QINGDAN_SECRET_DIR/issuer"
  rmdir "$QINGDAN_SECRET_DIR"
  for name in good missing-grant missing-policy; do
    rm -f "$work/$name/data.dump" "$work/$name/data.partial" "$work/$name/counts.txt" "$work/$name/SHA256SUMS"
    rmdir "$work/$name" 2>/dev/null || :
  done
  rm -f "$work/log"
  rmdir "$work"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
sql() { compose exec -T db sh -ec '
  export PGPASSWORD="$(cat /run/secrets/admin)"
  exec psql -X -w -U postgres -d qingdan -v ON_ERROR_STOP=1
'; }
reject() {
  if sh scripts/restore-drill.sh "$work/$1" > "$work/log" 2>&1; then
    echo "Unexpected restore success: $1" >&2; exit 1
  fi
  grep -F "$2" "$work/log" || { cat "$work/log" >&2; exit 1; }
}
compose run --rm --build -T migrate
sql <<'SQL'
INSERT INTO users(owner_id,keycloak_sub) VALUES(gen_random_uuid(),gen_random_uuid());
INSERT INTO items(owner_id,id,name) SELECT owner_id,gen_random_uuid(),'probe' FROM users;
SQL
sh scripts/backup.sh "$project" "$work/good"
grep -Fx 'items|1' "$work/good/counts.txt"
sh scripts/restore-drill.sh "$work/good"
(cd "$work/good" && echo 'extra|1' >> counts.txt && sha256sum data.dump counts.txt > SHA256SUMS)
reject good 'Restored row counts differ'
echo 'REVOKE SELECT ON items FROM qingdan_app;' | sql
sh scripts/backup.sh "$project" "$work/missing-grant"
reject missing-grant 'unexpected privileges for qingdan_app on items'
echo 'GRANT SELECT ON items TO qingdan_app; DROP POLICY tenant ON boxes;' | sql
sh scripts/backup.sh "$project" "$work/missing-policy"
reject missing-policy 'unexpected tenant policy on boxes'
