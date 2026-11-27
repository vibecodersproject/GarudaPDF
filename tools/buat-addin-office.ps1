# Membuat add-in Office "GarudaPDF" (tab pita di Word, Excel, PowerPoint) ke build\office\:
#   GarudaPDF.dotm (Word STARTUP), GarudaPDF.xlam (Excel XLSTART), GarudaPDF.ppam (PowerPoint AddIns).
# Butuh Microsoft Office terpasang. Akses VBA project dinyalakan sementara (AccessVBOM) lalu dikembalikan.
# Pemakaian: powershell -NoProfile -File tools/buat-addin-office.ps1
$ErrorActionPreference = "Stop"
$akar = Split-Path -Parent $PSScriptRoot
$keluar = Join-Path $akar "build\office"
New-Item -ItemType Directory -Force $keluar | Out-Null
$ribbonXml = Get-Content (Join-Path $PSScriptRoot "office-customUI.xml") -Raw -Encoding UTF8
$vbaUmum = Get-Content (Join-Path $PSScriptRoot "office-umum.vba") -Raw -Encoding UTF8

function Set-VBOM($app, $nilai) {
  $k = "HKCU:\Software\Microsoft\Office\16.0\$app\Security"
  if (-not (Test-Path $k)) { New-Item $k -Force | Out-Null }
  $lama = (Get-ItemProperty $k -Name AccessVBOM -ErrorAction SilentlyContinue).AccessVBOM
  if ($null -eq $nilai) { Remove-ItemProperty $k -Name AccessVBOM -ErrorAction SilentlyContinue } else { Set-ItemProperty $k -Name AccessVBOM -Value $nilai -Type DWord }
  return $lama
}

# sisipkan customUI (tab pita) ke paket OPC (dotm/xlam/ppam = zip)
#   $tabRujukan: tab bawaan yang menjadi patokan letak (Word "TabReviewWord", Excel/PowerPoint "TabReview")
function Add-CustomUI($berkas, $tabRujukan) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::Open($berkas, [System.IO.Compression.ZipArchiveMode]::Update)
  try {
    $e = $zip.CreateEntry("customUI/customUI14.xml")
    $isi = $ribbonXml -replace 'insertAfterMso="[^"]*"', "insertAfterMso=""$tabRujukan"""
    $w = New-Object System.IO.StreamWriter($e.Open(), (New-Object System.Text.UTF8Encoding $false)); $w.Write($isi); $w.Dispose()
    $rels = $zip.GetEntry("_rels/.rels")
    $r = New-Object System.IO.StreamReader($rels.Open()); $xml = $r.ReadToEnd(); $r.Dispose()
    $rels.Delete()
    $xml = $xml -replace "</Relationships>", '<Relationship Id="rIdGarudaPDFUI" Type="http://schemas.microsoft.com/office/2007/relationships/ui/extensibility" Target="customUI/customUI14.xml"/></Relationships>'
    $e2 = $zip.CreateEntry("_rels/.rels")
    $w2 = New-Object System.IO.StreamWriter($e2.Open(), (New-Object System.Text.UTF8Encoding $false)); $w2.Write($xml); $w2.Dispose()
  } finally { $zip.Dispose() }
}

$kode = @{
  Word = $vbaUmum + @'

Public Sub GarudaPDFJadikan(control As IRibbonControl)
  If ActiveDocument.Path = "" Then MsgBox "Simpan dokumen dulu, lalu coba lagi.", vbInformation, "GarudaPDF": Exit Sub
  Dim tujuan As String: tujuan = GarudaPDFTujuan(ActiveDocument.FullName)
  ActiveDocument.ExportAsFixedFormat OutputFileName:=tujuan, ExportFormat:=17
  GarudaPDFBukaBerkas tujuan
End Sub
Public Sub GarudaPDFSimpan(control As IRibbonControl)
  If ActiveDocument.Path = "" Then MsgBox "Simpan dokumen dulu, lalu coba lagi.", vbInformation, "GarudaPDF": Exit Sub
  Dim tujuan As String: tujuan = GarudaPDFTujuan(ActiveDocument.FullName)
  ActiveDocument.ExportAsFixedFormat OutputFileName:=tujuan, ExportFormat:=17
  MsgBox "PDF disimpan:" & vbCrLf & tujuan, vbInformation, "GarudaPDF"
End Sub
'@
  Excel = $vbaUmum + @'

Public Sub GarudaPDFJadikan(control As IRibbonControl)
  If ActiveWorkbook.Path = "" Then MsgBox "Simpan buku kerja dulu, lalu coba lagi.", vbInformation, "GarudaPDF": Exit Sub
  Dim tujuan As String: tujuan = GarudaPDFTujuan(ActiveWorkbook.FullName)
  ActiveWorkbook.ExportAsFixedFormat Type:=0, Filename:=tujuan, OpenAfterPublish:=False
  GarudaPDFBukaBerkas tujuan
End Sub
Public Sub GarudaPDFSimpan(control As IRibbonControl)
  If ActiveWorkbook.Path = "" Then MsgBox "Simpan buku kerja dulu, lalu coba lagi.", vbInformation, "GarudaPDF": Exit Sub
  Dim tujuan As String: tujuan = GarudaPDFTujuan(ActiveWorkbook.FullName)
  ActiveWorkbook.ExportAsFixedFormat Type:=0, Filename:=tujuan, OpenAfterPublish:=False
  MsgBox "PDF disimpan:" & vbCrLf & tujuan, vbInformation, "GarudaPDF"
End Sub
'@
  PowerPoint = $vbaUmum + @'

Public Sub GarudaPDFJadikan(control As IRibbonControl)
  If ActivePresentation.Path = "" Then MsgBox "Simpan presentasi dulu, lalu coba lagi.", vbInformation, "GarudaPDF": Exit Sub
  Dim tujuan As String: tujuan = GarudaPDFTujuan(ActivePresentation.FullName)
  ActivePresentation.SaveCopyAs tujuan, 32
  GarudaPDFBukaBerkas tujuan
End Sub
Public Sub GarudaPDFSimpan(control As IRibbonControl)
  If ActivePresentation.Path = "" Then MsgBox "Simpan presentasi dulu, lalu coba lagi.", vbInformation, "GarudaPDF": Exit Sub
  Dim tujuan As String: tujuan = GarudaPDFTujuan(ActivePresentation.FullName)
  ActivePresentation.SaveCopyAs tujuan, 32
  MsgBox "PDF disimpan:" & vbCrLf & tujuan, vbInformation, "GarudaPDF"
End Sub
'@
}

# VBE mewajibkan akhiran baris CRLF: dengan LF saja, AddFromString membuat Office berputar tanpa henti (28 Okt 2026)
foreach ($k in @($kode.Keys)) { $kode[$k] = $kode[$k] -replace "`r?`n", "`r`n" }

$lamaVbom = @{}
foreach ($app in "Word", "Excel", "PowerPoint") { $lamaVbom[$app] = Set-VBOM $app 1 }
$gagal = @()
try {
  # ---- Word ----
  # Office dibiarkan terlihat: bila tersembunyi, VBComponents.Add macet selamanya (diuji 28 Okt 2026)
  $w = New-Object -ComObject Word.Application; $w.Visible = $true; $w.DisplayAlerts = 0; "Word: membuat modul..."
  try {
    $d = $w.Documents.Add(); "  dokumen dibuat"
    $m = $d.VBProject.VBComponents.Add(1); $m.Name = "GarudaPDF"; "  modul ditambah"
    $m.CodeModule.AddFromString($kode.Word); "  kode dimasukkan ($($m.CodeModule.CountOfLines) baris)"
    $p = Join-Path $keluar "GarudaPDF.dotm"; if (Test-Path $p) { Remove-Item $p -Force }
    $d.SaveAs2([string]$p, [int]15); "  tersimpan"   # wdFormatXMLTemplateMacroEnabled
    $d.Close(0)
    Add-CustomUI $p "TabReviewWord"; "Word: GarudaPDF.dotm OK"
  } catch { $gagal += "Word"; "Word GAGAL: $($_.Exception.Message)" } finally { $w.Quit() }

  # ---- Excel ----
  $x = New-Object -ComObject Excel.Application; $x.Visible = $true; $x.DisplayAlerts = $false; "Excel: membuat modul..."
  try {
    $b = $x.Workbooks.Add()
    $vp = $b.VBProject; if (-not $vp) { throw "Excel menolak akses proyek VBA (centang 'Trust access to the VBA project object model' di Trust Center Excel, lalu tutup Excel)" }
    $m = $vp.VBComponents.Add(1); $m.Name = "GarudaPDF"; $m.CodeModule.AddFromString($kode.Excel)
    $b.Title = "GarudaPDF"
    $p = Join-Path $keluar "GarudaPDF.xlam"; if (Test-Path $p) { Remove-Item $p -Force }
    $b.SaveAs([string]$p, [int]55)    # xlOpenXMLAddIn
    $b.Close($false)
    Add-CustomUI $p "TabReview"; "Excel: GarudaPDF.xlam OK"
  } catch { $gagal += "Excel"; "Excel GAGAL: $($_.Exception.Message)" } finally { $x.Quit() }

  # ---- PowerPoint ----
  # ppam berisi bagian kosong (0 byte) yang rusak bila zip-nya diedit langsung (PowerPoint lalu macet saat memuat),
  # jadi pita disisipkan ke .pptm perantara, lalu PowerPoint sendiri yang menulis .ppam akhir (28 Okt 2026)
  $pp = New-Object -ComObject PowerPoint.Application; "PowerPoint: membuat modul..."
  try {
    $pr = $pp.Presentations.Add(0)   # msoFalse: tanpa jendela
    $vp = $pr.VBProject; if (-not $vp) { throw "PowerPoint menolak akses proyek VBA (centang 'Trust access to the VBA project object model' di Trust Center PowerPoint)" }
    $m = $vp.VBComponents.Add(1); $m.Name = "GarudaPDF"; $m.CodeModule.AddFromString($kode.PowerPoint)
    $antara = Join-Path $env:TEMP "GarudaPDF-addin-antara.pptm"; if (Test-Path $antara) { Remove-Item $antara -Force }
    $pr.SaveAs([string]$antara, [int]25); "  pptm perantara tersimpan"   # ppSaveAsOpenXMLPresentationMacroEnabled
    $pr.Close()
    # sesi PowerPoint baru untuk langkah kedua: di sesi yang sama SaveAs ke ppam gagal
    $pp.Quit(); [Runtime.InteropServices.Marshal]::ReleaseComObject($pp) | Out-Null; Start-Sleep 3
    Add-CustomUI $antara "TabReview"; "  pita disisipkan"
    $pp = New-Object -ComObject PowerPoint.Application
    $pr = $pp.Presentations.Open([string]$antara, 0, 0, -1)   # dengan jendela: tanpa jendela PowerPoint crash
    $p = Join-Path $keluar "GarudaPDF.ppam"; if (Test-Path $p) { Remove-Item $p -Force }
    $pr.SaveAs([string]$p, [int]30)   # ppSaveAsOpenXMLAddin
    $pr.Close()
    Remove-Item $antara -Force -ErrorAction SilentlyContinue
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $z = [System.IO.Compression.ZipFile]::OpenRead($p); $adaUI = [bool]($z.Entries | Where-Object { $_.FullName -like "customUI/*" }); $z.Dispose()
    if (-not $adaUI) { throw "pita tidak ikut tersimpan di GarudaPDF.ppam" }
    "PowerPoint: GarudaPDF.ppam OK"
  } catch { $gagal += "PowerPoint"; "PowerPoint GAGAL: $($_.Exception.Message)" } finally { $pp.Quit() }
} finally {
  foreach ($app in "Word", "Excel", "PowerPoint") { Set-VBOM $app $lamaVbom[$app] | Out-Null }
}
Get-ChildItem $keluar | Select-Object Name, Length
if ($gagal.Count) { Write-Warning "Belum terbangun: $($gagal -join ', '). Jalankan lagi setelah izin VBA dinyalakan di aplikasi itu."; exit 1 }
