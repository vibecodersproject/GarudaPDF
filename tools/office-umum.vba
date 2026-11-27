Option Explicit
' GarudaPDF — makro bersama untuk tab pita "GarudaPDF" di Word/Excel/PowerPoint.
' Lokasi GarudaPDF.exe dibaca dari registri (ditulis installer); cadangan: folder pemasangan bawaan.

Private Function GarudaPDFExe() As String
  Dim sh As Object: Set sh = CreateObject("WScript.Shell")
  On Error Resume Next
  GarudaPDFExe = sh.RegRead("HKCU\Software\GarudaPDF\Exe")
  If GarudaPDFExe = "" Then GarudaPDFExe = sh.RegRead("HKLM\Software\GarudaPDF\Exe")
  On Error GoTo 0
  If GarudaPDFExe = "" Then GarudaPDFExe = Environ("ProgramFiles") & "\GarudaPDF\GarudaPDF.exe"
  If Dir(GarudaPDFExe) = "" Then GarudaPDFExe = Environ("LOCALAPPDATA") & "\Programs\GarudaPDF\GarudaPDF.exe"
End Function

Private Function GarudaPDFTujuan(ByVal berkas As String) As String
  Dim k As Long: k = InStrRev(berkas, ".")
  If k > 0 Then GarudaPDFTujuan = Left(berkas, k - 1) & ".pdf" Else GarudaPDFTujuan = berkas & ".pdf"
End Function

Private Sub GarudaPDFBukaBerkas(ByVal pdf As String)
  Dim exe As String: exe = GarudaPDFExe()
  If Dir(exe) = "" Then MsgBox "PDF disimpan:" & vbCrLf & pdf & vbCrLf & vbCrLf & "GarudaPDF tidak ditemukan di " & exe, vbInformation, "GarudaPDF": Exit Sub
  Shell """" & exe & """ """ & pdf & """", vbNormalFocus
End Sub

Public Sub GarudaPDFBuka(control As IRibbonControl)
  Dim exe As String: exe = GarudaPDFExe()
  If Dir(exe) = "" Then MsgBox "GarudaPDF tidak ditemukan di " & exe, vbExclamation, "GarudaPDF": Exit Sub
  Shell """" & exe & """", vbNormalFocus
End Sub
