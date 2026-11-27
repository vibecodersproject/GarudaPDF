// Konversi PDF → gambar, Word, Excel, PowerPoint. Berjalan di proses utama; data halaman diminta ke mesin PDF.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFile } = require("node:child_process");

function tulis(p, bytes) { fs.writeFileSync(p, Buffer.from(bytes)); }
function hapusNanti(p, coba = 10) {
  try { fs.unlinkSync(p); } catch (e) { if (e.code !== "ENOENT" && coba > 0) setTimeout(() => hapusNanti(p, coba - 1), 1500); }
}
function tmpBerkas(akhiran) { return path.join(os.tmpdir(), `pdfku-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${akhiran}`); }

// ---------- gambar ----------
async function keGambar(mesin, { id, indices, dpi, format, kualitas, folder, namaDasar }, kemajuan) {
  const lebar = String(Math.max(...indices) + 1).length;
  const hasil = [];
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const { bytes } = await mesin("renderGambar", { id, page: i, dpi, format, kualitas, denganAnotasi: true });
    const p = path.join(folder, `${namaDasar}-hal${String(i + 1).padStart(lebar, "0")}.${format === "jpg" ? "jpg" : "png"}`);
    tulis(p, bytes); hasil.push(p);
    kemajuan && kemajuan(k + 1, indices.length);
  }
  return hasil;
}

// ---------- Word lewat Microsoft Word terpasang (fitur "PDF Reflow" Word) ----------
let adaWordCache = null;
function adaWord() {
  if (adaWordCache !== null) return Promise.resolve(adaWordCache);
  return new Promise(res => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "try { $w = New-Object -ComObject Word.Application -ErrorAction Stop; $w.Quit(); 'ada' } catch { 'tidak' }"], { timeout: 30000, windowsHide: true }, (e, out) => {
      adaWordCache = !e && /ada/.test(String(out)); res(adaWordCache);
    });
  });
}
// Word bisa menampilkan dialog "Word akan mengonversi PDF…" yang menunggu klik OK. Karena itu Word dibuat terlihat
// (pengguna bisa menekan OK & mencentang "jangan tampilkan lagi"). Bila macet melewati batas waktu, hanya proses
// Word yang dibuat oleh konversi ini (dicatat PID-nya) yang dihentikan — Word milik pengguna tidak disentuh.
// matikan kotak "Word akan mengonversi PDF…" (pengaturan Word sendiri, per pengguna) agar konversi tidak menunggu klik OK
function matikanPeringatanPdfWord() {
  return new Promise(res => {
    execFile("reg.exe", ["add", "HKCU\\Software\\Microsoft\\Office\\16.0\\Word\\Options", "/v", "DisableConvertPdfWarning", "/t", "REG_DWORD", "/d", "1", "/f"], { timeout: 10000, windowsHide: true }, () => res());
  });
}
function lewatWord(pdfPath, docxPath, batasMs = 3 * 60 * 1000) {
  const berkasPid = tmpBerkas(".pid");
  const skrip = [
    "$ErrorActionPreference = 'Stop'",
    "$sebelum = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object Id)",
    "$w = New-Object -ComObject Word.Application",
    "$baru = @(Get-Process WINWORD -ErrorAction SilentlyContinue | Where-Object { $sebelum -notcontains $_.Id } | ForEach-Object Id)",
    "Set-Content -Path $env:PDFKU_PID -Value ($baru -join ',')",
    "$w.Visible = $false; $w.DisplayAlerts = 0",
    "try {",
    "  $d = $w.Documents.Open($env:PDFKU_SUMBER, $false, $true, $false)",
    "  $d.SaveAs2($env:PDFKU_TUJUAN, 16)",
    "  $d.Close(0)",
    "} finally { $w.Quit() }",
  ].join("\n");
  return new Promise((res, rej) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", skrip], {
      timeout: batasMs, windowsHide: true, env: { ...process.env, PDFKU_SUMBER: pdfPath, PDFKU_TUJUAN: docxPath, PDFKU_PID: berkasPid },
    }, (e, _out, err) => {
      let pid = ""; try { pid = fs.readFileSync(berkasPid, "utf8").trim(); fs.unlinkSync(berkasPid); } catch {}
      if (e && e.killed && pid) { for (const p of pid.split(",").filter(Boolean)) { try { process.kill(+p); } catch {} } }
      if (e || !fs.existsSync(docxPath)) rej(new Error(e && e.killed ? "Word tidak merespons (mungkin menunggu konfirmasi)" : "Word gagal mengonversi" + (err ? ": " + String(err).split("\n")[0] : "")));
      else res();
    });
  });
}

// ---------- Word bawaan (docx): teks per baris, ukuran & tebal huruf dipertahankan ----------
async function wordBawaan(mesin, id, n, tujuan, kemajuan) {
  const { Document, Packer, Paragraph, TextRun, PageBreak } = require("docx");
  const anak = [];
  for (let i = 0; i < n; i++) {
    const t = await mesin("teksTata", { id, page: i });
    let yLalu = null;
    for (const b of t.baris) {
      const jarak = yLalu == null ? 0 : b.y - yLalu;
      yLalu = b.y;
      anak.push(new Paragraph({
        spacing: { before: jarak > b.size * 2 ? Math.round((jarak - b.size * 1.2) * 10) : 0, after: 0 },
        children: b.sel.flatMap((s, k) => [...(k ? [new TextRun({ text: "\t" })] : []), new TextRun({ text: s.teks, bold: b.bold, size: Math.max(12, Math.round(b.size * 2)) })]),
      }));
    }
    if (i < n - 1) anak.push(new Paragraph({ children: [new PageBreak()] }));
    kemajuan && kemajuan(i + 1, n);
  }
  const doc = new Document({ creator: "GarudaPDF", sections: [{ children: anak }] });
  tulis(tujuan, await Packer.toBuffer(doc));
}

async function keWord(mesin, { id, n, tujuan, pakaiWord, batasMs }, kemajuan) {
  let alasan = "";
  if (pakaiWord !== false && await adaWord()) {
    const tmp = tmpBerkas(".pdf");
    try {
      tulis(tmp, (await mesin("bytesPolos", { id })).bytes);
      kemajuan && kemajuan(0, 1, "Microsoft Word sedang mengonversi…");
      await matikanPeringatanPdfWord();
      await lewatWord(tmp, tujuan, batasMs);
      return { cara: "word" };
    } catch (e) {
      alasan = e.message; // jatuh ke cara bawaan
    } finally { hapusNanti(tmp); } // salinan tanpa sandi: hapus walau Word belum melepas berkasnya
  }
  await wordBawaan(mesin, id, n, tujuan, kemajuan);
  return { cara: "bawaan", alasan };
}

// teks sel → angka bila jelas angka. Format Indonesia: titik = ribuan, koma = desimal ("1.500" = 1500, "2,5" = 2.5).
// Nol di depan (no. HP, kode "007") dan angka sangat panjang (NIK/no. rekening) tetap teks.
function keAngka(t) {
  t = String(t).trim();
  if (/^-?0\d/.test(t) || t.replace(/\D/g, "").length > 15) return null;
  if (/^-?\d+$/.test(t)) return Number(t);
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^-?\d+,\d+$/.test(t)) return Number(t.replace(",", "."));
  return null;
}

// ---------- Excel: satu sheet per halaman, kolom dari posisi teks ----------
async function keExcel(mesin, { id, indices, tujuan }, kemajuan) {
  const ExcelJS = require("exceljs");
  const wb = new ExcelJS.Workbook(); wb.creator = "GarudaPDF";
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const t = await mesin("teksTata", { id, page: i });
    const ws = wb.addWorksheet(`Hal ${i + 1}`);
    // kelompokkan posisi x sel menjadi kolom
    const xs = t.baris.flatMap(b => b.sel.map(s => s.x)).sort((a, b) => a - b);
    const kolom = [];
    for (const x of xs) { if (!kolom.length || x - kolom[kolom.length - 1].maks > 12) kolom.push({ min: x, maks: x }); else kolom[kolom.length - 1].maks = x; }
    const kolomDari = (x) => { let terbaik = 0, jarak = Infinity; kolom.forEach((c, j) => { const d = x < c.min ? c.min - x : x > c.maks ? x - c.maks : 0; if (d < jarak) { jarak = d; terbaik = j; } }); return terbaik; };
    for (const b of t.baris) {
      const row = ws.addRow([]);
      let terakhir = -1;
      for (const s of b.sel) {
        let c = kolomDari(s.x); if (c <= terakhir) c = terakhir + 1; terakhir = c;
        const angka = keAngka(s.teks);
        const cell = row.getCell(c + 1);
        cell.value = angka != null && !isNaN(angka) ? angka : s.teks;
        if (b.bold) cell.font = { bold: true };
      }
    }
    // sheet kosong (halaman gambar/scan): columns = null
    (ws.columns || []).forEach(col => { let m = 6; col.eachCell({ includeEmpty: false }, c => { m = Math.max(m, String(c.value).length); }); col.width = Math.min(60, m + 2); });
    kemajuan && kemajuan(k + 1, indices.length);
  }
  await wb.xlsx.writeFile(tujuan);
}

// ---------- PowerPoint: satu halaman = satu slide (gambar) ----------
async function kePpt(mesin, { id, indices, pages, tujuan }, kemajuan) {
  const PptxGenJS = require("pptxgenjs");
  const pptx = new PptxGenJS();
  const p0 = pages[indices[0]];
  pptx.defineLayout({ name: "PDF", width: p0.w / 72, height: p0.h / 72 });
  pptx.layout = "PDF";
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k];
    const { bytes } = await mesin("renderGambar", { id, page: i, dpi: 150, format: "jpg", kualitas: 88, denganAnotasi: true });
    const slide = pptx.addSlide();
    const pg = pages[i];
    // halaman berbeda ukuran: muat di slide, tengah
    const W = p0.w / 72, H = p0.h / 72, w = pg.w / 72, h = pg.h / 72, s = Math.min(W / w, H / h);
    slide.addImage({ data: "data:image/jpeg;base64," + Buffer.from(bytes).toString("base64"), x: (W - w * s) / 2, y: (H - h * s) / 2, w: w * s, h: h * s });
    kemajuan && kemajuan(k + 1, indices.length);
  }
  tulis(tujuan, await pptx.write({ outputType: "nodebuffer" }));
}

// ---------- Office → PDF lewat Word/Excel/PowerPoint terpasang (COM) ----------
const EKSTENSI_OFFICE = { ".doc": "word", ".docx": "word", ".rtf": "word", ".odt": "word", ".xls": "excel", ".xlsx": "excel", ".csv": "excel", ".ppt": "ppt", ".pptx": "ppt" };
const EKSTENSI_GAMBAR = new Set([".png", ".jpg", ".jpeg"]);
function jenisSumberPdf(p) { const e = path.extname(p).toLowerCase(); return EKSTENSI_OFFICE[e] || (EKSTENSI_GAMBAR.has(e) ? "gambar" : null); }
// Banyak berkas sekaligus memakai SATU instance Office (tersembunyi) — tidak ada jendela/kotak dialog bermunculan.
// pasangan: [{sumber, tujuan}, …]. Berkas yang gagal dicatat di hasil, tidak menghentikan yang lain.
function officeKePdf(jenis, pasangan, batasMs = 6 * 60 * 1000) {
  const berkasPid = tmpBerkas(".pid"), berkasDaftar = tmpBerkas(".json"), berkasHasil = tmpBerkas(".hasil.json");
  fs.writeFileSync(berkasDaftar, JSON.stringify(pasangan));
  const nama = { word: "WINWORD", excel: "EXCEL", ppt: "POWERPNT" }[jenis];
  const buat = {
    word: "$app = New-Object -ComObject Word.Application; $app.Visible = $false; $app.DisplayAlerts = 0",
    excel: "$app = New-Object -ComObject Excel.Application; $app.Visible = $false; $app.DisplayAlerts = $false",
    ppt: "$app = New-Object -ComObject PowerPoint.Application",
  }[jenis];
  const satu = {
    word: "$d = $app.Documents.Open($p.sumber, $false, $true); $d.ExportAsFixedFormat($p.tujuan, 17); $d.Close(0)",
    excel: "$b = $app.Workbooks.Open($p.sumber, 0, $true); $b.ExportAsFixedFormat(0, $p.tujuan); $b.Close($false)",
    ppt: "$d = $app.Presentations.Open($p.sumber, -1, 0, 0); $d.SaveAs($p.tujuan, 32); $d.Close()",
  }[jenis];
  const skrip = [
    "$ErrorActionPreference = 'Stop'",
    `$sebelum = @(Get-Process ${nama} -ErrorAction SilentlyContinue | ForEach-Object Id)`,
    buat,
    `$baru = @(Get-Process ${nama} -ErrorAction SilentlyContinue | Where-Object { $sebelum -notcontains $_.Id } | ForEach-Object Id); Set-Content -Path $env:PDFKU_PID -Value ($baru -join ',')`,
    "$daftar = Get-Content $env:PDFKU_DAFTAR -Raw -Encoding UTF8 | ConvertFrom-Json; $hasil = @()",
    "try { foreach ($p in $daftar) { try { " + satu + "; $hasil += @{ sumber = $p.sumber; ok = $true } } catch { $hasil += @{ sumber = $p.sumber; ok = $false; galat = $_.Exception.Message } } } } finally { $app.Quit() }",
    "[IO.File]::WriteAllText($env:PDFKU_HASIL, ($hasil | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))",
  ].join("\n");
  return new Promise((res, rej) => {
    execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", skrip], {
      timeout: batasMs, windowsHide: true, env: { ...process.env, PDFKU_DAFTAR: berkasDaftar, PDFKU_HASIL: berkasHasil, PDFKU_PID: berkasPid },
    }, (e, _out, err) => {
      let pid = "", hasil = null;
      try { pid = fs.readFileSync(berkasPid, "utf8").trim(); } catch {}
      try { const t = fs.readFileSync(berkasHasil, "utf8"); hasil = JSON.parse(t); if (hasil && !Array.isArray(hasil)) hasil = [hasil]; } catch {}
      for (const f of [berkasPid, berkasDaftar, berkasHasil]) { try { fs.unlinkSync(f); } catch {} }
      if (e && e.killed && pid) { for (const p of pid.split(",").filter(Boolean)) { try { process.kill(+p); } catch {} } }
      if (!hasil) return rej(new Error(e && e.killed ? "Aplikasi Office tidak merespons" : "Office gagal mengonversi" + (err ? ": " + String(err).split("\n")[0].slice(0, 160) : "")));
      res(hasil);
    });
  });
}
// banyak berkas (gambar/Office) → PDF. pasangan: [{sumber, tujuan}]. Hasil: [{sumber, tujuan, ok, galat?}]
async function kePdfBanyak(mesin, pasangan) {
  const hasil = pasangan.map(p => ({ ...p, ok: false, galat: "" }));
  const kelompok = {};
  for (const h of hasil) {
    const jenis = jenisSumberPdf(h.sumber);
    if (!jenis) { h.galat = "Jenis berkas tidak didukung: " + path.extname(h.sumber); continue; }
    (kelompok[jenis] = kelompok[jenis] || []).push(h);
  }
  for (const h of kelompok.gambar || []) {
    try { const { bytes } = await mesin("gambarKePdf", { daftar: [{ path: h.sumber }] }); tulis(h.tujuan, bytes); h.ok = true; }
    catch (e) { h.galat = e.message; }
  }
  for (const jenis of ["word", "excel", "ppt"]) {
    const daftar = kelompok[jenis]; if (!daftar || !daftar.length) continue;
    try {
      const r = await officeKePdf(jenis, daftar.map(h => ({ sumber: h.sumber, tujuan: h.tujuan })));
      for (const h of daftar) { const x = r.find(y => y.sumber === h.sumber); h.ok = !!(x && x.ok && fs.existsSync(h.tujuan)); if (!h.ok) h.galat = (x && x.galat) || "Office gagal mengonversi"; }
    } catch (e) { for (const h of daftar) h.galat = e.message; }
  }
  return hasil;
}
async function kePdf(mesin, sumber, tujuan) {
  const [h] = await kePdfBanyak(mesin, [{ sumber, tujuan }]);
  if (!h.ok) throw new Error(h.galat || "Gagal mengonversi");
  return { cara: jenisSumberPdf(sumber) };
}

module.exports = { keGambar, keWord, keExcel, kePpt, adaWord, keAngka, kePdf, kePdfBanyak, jenisSumberPdf };
