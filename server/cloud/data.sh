#!/bin/sh
set -eu
umask 077
: "${PGDATABASE:?set database name, not a URL}"
case "$PGDATABASE" in *[!A-Za-z0-9_]*) exit 2 ;; esac
case "$1" in
 backup) pg_dump -Fc --no-owner --no-acl -f "$2" ;;
 restore) pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d "$PGDATABASE" "$2"
   psql -X -v ON_ERROR_STOP=1 -c 'UPDATE cloud_lists SET epoch=gen_random_uuid()::text' ;;
 *) echo 'usage: data.sh backup|restore file.dump' >&2; exit 2 ;;
esac
