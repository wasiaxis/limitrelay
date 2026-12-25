# LimitRelay installer for Windows.
#   irm https://raw.githubusercontent.com/wasiaxis/limitrelay/main/install.ps1 | iex
# Options (environment): LIMITRELAY_VERSION, LIMITRELAY_INSTALL_DIR
& {
  $ErrorActionPreference = 'Stop'
  $repo = 'wasiaxis/limitrelay'
  $dir = if ($env:LIMITRELAY_INSTALL_DIR) { $env:LIMITRELAY_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'limitrelay' }
  function Ok($t) { Write-Host '  ' -NoNewline; Write-Host ([char]0x2713) -ForegroundColor Green -NoNewline; Write-Host " $t" }

  function Art($t) { $t.Replace('#', [string][char]0x2588).Replace('^', [string][char]0x2580).Replace('v', [string][char]0x2584) }
  Write-Host ''
  Write-Host (Art '  #    # #v v# # ^#^   #^v #^^ #    v^v # #') -ForegroundColor Cyan
  Write-Host (Art '  #    # # ^ # #  #    #^v #^^ #    #^#  #') -ForegroundColor Blue
  Write-Host (Art '  ^^^  ^ ^   ^ ^  ^    ^ ^ ^^^ ^^^  ^ ^  ^') -ForegroundColor Magenta
  Write-Host "`n  AI coding limits in sight. Work that never stops at one." -NoNewline; Write-Host "  by WasiAxis`n" -ForegroundColor DarkGray

  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 18 or newer is needed first. Run: winget install OpenJS.NodeJS.LTS  (or get it from https://nodejs.org), open a new PowerShell and run this again.' }
  if ([int](node -p "process.versions.node.split('.')[0]") -lt 18) { throw 'Node.js 18 or newer is needed' }
  Ok "Node.js $(node -v)"

  $version = $env:LIMITRELAY_VERSION
  if (-not $version) {
    # the newest release's checksum file names its version; no API, so no rate limit
    $sums = Join-Path ([IO.Path]::GetTempPath()) "limitrelay-$([Guid]::NewGuid())"
    Invoke-WebRequest "https://github.com/$repo/releases/latest/download/SHA256SUMS" -OutFile $sums -UseBasicParsing
    if ((Get-Content $sums -Raw) -match 'limitrelay-(\d+\.\d+\.\d+)\.zip') { $version = $Matches[1] }
    Remove-Item $sums
    if (-not $version) { throw 'Could not find the newest release' }
  }
  $name = "limitrelay-$version.zip"
  $base = "https://github.com/$repo/releases/download/v$version"
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ([Guid]::NewGuid())
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    Invoke-WebRequest "$base/$name" -OutFile "$tmp\$name" -UseBasicParsing
    Invoke-WebRequest "$base/SHA256SUMS" -OutFile "$tmp\SHA256SUMS" -UseBasicParsing
    Ok "downloaded $version"
    $want = ((Get-Content "$tmp\SHA256SUMS" | Where-Object { $_ -like "* $name" }) -split ' ')[0]
    if (-not $want -or (Get-FileHash "$tmp\$name" -Algorithm SHA256).Hash -ne $want.ToUpper()) { throw 'Checksum does not match; nothing was installed' }
    Ok 'checksum verified'
    Expand-Archive "$tmp\$name" -DestinationPath $tmp
    New-Item -ItemType Directory "$dir\bin" -Force | Out-Null
    # the old version is moved aside, not deleted first: if anything fails it is put back
    if (Test-Path "$dir\current.old") { Remove-Item "$dir\current.old" -Recurse -Force }
    if (Test-Path "$dir\current") { Move-Item "$dir\current" "$dir\current.old" }
    try { Move-Item "$tmp\limitrelay-$version" "$dir\current" }
    catch {
      if (Test-Path "$dir\current") { Remove-Item "$dir\current" -Recurse -Force }
      if (Test-Path "$dir\current.old") { Move-Item "$dir\current.old" "$dir\current" }
      throw
    }
    Remove-Item "$dir\current.old" -Recurse -Force -ErrorAction SilentlyContinue
    Set-Content "$dir\bin\limitrelay.cmd" '@node "%~dp0..\current\bin\limitrelay.js" %*' -Encoding Ascii
    Set-Content "$dir\bin\lmr.cmd" '@node "%~dp0..\current\bin\limitrelay.js" %*' -Encoding Ascii
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

  $path = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (($path -split ';') -notcontains "$dir\bin") { [Environment]::SetEnvironmentVariable('Path', "$path;$dir\bin", 'User') }
  $env:Path = "$env:Path;$dir\bin"
  Ok "installed to $dir"
  # installed some other way too (npm, Scoop, the setup file): offer to keep one copy
  node "$dir\current\bin\limitrelay.js" copies ask
  Write-Host "`n  Next" -ForegroundColor Cyan
  Write-Host '    1  limitrelay setup'
  Write-Host "    2  open a new terminal`n"
}
