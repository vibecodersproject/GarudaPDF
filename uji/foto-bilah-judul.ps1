# Foto bilah judul GarudaPDF terpasang (termasuk tombol jendela Windows yang tidak ikut tangkapan CDP), tema terang & gelap.
# Pakai: powershell -File uji\foto-bilah-judul.ps1
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Runtime.InteropServices;
public class Jendela { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint f);
public struct RECT { public int Left, Top, Right, Bottom; } }
"@
$exe = 'C:\Program Files\GarudaPDF\GarudaPDF.exe'
foreach ($tema in 'terang', 'gelap') {
  $data = Join-Path $env:TEMP ("garudapdf-foto-" + $tema)
  Remove-Item $data -Recurse -Force -EA 0; New-Item -ItemType Directory $data | Out-Null
  [IO.File]::WriteAllText("$data\pengaturan.json", "{`"cekPembaruan`":false,`"tema`":`"$tema`",`"panel`":`"`"}")
  $p = Start-Process $exe -ArgumentList "--user-data-dir=`"$data`"", "`"$PSScriptRoot\contoh.pdf`"" -PassThru
  $h = [IntPtr]::Zero
  for ($i = 0; $i -lt 40 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 500; $p.Refresh(); $h = $p.MainWindowHandle }
  Start-Sleep -Seconds 4
  $r = New-Object Jendela+RECT; [void][Jendela]::GetWindowRect($h, [ref]$r)
  # PrintWindow merekam jendela GarudaPDF saja, walau tertutup jendela lain (bukan tangkapan layar)
  $w = $r.Right - $r.Left; $hh = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap $w, $hh
  $g = [System.Drawing.Graphics]::FromImage($bmp); $hdc = $g.GetHdc(); [void][Jendela]::PrintWindow($h, $hdc, 2); $g.ReleaseHdc($hdc); $g.Dispose()
  $pot = $bmp.Clone(([System.Drawing.Rectangle]::new(0, 0, $w, [Math]::Min(170, $hh))), $bmp.PixelFormat)
  $pot.Save("$PSScriptRoot\_jendela-$tema.png"); $pot.Dispose(); $bmp.Dispose()
  Stop-Process -Id $p.Id -Force -EA 0; Start-Sleep -Seconds 1
  Get-Process GarudaPDF -EA 0 | Where-Object { $_.StartTime -ge $p.StartTime } | Stop-Process -Force -EA 0
  Remove-Item $data -Recurse -Force -EA 0
  "$tema : $w x 130"
}
