# Builds dist\LimitRelay-Setup-x64.exe. Needs Inno Setup (iscc) and tar, both on GitHub's Windows machines.
$ErrorActionPreference = 'Stop'
$root = Resolve-Path "$PSScriptRoot\..\.."
Set-Location $root
$version = (Get-Content package.json | ConvertFrom-Json).version
$stage = "$root\build\windows"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory "$stage\app", "$stage\bin", "$stage\node", "$root\dist" -Force | Out-Null
foreach ($item in 'bin', 'src', 'hooks', 'types', 'plugin', '.claude-plugin', 'docs', 'package.json', 'LICENSE', 'NOTICE', 'TRADEMARKS.md', 'SECURITY.md', 'CODE_SIGNING.md', 'README.md', 'CHANGELOG.md') { Copy-Item $item "$stage\app\$item" -Recurse }

# Node.js itself, checked against the sums its own release publishes
$base = 'https://nodejs.org/dist/latest-v22.x'
$sums = (Invoke-WebRequest "$base/SHASUMS256.txt" -UseBasicParsing).Content -split "`n"
$line = $sums | Where-Object { $_ -match 'node-v[\d.]+-win-x64\.zip$' } | Select-Object -First 1
$want, $name = $line.Trim() -split '\s+'
Invoke-WebRequest "$base/$name" -OutFile "$root\build\$name" -UseBasicParsing
if ((Get-FileHash "$root\build\$name" -Algorithm SHA256).Hash -ne $want.ToUpper()) { throw 'Node.js checksum does not match' }
Expand-Archive "$root\build\$name" "$root\build\node-zip" -Force
$from = "$root\build\node-zip\$($name -replace '\.zip$')"
Copy-Item "$from\node.exe", "$from\LICENSE" "$stage\node"

foreach ($cmd in 'limitrelay', 'lmr') { Set-Content "$stage\bin\$cmd.cmd" '@"%~dp0..\node\node.exe" "%~dp0..\app\bin\limitrelay.js" %*' -Encoding Ascii }

$iscc = (Get-Command iscc -ErrorAction SilentlyContinue).Source
if (-not $iscc) { $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
if (-not (Test-Path $iscc)) { choco install innosetup -y --no-progress | Out-Null; $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" }
& $iscc /Qp "/DVersion=$version" "/DStage=$stage" "/DOut=$root\dist" packaging\windows\limitrelay.iss
if ($LASTEXITCODE -ne 0) { throw 'Inno Setup failed' }
Get-Item "$root\dist\LimitRelay-Setup-x64.exe"
