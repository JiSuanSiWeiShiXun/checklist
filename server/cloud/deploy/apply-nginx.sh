#!/usr/bin/env bash
# Apply or remove only qingdan's location in the current outer nginx file.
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
import pathlib, re, sys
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
    marker_start = value.index(begin)
    start = value.rfind('\n', 0, marker_start) + 1
    marker_end = value.index(end, marker_start) + len(end)
    stop = value.find('\n', marker_end)
    if stop >= 0:
        stop += 1
    else:
        stop = len(value)
    return value[:start] + value[stop:]

def server_blocks(lines):
    result, active, depth = [], None, 0
    for index, line in enumerate(lines):
        stripped = line.strip()
        if active is None and re.match(r'^server\s*\{', stripped):
            active = {'start': index, 'https': False, 'youling': False}
            depth = line.count('{') - line.count('}')
            continue
        if active is None:
            continue
        if depth == 1:
            if re.search(r'\blisten\s+(?:[^;]*:)?443\b', line):
                active['https'] = True
            names = re.match(r'^\s*server_name\s+([^;#]+);', line)
            if names and 'youling.org.cn' in names.group(1).split():
                active['youling'] = True
        depth += line.count('{') - line.count('}')
        if depth <= 0:
            active['end'] = index
            result.append(active)
            active = None
    return result

text = remove_marked(text, route_begin, route_end, 'route')
text = remove_marked(text, limit_begin, limit_end, 'limit')
if action == 'apply':
    route = fragment.read_text().strip()
    marker = route_begin + '\n' + route + '\n' + route_end
    limit = limit_begin + '\nlimit_req_zone $binary_remote_addr zone=qingdan:1m rate=30r/s;\n' + limit_end
    lines = text.splitlines(keepends=True)
    matches = [block for block in server_blocks(lines) if block['https'] and block['youling']]
    if len(matches) == 0:
        raise SystemExit('HTTPS server_name youling.org.cn not found')
    if len(matches) > 1:
        raise SystemExit('multiple HTTPS server_name youling.org.cn blocks found')
    target_end = matches[0]['end']
    lines.insert(target_end, '    ' + marker.replace('\n', '\n    ') + '\n')
    first_server = next((i for i, line in enumerate(lines) if re.match(r'^\s*server\s*\{', line)), None)
    if first_server is None:
        raise SystemExit('HTTP server block not found')
    lines.insert(first_server, limit + '\n')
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
