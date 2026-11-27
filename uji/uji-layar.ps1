# Jalankan PDFku dalam mode uji: buka contoh.pdf, coret otomatis, simpan contoh-hasil-uji.pdf, tangkap layar.
# Pemakaian: powershell -File uji/uji-layar.ps1 [tema]   (tema: terang|gelap|sepia)
#   -Pdf <berkas>: PDF lain (mis. salinan dokumen nyata); hasil uji "-hasil-uji.pdf" ditulis di sebelahnya
param([string]$Tema = "", [string]$Pdf = "")
$akar = Split-Path -Parent $PSScriptRoot
$keluar = Join-Path $akar ("uji\_layar" + ($(if ($Tema) { "-$Tema" } else { "" })) + ".png")
$bawaan = if ($Tema -eq "edit") { "uji\formulir.pdf" } elseif ($Tema -eq "ocr") { "uji\scan.pdf" } elseif ($Tema -like "editteks*") { "uji\contoh-arial.pdf" } else { "uji\contoh.pdf" }
$berkasPdf = if ($Pdf) { $Pdf } else { Join-Path $akar $bawaan }
$arg = @(".", "--uji-screenshot", $berkasPdf, $keluar)
if ($Tema) { $arg += $Tema }
Set-Location $akar
$p = Start-Process -FilePath (Join-Path $akar "node_modules\.bin\electron.cmd") -ArgumentList $arg -RedirectStandardOutput "uji\_log.txt" -RedirectStandardError "uji\_err.txt" -PassThru -NoNewWindow
$p.WaitForExit(60000) | Out-Null
if (-not $p.HasExited) { Write-Host "masih jalan, dimatikan"; Stop-Process -Id $p.Id -Force }
Get-Content uji\_log.txt | Select-String -Pattern "UJI|rror|tangkapan|gone"
Get-Content uji\_err.txt | Select-Object -First 10
