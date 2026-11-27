// Cetak: halaman dirender jadi gambar, disusun per lembar kertas (1/2/4 per lembar, muat-ke-kertas atau ukuran asli),
// lalu dicetak lewat jendela tersembunyi Electron. Pratinjau = tangkapan satu lembar dari jendela yang sama, diperkecil.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { BrowserWindow } = require("electron");

// ukuran kertas (mm, tegak). Foto: 3R/4R/5R = ukuran cetak foto di Indonesia.
const KERTAS = {
  A4: [210, 297], F4: [215, 330], Letter: [215.9, 279.4], Legal: [215.9, 355.6], A5: [148, 210], A3: [297, 420], A6: [105, 148], B5: [176, 250],
  "3R": [88.9, 127], "4R": [101.6, 152.4], "5R": [127, 177.8],
};
// ukuran yang dikenal Chromium/driver dengan namanya: dikirim sebagai nama agar driver memilih kertas yang benar
const NAMA_KERTAS = { A3: "A3", A4: "A4", A5: "A5", A6: "A6", Legal: "Legal", Letter: "Letter" };
const TEPI = { normal: 6, kecil: 3, tanpa: 0 };     // tepi kertas (mm); "tanpa" = tanpa tepi, hanya bila printer mendukung
const DPI = { standar: 200, tinggi: 300, foto: 600 };

function ukuranLembar(opsi, pages, indices) {
  const p0 = pages[indices[0]] || { w: 595, h: 842 };
  let w, h;
  if (opsi.kertas === "halaman") { w = p0.w * 25.4 / 72; h = p0.h * 25.4 / 72; if (w > h) [w, h] = [h, w]; } // sesuai halaman PDF
  else [w, h] = KERTAS[opsi.kertas] || KERTAS.A4;
  let lanskap;
  if (opsi.orientasi === "potret") lanskap = false;
  else if (opsi.orientasi === "lanskap") lanskap = true;
  else { // otomatis: ikuti halaman pertama; 2 per lembar = lanskap untuk halaman potret
    const halLanskap = p0.w > p0.h;
    lanskap = ((opsi.perLembar || 1) === 2) ? !halLanskap : halLanskap;
  }
  return lanskap ? { w: h, h: w, lanskap } : { w, h, lanskap };
}

function susunLembar(indices, perLembar) {
  const lembar = [];
  for (let k = 0; k < indices.length; k += perLembar) lembar.push(indices.slice(k, k + perLembar));
  return lembar;
}

// HTML lembar-lembar; gambar = path berkas sementara
function buatHtml(opsi, lembarDaftar, gambar, pages, uk) {
  const per = opsi.perLembar || 1;
  const kol = per === 1 ? 1 : (per === 2 ? (uk.lanskap ? 2 : 1) : 2);
  const bar = per === 1 ? 1 : (per === 2 ? (uk.lanskap ? 1 : 2) : 2);
  // ukuran asli: halaman 100% di tengah kertas, tanpa tepi tambahan (dulu tepi ikut memotong pinggir halaman)
  const tepi = (opsi.skala === "asli" && per === 1) ? 0 : (TEPI[opsi.tepi] ?? TEPI.normal), celah = per === 1 ? 0 : 4; // mm
  const sel = (i) => {
    const p = pages[i];
    const src = path.basename(gambar[i]); // relatif terhadap cetak.html di folder yang sama (aman untuk path berisi #, %, spasi)
    if (opsi.skala === "asli" && per === 1) {
      // ukuran asli (100%): 1 pt = 25.4/72 mm, di tengah kertas
      return `<div class="sel"><img src="${src}" style="width:${(p.w * 25.4 / 72).toFixed(2)}mm;height:${(p.h * 25.4 / 72).toFixed(2)}mm;object-fit:fill"></div>`;
    }
    return `<div class="sel"><img src="${src}" style="width:100%;height:100%;object-fit:contain"></div>`;
  };
  const isi = lembarDaftar.map(l => `<section class="lembar">${l.map(sel).join("")}</section>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${uk.w}mm ${uk.h}mm; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; overflow: hidden; }
    @media print { html, body { overflow: visible; } }
    .lembar { width: ${uk.w}mm; height: ${uk.h}mm; box-sizing: border-box; padding: ${tepi}mm; display: grid;
      grid-template-columns: repeat(${kol}, 1fr); grid-template-rows: repeat(${bar}, 1fr); gap: ${celah}mm; page-break-after: always; break-after: page; overflow: hidden; }
    .lembar:last-child { page-break-after: auto; break-after: auto; }
    .sel { display: flex; align-items: center; justify-content: center; overflow: hidden; min-width: 0; min-height: 0; }
    img { display: block; ${opsi.warna === "abu" ? "filter: grayscale(1);" : ""} }
  </style></head><body>${isi}</body></html>`;
}

async function siapkan(mesin, sumberId, pages, indices, opsi, dpi, ukPaksa) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pdfku-cetak-"));
  const gambar = {};
  try {
    for (const i of indices) {
      if (gambar[i]) continue;
      const { bytes } = await mesin("renderGambar", { id: sumberId, page: i, dpi, format: "jpg", kualitas: dpi >= 600 ? 98 : 95, denganAnotasi: true, tanpaKomentar: opsi.komentar === false, tanpaTinta: opsi.coretan === false });
      const p = path.join(dir, `hal-${i}.jpg`); fs.writeFileSync(p, Buffer.from(bytes)); gambar[i] = p;
    }
  } catch (e) { bersihkan(dir); throw e; } // gambar halaman dokumen tidak tertinggal di folder TEMP
  const uk = ukPaksa || ukuranLembar(opsi, pages, indices);
  const lembar = susunLembar(indices, opsi.perLembar || 1);
  const htmlPath = path.join(dir, "cetak.html");
  fs.writeFileSync(htmlPath, buatHtml(opsi, lembar, gambar, pages, uk));
  return { dir, htmlPath, uk, jumlahLembar: lembar.length };
}

function bersihkan(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }

// zoom < 1: jendela diperkecil. Windows memotong jendela yang lebih tinggi dari layar, jadi pratinjau selembar A4 (±1123 px)
// di layar laptop 720–900 px dulu hanya terpotret bagian atasnya.
async function bukaJendela(htmlPath, uk, tampilkan, zoom = 1) {
  const pxPerMm = 96 / 25.4;
  const win = new BrowserWindow({ show: !!tampilkan, width: Math.round(uk.w * pxPerMm * zoom), height: Math.round(uk.h * pxPerMm * zoom), useContentSize: true, webPreferences: { sandbox: true, javascript: false, zoomFactor: zoom } });
  try { await win.loadFile(htmlPath); } catch (e) { win.destroy(); throw e; } // jendela tersembunyi yatim menahan aplikasi tetap jalan
  if (zoom !== 1) win.webContents.setZoomFactor(zoom);
  // tunggu semua gambar termuat
  await new Promise(r => setTimeout(r, 300));
  return win;
}

// pratinjau lembar ke-`ke` (0 = pertama) → PNG. Ukuran & arah lembar = kertas yang dipilih (sama dengan saat dicetak).
async function pratinjau(mesin, { id, pages, indices, opsi, ke = 0 }) {
  const semua = susunLembar(indices, opsi.perLembar || 1);
  const k = Math.max(0, Math.min(semua.length - 1, Math.floor(+ke || 0)));
  const lengkap = ukuranLembar(opsi, pages, indices); // arah kertas ditentukan halaman pertama yang dicetak, seperti saat mencetak
  const s = await siapkan(mesin, id, pages, semua[k] || [], opsi, 72, lengkap);
  const pxPerMm = 96 / 25.4, zoom = Math.min(1, 600 / (lengkap.h * pxPerMm), 600 / (lengkap.w * pxPerMm));
  let win;
  try {
    win = await bukaJendela(s.htmlPath, lengkap, false, zoom);
    const img = await win.webContents.capturePage();
    const namaKertas = opsi.kertas === "halaman" ? `Sesuai halaman (${Math.round(lengkap.w)}×${Math.round(lengkap.h)} mm)` : (opsi.kertas || "A4");
    return { png: img.toPNG(), lembar: semua.length, ke: k, halaman: (semua[k] || []).map(i => i + 1), kertas: `${namaKertas} ${lengkap.lanskap ? "lanskap" : "potret"}`, rasio: lengkap.w / lengkap.h };
  } finally { if (win) win.destroy(); bersihkan(s.dir); }
}

// ukuran kertas untuk driver: kertas bernama dikirim dengan namanya (arah lewat landscape), selain itu ukuran tegak dalam mikron
function opsiCetak(opsi, uk) {
  // tanpa tepi: ukuran kertas tidak dipaksakan, supaya bentuk kertas "Tanpa tepi/Borderless" yang dipilih di Pengaturan printer tetap dipakai driver
  if (opsi.tepi === "tanpa" && opsi.kertas !== "halaman") return { pageSize: undefined, landscape: uk.lanskap, color: opsi.warna !== "abu", duplexMode: ["longEdge", "shortEdge"].includes(opsi.bolakBalik) ? opsi.bolakBalik : "simplex" };
  const nama = NAMA_KERTAS[opsi.kertas];
  const pageSize = nama || { width: Math.round(Math.min(uk.w, uk.h) * 1000), height: Math.round(Math.max(uk.w, uk.h) * 1000) };
  return { pageSize, landscape: uk.lanskap, color: opsi.warna !== "abu", duplexMode: ["longEdge", "shortEdge"].includes(opsi.bolakBalik) ? opsi.bolakBalik : "simplex" };
}

// cetak satu dokumen. Gambar halaman beresolusi tinggi besar di memori (A4 600 dpi ±140 MB per halaman), jadi dokumen
// panjang dikirim bertahap: tiap tahap paling banyak ±1,2 GB gambar terurai (A4: 600 dpi = 8 hal., 300 dpi = 34, 200 dpi = 76).
async function cetak(mesin, { id, pages, indices, opsi }) {
  const dpi = DPI[opsi.kualitas] || opsi.dpi || DPI.standar, per = opsi.perLembar || 1;
  const uk = ukuranLembar(opsi, pages, indices);
  const piksel = Math.max(...indices.map(i => pages[i].w * pages[i].h)) * (dpi / 72) ** 2 * 4;
  const lembarPerTahap = Math.max(1, Math.floor(1.2e9 / (piksel * per)));
  const semua = susunLembar(indices, per), tahap = [];
  for (let k = 0; k < semua.length; k += lembarPerTahap) tahap.push(semua.slice(k, k + lembarPerTahap).flat());
  let total = 0;
  for (let k = 0; k < tahap.length; k++) {
    const s = await siapkan(mesin, id, pages, tahap[k], opsi, dpi, uk);
    let win;
    try {
      win = await bukaJendela(s.htmlPath, s.uk, false);
      const o = opsiCetak(opsi, s.uk);
      const hasil = await new Promise(res => {
        win.webContents.print({
          silent: !opsi.dialogWindows || k > 0, deviceName: opsi.printer || undefined, copies: Math.max(1, opsi.salinan || 1),
          printBackground: true, margins: { marginType: "none" }, ...(o.pageSize ? { pageSize: o.pageSize } : {}), landscape: o.landscape, color: o.color,
          duplexMode: o.duplexMode, collate: true,
        }, (ok, alasan) => res({ ok, alasan }));
      });
      if (!hasil.ok && hasil.alasan !== "cancelled") throw new Error("Gagal mencetak: " + (hasil.alasan || "tidak diketahui"));
      if (!hasil.ok) return { ok: false, dibatalkan: true, lembar: total };
      total += s.jumlahLembar;
    } finally { if (win) win.destroy(); bersihkan(s.dir); }
  }
  return { ok: true, dibatalkan: false, lembar: total, tahap: tahap.length };
}

// uji: jalur cetak yang sama, tetapi keluarannya PDF (printToPDF) supaya ukuran kertas, arah, tepi & isi bisa diperiksa
async function cetakKePdf(mesin, { id, pages, indices, opsi }) {
  const s = await siapkan(mesin, id, pages, indices, opsi, DPI[opsi.kualitas] || DPI.standar);
  let win;
  try {
    win = await bukaJendela(s.htmlPath, s.uk, false); // sama persis dengan jalur cetak
    const o = opsiCetak(opsi, s.uk);
    // printToPDF membaca ukuran bebas dalam inci (print() dalam mikron)
    const pageSize = !o.pageSize ? { width: Math.min(s.uk.w, s.uk.h) / 25.4, height: Math.max(s.uk.w, s.uk.h) / 25.4 } : typeof o.pageSize === "string" ? o.pageSize : { width: o.pageSize.width / 25400, height: o.pageSize.height / 25400 };
    const pdf = await win.webContents.printToPDF({ printBackground: true, margins: { marginType: "none" }, pageSize, landscape: o.landscape });
    return { pdf, lembar: s.jumlahLembar, uk: s.uk };
  } finally { if (win) win.destroy(); bersihkan(s.dir); }
}

module.exports = { pratinjau, cetak, cetakKePdf, KERTAS, TEPI };
