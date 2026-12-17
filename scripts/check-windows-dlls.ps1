# Stops the Windows build (before anything is published) if the app needs a DLL that neither comes
# with Windows nor goes in the installer: the build machine has every runtime installed, so a
# missing one would only show up on someone else's computer.
$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot ".."
$exe = Join-Path $root "src-tauri\target\release\collector.exe"
$bundled = Get-ChildItem (Join-Path $root "src-tauri\windows-dlls") -Filter *.dll
$names = @($bundled | ForEach-Object { $_.Name.ToLower() })

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$dumpbin = & $vswhere -latest -products * -find "VC\Tools\MSVC\*\bin\Hostx64\x64\dumpbin.exe" | Select-Object -Last 1
if (-not $dumpbin) { throw "dumpbin not found" }

# Not part of Windows, though installed on the build machine: they must be in the installer.
$redist = '^(msvcp|msvcr|vcruntime|vcomp|vccorlib|concrt|mfc|atl)\d+|^directml\.dll$'
$missing = @()
foreach ($file in @((Get-Item $exe)) + $bundled) {
  $deps = & $dumpbin /nologo /dependents $file.FullName | ForEach-Object { if ($_ -match '^\s+(\S+\.dll)\s*$') { $Matches[1].ToLower() } }
  if ($LASTEXITCODE -ne 0) { throw "dumpbin failed on $($file.Name)" }
  if ($file.Name -eq "collector.exe" -and -not $deps) { throw "Could not read what collector.exe needs" }
  Write-Host "$($file.Name): $($deps -join ', ')"
  foreach ($d in $deps) {
    if ($names -contains $d) { continue }
    $inWindows = $d -match '^(api|ext)-ms-' -or (Test-Path (Join-Path $env:SystemRoot "System32\$d"))
    if ($d -match $redist -or -not $inWindows) { $missing += "$($file.Name) needs $d" }
  }
}
if ($missing) { throw "DLLs missing from the installer:`n$($missing -join "`n")" }
Write-Host "Every DLL comes with Windows or with the app."
