#!/usr/bin/env bash
# Apply or remove only the qingdan location in the current outer nginx file.
# Usage: apply-nginx.sh apply LIVE EXPECTED_SHA256 BACKUP_DIR [NGINX_CONTAINER]
#        apply-nginx.sh remove LIVE EXPECTED_SHA256 BACKUP_DIR [NGINX_CONTAINER]
set -euo pipefail
umask 077

action=${1:?apply or remove}
live=${2:?live nginx.conf}
expected=${3:?SHA256 of current live config}
backup_dir=${4:?private backup directory}
container=${5:-${NGINX_CONTAINER:-litellm-nginx}}
mounted=${NGINX_CONF:-/etc/nginx/nginx.conf}
fragment=${QINGDAN_ROUTE_FILE:-$(dirname "$0")/qingdan-routes.conf}
[[ $action == apply || $action == remove ]] || { echo 'invalid action' >&2; exit 2; }
[[ -f $live && ! -L $live && -s $live ]] || { echo 'live config missing or symlinked' >&2; exit 1; }
[[ $action == remove || -s $fragment ]] || { echo 'route fragment missing' >&2; exit 1; }
exec 9<"$live"
flock -n 9
sha() { sha256sum <"$1" | awk '{print $1}'; }
[[ $(sha "$live") == "$expected" ]] || { echo 'stale live config' >&2; exit 1; }
mkdir -p -- "$backup_dir"
staged=$(mktemp "$backup_dir/.qingdan.XXXXXXXX")
backup=$(mktemp "$backup_dir/nginx.XXXXXXXX")
trap 'rm -f -- "$staged"' EXIT
cat "$live" >"$backup"

python3 - "$live" "$fragment" "$staged" "$action" <<'PY'
import pathlib, sys
live, fragment, staged = map(pathlib.Path, sys.argv[1:4])
action = sys.argv[4]
text = live.read_text()
route_begin = '# BEGIN QINGDAN CLOUD ROUTES'
route_end = '# END QINGDAN CLOUD ROUTES'
limit_begin = '# BEGIN QINGDAN CLOUD LIMIT'
limit_end = '# END QINGDAN CLOUD LIMIT'

def remove_marked(value, begin, end, label):
    if begin not in value and end not in value:
        return value
    if value.count(begin) != 1 or value.count(end) != 1:
        raise SystemExit(f'malformed qingdan {label} markers')
    start, stop = value.index(begin), value.index(end) + len(end)
    return value[:start] + value[stop:]

text = remove_marked(text, route_begin, route_end, 'route')
text = remove_marked(text, limit_begin, limit_end, 'limit')
if action == 'apply':
    route = fragment.read_text().strip()
    marker = route_begin + '\n' + route + '\n' + route_end
    limit = limit_begin + '\nlimit_req_zone $binary_remote_addr zone=qingdan:1m rate=30r/s;\n' + limit_end
    lines = text.splitlines(keepends=True)
    for index, line in enumerate(lines):
        if line.strip().startswith('server') and '{' in line:
            lines.insert(index, limit + '\n')
            text = ''.join(lines)
            break
    else:
        raise SystemExit('HTTP server block not found')
    lines = text.splitlines(keepends=True)
    depth = 0
    in_server = False
    in_https_server = False
    inserted = False
    for index, line in enumerate(lines):
        stripped = line.strip()
        if not in_server and stripped.startswith('server') and '{' in line:
            in_server = True
            depth = line.count('{') - line.count('}')
            in_https_server = False
            continue
        if in_server:
            if 'listen 443' in line or 'listen [::]:443' in line:
                in_https_server = True
            if in_https_server and depth == 1 and stripped == '}':
                lines.insert(index, '    ' + marker.replace('\n', '\n    ') + '\n')
                inserted = True
                break
            depth += line.count('{') - line.count('}')
            if depth <= 0:
                in_server = False
    if not inserted:
        raise SystemExit('HTTPS server block not found')
    text = ''.join(lines)
staged.write_text(text)
PY

new=$(sha "$staged")
docker exec -i "$container" sh -ec '
  set -eu
  file=$(mktemp "${1%/*}/.qingdan.XXXXXXXX")
  trap "rm -f \"$file\"" EXIT
  cat >"$file"
  nginx -t -c "$file" >/dev/null
' sh "$mounted" <"$staged"
[[ $(sha "$live") == "$expected" ]] || { echo 'live config changed during check' >&2; exit 1; }

rollback() {
  trap - EXIT HUP INT TERM
  cat "$backup" >"$live" || true
  docker exec "$container" nginx -t >/dev/null 2>&1 && docker exec "$container" nginx -s reload >/dev/null 2>&1 || true
  echo 'nginx update failed; original config restored' >&2
  exit 1
}
trap rollback EXIT HUP INT TERM
cat "$staged" >"$live"
[[ $(sha "$live") == "$new" ]] || exit 1
docker exec "$container" nginx -t >/dev/null
docker exec "$container" nginx -s reload >/dev/null
trap - EXIT HUP INT TERM
rm -f -- "$staged"
echo "Backup: $backup"
