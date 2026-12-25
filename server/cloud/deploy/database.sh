#!/usr/bin/env bash
set -euo pipefail
umask 077
HUBU_DIR=${HUBU_DIR:-/opt/hubu/deploy}; HUBU_PROJECT=${HUBU_PROJECT:-hubu-cloud}
compose=(docker compose --env-file "$HUBU_DIR/.env" -p "$HUBU_PROJECT" -f "$HUBU_DIR/compose.yml" -f "$HUBU_DIR/cloud.yml")
: "${BACKUP_DIR:?}" "${BACKUP_RECIPIENT:?full GPG fingerprint}" "${GNUPGHOME:?Hubu GPG home}"
[[ $BACKUP_RECIPIENT =~ ^[A-Fa-f0-9]{40}$ ]] || { echo 'Expected full GPG fingerprint' >&2; exit 1; }
[[ -d $GNUPGHOME ]] || { echo 'GNUPGHOME does not exist' >&2; exit 1; }
case ${1:-} in
backup)
  tmp=; finish() { status=$?; [[ -z $tmp ]] || rm -f -- "$tmp"; exit "$status"; }; trap finish EXIT
  mkdir -p -- "$BACKUP_DIR"; exec 9<"$BACKUP_DIR"; flock -n 9; tmp=$(mktemp "$BACKUP_DIR/.qingdan.XXXXXXXX")
  "${compose[@]}" exec -T postgres pg_dump -U postgres -d qingdan --format=custom --no-owner --no-acl | gpg --batch --yes --trust-model always --recipient "$BACKUP_RECIPIENT" --output "$tmp" --encrypt
  target="$BACKUP_DIR/qingdan-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"; mv -- "$tmp" "$target"; tmp=
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'qingdan-*.dump.gpg' -printf '%T@ %p\0' | LC_ALL=C sort -zrn | tail -z -n +8 | while IFS= read -r -d '' entry; do rm -f -- "${entry#* }"; done
  ;;
restore)
  dump=${2:?encrypted dump path}; target_db=${3:-qingdan_recovery}; [[ $target_db =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || { echo 'invalid recovery database name' >&2; exit 2; }
  tmp=$(mktemp); trap 'rm -f -- "$tmp"' EXIT; gpg --batch --output - --decrypt "$dump" >"$tmp"; [[ $(head -c 5 "$tmp") == PGDMP ]] || { echo 'not a pg_dump archive' >&2; exit 1; }
  exists=$("${compose[@]}" exec -T postgres psql -XAt -U postgres -d postgres -c "select 1 from pg_database where datname='$target_db'"); [[ -z $exists ]] || { echo 'recovery database already exists' >&2; exit 1; }
  "${compose[@]}" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -c "CREATE DATABASE $target_db OWNER qingdan;" >/dev/null
  "${compose[@]}" exec -T postgres pg_restore -U postgres -d "$target_db" --no-owner --no-acl --single-transaction <"$tmp"
  "${compose[@]}" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d "$target_db" -c 'UPDATE cloud_lists SET epoch=gen_random_uuid()::text;' >/dev/null
  ;;
*) echo 'usage: GNUPGHOME=... BACKUP_DIR=... BACKUP_RECIPIENT=FINGERPRINT bash database.sh backup | restore FILE [RECOVERY_DB]' >&2; exit 2;;
esac
