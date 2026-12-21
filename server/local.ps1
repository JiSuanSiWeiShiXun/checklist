param([switch]$Test)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:GOOS='linux'; $env:GOARCH='amd64'; $env:CGO_ENABLED='0'
function run([string]$Command, [string[]]$Arguments) {
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Command failed ($LASTEXITCODE)" }
}
run go @('build','-trimpath','-o','bin/qingdan-api','.')
if ($Test) {
  run go @('test','-c','-o','bin/qingdan-test','.')
  $project = 'qingdan-test-' + [guid]::NewGuid().ToString('N').Substring(0,8)
  $opts = @('compose','-p',$project)
  try {
    run docker ($opts + @('run','--rm','--build','migrate'))
    run docker ($opts + @('run','--rm','--no-deps','-v',"${PSScriptRoot}/bin:/test:ro",'--entrypoint','/test/qingdan-test','qingdan-api','-test.v'))
  } finally {
    docker compose -p $project down -v
  }
} else {
  run docker @('compose','up','-d','--build')
}
