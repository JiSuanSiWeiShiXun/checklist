#!/bin/sh
set -eu
umask 077
: "${QINGDAN_DATABASE_URL:?set database URL}"
export PGDATABASE="$QINGDAN_DATABASE_URL"
case "$1" in
 backup) pg_dump -Fc --no-owner --no-acl -f "$2" ;;
 restore) pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d "$PGDATABASE" "$2" ;;
 *) echo 'usage: data.sh backup|restore file.dump' >&2; exit 2 ;;
esac
