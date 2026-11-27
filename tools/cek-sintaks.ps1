# Cek sintaks semua berkas JS proyek (node --check). Pemakaian: powershell -File tools/cek-sintaks.ps1
$akar = Split-Path -Parent $PSScriptRoot
$salah = 0
foreach ($f in (Get-ChildItem "$akar\src" -Recurse -Include *.js, *.mjs) + (Get-ChildItem "$akar\uji" -Filter *.mjs)) {
  $r = node --check $f.FullName 2>&1
  if ($LASTEXITCODE -ne 0) { $salah++; Write-Host "SALAH $($f.FullName)"; $r | Select-Object -First 4 | ForEach-Object { Write-Host "  $_" } }
}
if ($salah -eq 0) { Write-Host "sintaks ok" } else { exit 1 }
