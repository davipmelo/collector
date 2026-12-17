# Gathers the DLLs the Windows app needs beside it, so it runs on a computer without the Visual
# C++ Redistributable: Microsoft's C++ runtime (ONNX Runtime, the local AI's engine, is built to
# use it as DLLs) and the DirectML version ONNX Runtime asks for (Windows brings an older one).
# Run by the release workflow before the build; tauri.windows-release.conf.json bundles the folder.
$ErrorActionPreference = "Stop"
# Keep in step with ONNX Runtime's packages.config when `ort` is updated (1.31 asks for this one).
$directML = "1.15.4"

$out = Join-Path $PSScriptRoot "..\src-tauri\windows-dlls"
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory $out | Out-Null

# The C++ runtime, from the Visual Studio on this machine (its newest redistributable folder).
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs = & $vswhere -latest -products * -property installationPath
if (-not $vs) { throw "Visual Studio not found" }
$crt = Get-ChildItem "$vs\VC\Redist\MSVC\*\x64\Microsoft.VC*.CRT" -Directory |
  Where-Object { $_.Parent.Parent.Name -match '^\d+(\.\d+)+$' } |
  Sort-Object { [version]$_.Parent.Parent.Name } |
  Select-Object -Last 1
if (-not $crt) { throw "The C++ runtime DLLs were not found in $vs" }
Copy-Item "$($crt.FullName)\msvcp140*.dll", "$($crt.FullName)\vcruntime140*.dll" $out

# DirectML, from its NuGet package.
$tmp = Join-Path ([IO.Path]::GetTempPath()) "directml-$([guid]::NewGuid())"
New-Item -ItemType Directory $tmp | Out-Null
$zip = Join-Path $tmp "directml.zip"
Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.ai.directml/$directML/microsoft.ai.directml.$directML.nupkg" -OutFile $zip
Expand-Archive $zip (Join-Path $tmp "pkg")
Copy-Item (Join-Path $tmp "pkg\bin\x64-win\DirectML.dll") $out
Remove-Item $tmp -Recurse -Force

# Only files signed by Microsoft go into the app.
foreach ($f in Get-ChildItem $out -Filter *.dll) {
  $sig = Get-AuthenticodeSignature $f.FullName
  if ($sig.Status -ne "Valid" -or $sig.SignerCertificate.Subject -notmatch "O=Microsoft Corporation") {
    throw "$($f.Name) is not signed by Microsoft ($($sig.Status))"
  }
  Write-Host "$($f.Name) $($f.VersionInfo.FileVersion)"
}
