; GarudaPDF (dulu Eagle PDF, PDFku) — dipasang untuk semua pengguna di Program Files (perlu izin administrator).
; - mendaftarkan GarudaPDF sebagai aplikasi PDF di Windows (ProgID + Capabilities + RegisteredApplications) agar muncul
;   di Pengaturan › Aplikasi bawaan dan "Buka dengan"; Windows tidak mengizinkan aplikasi memaksa jadi bawaan sendiri
; - menu klik kanan Explorer "Ubah ke PDF dengan GarudaPDF" untuk gambar & dokumen Office
; - lokasi exe untuk add-in Office + tab "GarudaPDF" di Word/Excel/PowerPoint (per pengguna, untuk pengguna yang memasang)
; - mencopot Eagle PDF (nama lama, Program Files) agar tidak terpasang dua

; ProgID sengaja tetap bernama lama: pilihan "aplikasi bawaan .pdf" Windows terikat ke nama ProgID, jadi pengguna yang
; sudah menjadikan Eagle PDF bawaan tidak perlu menekan Set default lagi
!define GARUDA_PROGID "EaglePDF.Dokumen"
!define GARUDA_KUNCI_EAGLE "Software\Microsoft\Windows\CurrentVersion\Uninstall\9f31d129-ff9b-5845-8d18-33d2729fcdeb"

!macro GarudaMenu ext
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${ext}\shell\GarudaPDFKePdf" "" "Ubah ke PDF dengan GarudaPDF"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${ext}\shell\GarudaPDFKePdf" "Icon" '"$INSTDIR\GarudaPDF.exe",0'
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${ext}\shell\GarudaPDFKePdf\command" "" '"$INSTDIR\GarudaPDF.exe" --ke-pdf "%1"'
!macroend
!macro GarudaHapus ext
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\${ext}\shell\GarudaPDFKePdf"
!macroend

!macro customInstall
  ; --- versi lama ---
  ; Eagle PDF (nama lama, Program Files): pencopotnya ditunggu sampai selesai (_?=) karena ia menghapus ProgID yang
  ; dipakai ulang di bawah. Pengaturannya di %APPDATA%\Eagle PDF tetap ada dan disalin GarudaPDF saat pertama dibuka.
  IfFileExists "$PROGRAMFILES64\EaglePDF\Uninstall EaglePDF.exe" 0 garudaLamaSelesai
    DetailPrint "Mencopot Eagle PDF versi lama..."
    ExecWait '"$PROGRAMFILES64\EaglePDF\Uninstall EaglePDF.exe" /allusers /S _?=$PROGRAMFILES64\EaglePDF'
    Delete "$PROGRAMFILES64\EaglePDF\Uninstall EaglePDF.exe"
    RMDir /r "$PROGRAMFILES64\EaglePDF"
    DeleteRegKey SHCTX "${GARUDA_KUNCI_EAGLE}"
    DeleteRegValue SHCTX "Software\RegisteredApplications" "Eagle PDF"
  garudaLamaSelesai:

  ; --- aplikasi PDF terdaftar di Windows ---
  WriteRegStr SHCTX "Software\Classes\${GARUDA_PROGID}" "" "Dokumen PDF"
  WriteRegStr SHCTX "Software\Classes\${GARUDA_PROGID}" "FriendlyTypeName" "Dokumen PDF"
  WriteRegStr SHCTX "Software\Classes\${GARUDA_PROGID}\DefaultIcon" "" '"$INSTDIR\GarudaPDF.exe",0'
  WriteRegStr SHCTX "Software\Classes\${GARUDA_PROGID}\shell\open" "FriendlyAppName" "GarudaPDF"
  WriteRegStr SHCTX "Software\Classes\${GARUDA_PROGID}\shell\open\command" "" '"$INSTDIR\GarudaPDF.exe" "%1"'
  WriteRegStr SHCTX "Software\Classes\.pdf\OpenWithProgids" "${GARUDA_PROGID}" ""
  WriteRegStr SHCTX "Software\Classes\Applications\GarudaPDF.exe\SupportedTypes" ".pdf" ""
  WriteRegStr SHCTX "Software\Classes\Applications\GarudaPDF.exe" "FriendlyAppName" "GarudaPDF"
  WriteRegStr SHCTX "Software\GarudaPDF\Capabilities" "ApplicationName" "GarudaPDF"
  WriteRegStr SHCTX "Software\GarudaPDF\Capabilities" "ApplicationDescription" "Baca, coret, edit, komentar, tanda tangan, OCR, dan cetak PDF"
  WriteRegStr SHCTX "Software\GarudaPDF\Capabilities" "ApplicationIcon" '"$INSTDIR\GarudaPDF.exe",0'
  WriteRegStr SHCTX "Software\GarudaPDF\Capabilities\FileAssociations" ".pdf" "${GARUDA_PROGID}"
  WriteRegStr SHCTX "Software\RegisteredApplications" "GarudaPDF" "Software\GarudaPDF\Capabilities"

  !insertmacro GarudaMenu ".png"
  !insertmacro GarudaMenu ".jpg"
  !insertmacro GarudaMenu ".jpeg"
  !insertmacro GarudaMenu ".doc"
  !insertmacro GarudaMenu ".docx"
  !insertmacro GarudaMenu ".rtf"
  !insertmacro GarudaMenu ".odt"
  !insertmacro GarudaMenu ".xls"
  !insertmacro GarudaMenu ".xlsx"
  !insertmacro GarudaMenu ".csv"
  !insertmacro GarudaMenu ".ppt"
  !insertmacro GarudaMenu ".pptx"

  ; lokasi GarudaPDF.exe untuk add-in Office (makro membaca HKCU\Software\GarudaPDF\Exe, cadangan HKLM)
  WriteRegStr HKCU "Software\GarudaPDF" "Exe" "$INSTDIR\GarudaPDF.exe"
  WriteRegStr SHCTX "Software\GarudaPDF" "Exe" "$INSTDIR\GarudaPDF.exe"
  WriteRegStr SHCTX "Software\GarudaPDF" "InstallDir" "$INSTDIR"

  ; tab "GarudaPDF" di Word/Excel/PowerPoint: folder startup Office milik pengguna yang memasang
  SetShellVarContext current
  IfFileExists "$INSTDIR\resources\office\GarudaPDF.dotm" 0 +3
    CreateDirectory "$APPDATA\Microsoft\Word\STARTUP"
    CopyFiles /SILENT "$INSTDIR\resources\office\GarudaPDF.dotm" "$APPDATA\Microsoft\Word\STARTUP\GarudaPDF.dotm"
  IfFileExists "$INSTDIR\resources\office\GarudaPDF.xlam" 0 +3
    CreateDirectory "$APPDATA\Microsoft\Excel\XLSTART"
    CopyFiles /SILENT "$INSTDIR\resources\office\GarudaPDF.xlam" "$APPDATA\Microsoft\Excel\XLSTART\GarudaPDF.xlam"
  IfFileExists "$INSTDIR\resources\office\GarudaPDF.ppam" 0 +6
    CreateDirectory "$APPDATA\Microsoft\AddIns"
    CopyFiles /SILENT "$INSTDIR\resources\office\GarudaPDF.ppam" "$APPDATA\Microsoft\AddIns\GarudaPDF.ppam"
    ; PowerPoint hanya memuat add-in dari kunci ber-versi (16.0 = Office 2016/2019/2021/365)
    WriteRegStr HKCU "Software\Microsoft\Office\16.0\PowerPoint\AddIns\GarudaPDF" "Path" "$APPDATA\Microsoft\AddIns\GarudaPDF.ppam"
    WriteRegDWORD HKCU "Software\Microsoft\Office\16.0\PowerPoint\AddIns\GarudaPDF" "AutoLoad" 1
  ; sisa add-in nama lama di akun ini
  Delete "$APPDATA\Microsoft\Word\STARTUP\EaglePDF.dotm"
  Delete "$APPDATA\Microsoft\Excel\XLSTART\EaglePDF.xlam"
  Delete "$APPDATA\Microsoft\AddIns\EaglePDF.ppam"
  DeleteRegKey HKCU "Software\Microsoft\Office\16.0\PowerPoint\AddIns\EaglePDF"
  DeleteRegKey HKCU "Software\EaglePDF"
  Delete "$APPDATA\Microsoft\Word\STARTUP\PDFku.dotm"
  Delete "$APPDATA\Microsoft\Excel\XLSTART\PDFku.xlam"
  Delete "$APPDATA\Microsoft\AddIns\PDFku.ppam"
  DeleteRegKey HKCU "Software\Microsoft\Office\16.0\PowerPoint\AddIns\PDFku"
  SetShellVarContext all

  ; Explorer membaca ulang asosiasi berkas
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  !insertmacro GarudaHapus ".png"
  !insertmacro GarudaHapus ".jpg"
  !insertmacro GarudaHapus ".jpeg"
  !insertmacro GarudaHapus ".doc"
  !insertmacro GarudaHapus ".docx"
  !insertmacro GarudaHapus ".rtf"
  !insertmacro GarudaHapus ".odt"
  !insertmacro GarudaHapus ".xls"
  !insertmacro GarudaHapus ".xlsx"
  !insertmacro GarudaHapus ".csv"
  !insertmacro GarudaHapus ".ppt"
  !insertmacro GarudaHapus ".pptx"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "GarudaPDF"
  DeleteRegValue SHCTX "Software\Classes\.pdf\OpenWithProgids" "${GARUDA_PROGID}"
  DeleteRegKey SHCTX "Software\Classes\${GARUDA_PROGID}"
  DeleteRegKey SHCTX "Software\Classes\Applications\GarudaPDF.exe"
  DeleteRegKey SHCTX "Software\GarudaPDF"
  DeleteRegKey HKCU "Software\GarudaPDF"
  SetShellVarContext current
  Delete "$APPDATA\Microsoft\Word\STARTUP\GarudaPDF.dotm"
  Delete "$APPDATA\Microsoft\Excel\XLSTART\GarudaPDF.xlam"
  Delete "$APPDATA\Microsoft\AddIns\GarudaPDF.ppam"
  DeleteRegKey HKCU "Software\Microsoft\Office\16.0\PowerPoint\AddIns\GarudaPDF"
  SetShellVarContext all
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
