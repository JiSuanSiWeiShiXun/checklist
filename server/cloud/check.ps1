# Disposable local database, no production URL and no persistent volumes.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
Push-Location $PSScriptRoot
$name = 'qingdan-' + [guid]::NewGuid().ToString('N')
$savedPassword, $savedUrl = $env:POSTGRES_PASSWORD, $env:QINGDAN_TEST_DATABASE_URL
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
try {
  docker run --rm -d --name $name -p 127.0.0.1::5432 -e POSTGRES_PASSWORD postgres:17.12 | Out-Null
  $port = (docker port $name 5432).Split(':')[-1]
  $env:QINGDAN_TEST_DATABASE_URL = "postgres://postgres:$($env:POSTGRES_PASSWORD)@127.0.0.1:$port/postgres?sslmode=disable"
  docker exec $name sh -c 'for i in $(seq 1 60); do pg_isready -h 127.0.0.1 -q && exit 0; sleep 1; done; exit 1'
  go test -count=1 -timeout=60s .
  docker cp data.sh "${name}:/tmp/data.sh"
  docker exec $name sh -ec 'export PGUSER=postgres; PGDATABASE=postgres sh /tmp/data.sh backup /tmp/check.dump; createdb restored; PGDATABASE=restored sh /tmp/data.sh restore /tmp/check.dump; test "$(psql -d restored -Atc "select count(*) from cloud_lists")" = 1'
  $before = docker exec $name psql -U postgres -Atc "SELECT epoch FROM cloud_lists"
  $after = docker exec $name psql -U postgres -d restored -Atc "SELECT epoch FROM cloud_lists"
  if (!$after -or $before -eq $after) { throw 'restore did not rotate epoch' }
  $rows = docker exec $name psql -U postgres -d restored -Atc "SELECT records->0->'data'->>'title',snapshot->>'title',json_array_length(records) FROM cloud_lists JOIN cloud_shares USING(owner_id)"
  if ($rows -ne 'first|restored copy|1') { throw 'restored content mismatch' }
  $savedRuntimeUrl = $env:QINGDAN_DATABASE_URL
  try {
    $env:QINGDAN_DATABASE_URL = $env:QINGDAN_TEST_DATABASE_URL.Replace('/postgres?', '/restored?')
    $counts = "SELECT (SELECT count(*) FROM cloud_lists), (SELECT count(*) FROM cloud_shares WHERE owner_id='test-a'), (SELECT count(*) FROM cloud_shares WHERE owner_id='test-b')"
    if ((docker exec $name psql -U postgres -d restored -Atc $counts) -ne '1|1|1') { throw 'missing independent snapshot' }
    go run . erase test-b
    if ((docker exec $name psql -U postgres -d restored -Atc $counts) -ne '0|1|0') { throw 'operator erase did not isolate the owner' }
    go run . erase test-a
    if ((docker exec $name psql -U postgres -d restored -Atc $counts) -ne '0|0|0') { throw 'operator erase missed independent snapshot' }
  } finally { $env:QINGDAN_DATABASE_URL = $savedRuntimeUrl }
  Write-Host 'PASS: PostgreSQL backup, restore, independent snapshots and operator erase'
} finally {
  $env:POSTGRES_PASSWORD, $env:QINGDAN_TEST_DATABASE_URL = $savedPassword, $savedUrl
  docker stop $name | Out-Null
  Pop-Location
}
