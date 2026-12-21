#!/bin/sh
# One new private directory per environment. Never rotate an existing cluster here.
set -eu
umask 077
[ "$#" -eq 1 ] || { echo 'usage: init-secrets.sh NEW_DIR' >&2; exit 2; }
mkdir -m 700 "$1"
for role in admin app issuer; do
  key=$(openssl rand -hex 32)
  printf '%s' "$key" | tr -d '\r\n' > "$1/$role"
  test "$(wc -c < "$1/$role")" -eq 64
  # Compose file secrets are bind mounts. The directory stays owner-only;
  # the individually mounted files must be readable by the non-root process.
  chmod 444 "$1/$role"
done
