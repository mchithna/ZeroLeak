# Post-process SAM build artifacts on Windows (no Docker):
# inject manylinux2014 x86_64 Pillow wheels into SanitizerWorkerFunction.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Dst = Join-Path $Root ".aws-sam\build\SanitizerWorkerFunction"
$Stage = "D:\tools\zeroleak-pillow-stage"

if (-not (Test-Path $Dst)) {
    throw "Build artifact missing: $Dst — run 'sam build' first"
}

Remove-Item -Recurse -Force $Stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $Stage | Out-Null

python -m pip install `
    --platform manylinux2014_x86_64 `
    --target=$Stage `
    --implementation cp `
    --python-version 3.12 `
    --only-binary=:all: `
    --upgrade `
    --no-cache-dir `
    "Pillow>=10.4.0"

if (Test-Path (Join-Path $Dst "PIL")) { Remove-Item -Recurse -Force (Join-Path $Dst "PIL") }
if (Test-Path (Join-Path $Dst "pillow.libs")) { Remove-Item -Recurse -Force (Join-Path $Dst "pillow.libs") }
Get-ChildItem $Dst -Directory | Where-Object { $_.Name -like "pillow-*.dist-info" } | Remove-Item -Recurse -Force

robocopy (Join-Path $Stage "PIL") (Join-Path $Dst "PIL") /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
if (Test-Path (Join-Path $Stage "pillow.libs")) {
    robocopy (Join-Path $Stage "pillow.libs") (Join-Path $Dst "pillow.libs") /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
}
Get-ChildItem $Stage -Directory | Where-Object { $_.Name -like "pillow-*.dist-info" } | ForEach-Object {
    robocopy $_.FullName (Join-Path $Dst $_.Name) /E /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
}

$so = Get-ChildItem (Join-Path $Dst "PIL") -Filter "_imaging*.so"
if (-not $so) { throw "Pillow .so binaries missing after inject" }
Write-Host "Injected $($so.Count) Pillow native modules into $Dst"
