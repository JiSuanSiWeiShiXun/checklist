param([switch]$Test)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:GOOS='linux'; $env:GOARCH='amd64'; $env:CGO_ENABLED='0'
function run([string]$Command, [string[]]$Arguments) {
  & $Command @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Command failed ($LASTEXITCODE)" }
}
if ($env:QINGDAN_PROD_SECRET_DIR -or $env:QINGDAN_SECRET_DIR -or $env:COMPOSE_FILE -or $env:COMPOSE_PROJECT_NAME) { throw 'Use a clean shell for local development' }
$secretDir = Join-Path $PSScriptRoot '.secrets'
New-Item -Type Directory -Force $secretDir | Out-Null
foreach ($role in 'admin','app','issuer') {
  $file = Join-Path $secretDir $role
  if (!(Test-Path -LiteralPath $file)) {
    $bytes = New-Object byte[] 32
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    [IO.File]::WriteAllText($file,[BitConverter]::ToString($bytes).Replace('-',''))
  }
}
run go @('build','-trimpath','-o','bin/qingdan-api','.')
if ($Test) {
  run go @('test','-c','-o','bin/qingdan-test','.')
  $project = 'qingdan-test-' + [guid]::NewGuid().ToString('N').Substring(0,8)
  $opts = @('compose','-p',$project,'-f','compose.yaml','-f','compose.test.yaml')
  try {
    run docker ($opts + @('run','--rm','--build','migrate'))
    run docker ($opts + @('run','--rm','--no-deps','-v',"${PSScriptRoot}/bin:/test:ro",'--entrypoint','/test/qingdan-test','qingdan-api','-test.v'))
  } finally {
    docker compose -p $project down -v
    docker image rm "${project}-api:local" | Out-Null
  }
} else {
  run docker @('compose','up','-d','--build')
}
