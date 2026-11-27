// Uji tahap 5 (mesin): proteksi, kompres, render gambar, teksTata, lapisan OCR. Jalankan: node uji/uji-alat.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };

// --- proteksi ---
{
  const r = P.buka({ path: join(here, "contoh.pdf") });
  P.proteksiAtur({ id: r.id, userPassword: "buka123", ownerPassword: "pemilik456", izin: { cetak: true, salin: false, ubah: false, komentar: true } });
  const { bytes } = P.simpan({ id: r.id });
  const d = mupdf.Document.openDocument(bytes, "application/pdf");
  ok("terkunci: butuh sandi", d.needsPassword());
  ok("sandi pengguna diterima", d.authenticatePassword("buka123") > 0);
  ok("izin cetak ada, salin tidak", d.hasPermission("print") && !d.hasPermission("copy"));
  const d2 = mupdf.Document.openDocument(bytes, "application/pdf");
  ok("sandi pemilik diterima", d2.authenticatePassword("pemilik456") > 0);
  // buka kunci
  const r2 = P.buka({ bytes: bytes.buffer }); P.sandi({ id: r2.id, password: "pemilik456" });
  ok("info terenkripsi", P.info({ id: r2.id }).terenkripsi === true);
  P.proteksiHapus({ id: r2.id });
  const polos = mupdf.Document.openDocument(P.simpan({ id: r2.id }).bytes, "application/pdf");
  ok("buka kunci: tanpa sandi", !polos.needsPassword() && polos.countPages() === 5);
  // dokumen bersandi yang disimpan tanpa perubahan proteksi tetap bersandi
  const r3 = P.buka({ bytes: bytes.buffer }); P.sandi({ id: r3.id, password: "buka123" });
  ok("simpan biasa: sandi dipertahankan", mupdf.Document.openDocument(P.simpan({ id: r3.id }).bytes, "application/pdf").needsPassword());
}

// --- kompres ---
{
  // PDF uji dengan gambar besar: render contoh.pdf 300 dpi lalu tanam sebagai PNG
  const src = P.buka({ path: join(here, "contoh.pdf") });
  const besar = P.renderGambar({ id: src.id, page: 0, dpi: 300, format: "png" });
  ok("renderGambar 300 dpi", besar.w > 2400, `${besar.w}x${besar.h}`);
  const jpg = P.renderGambar({ id: src.id, page: 0, dpi: 100, format: "jpg", kualitas: 80 });
  ok("renderGambar jpg", jpg.bytes[0] === 0xff && jpg.bytes[1] === 0xd8);
  const doc = new mupdf.PDFDocument();
  for (let k = 0; k < 3; k++) {
    const img = doc.addImage(new mupdf.Image(besar.bytes));
    const res = doc.newDictionary(); const xo = doc.newDictionary(); xo.put("Im0", img); res.put("XObject", xo);
    doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, "q 595 0 0 842 0 0 cm /Im0 Do Q"));
  }
  const buf = doc.saveToBuffer("garbage,compress"); const asli = buf.asUint8Array().slice();
  writeFileSync(join(here, "_gambar-besar.pdf"), asli);
  const r = P.buka({ bytes: asli.buffer });
  const h = P.kompres({ id: r.id, maksPx: 1200, jpeg: 60 });
  ok("kompres: ukuran turun", h.ukuranAkhir < h.ukuranAwal * 0.6, `${(h.ukuranAwal / 1024).toFixed(0)} KB -> ${(h.ukuranAkhir / 1024).toFixed(0)} KB, gambar diubah ${h.gambarDiubah}`);
  const out = P.simpan({ id: r.id }).bytes;
  const cek = mupdf.Document.openDocument(out, "application/pdf");
  const tinta = (dok) => { const pix = dok.loadPage(0).toPixmap(mupdf.Matrix.scale(0.5, 0.5), mupdf.ColorSpace.DeviceRGB, false, false); const px = pix.getPixels(); let s = 0; for (let k = 0; k < px.length; k++) s += 255 - px[k]; return s; };
  const tAsli = tinta(mupdf.Document.openDocument(asli, "application/pdf")), tBaru = tinta(cek);
  ok("kompres: halaman masih tampil (tinta ±15%)", cek.countPages() === 3 && Math.abs(tBaru - tAsli) / tAsli < 0.15, `asli ${tAsli} vs baru ${tBaru}`);
}

// --- teksTata (untuk Excel/Word) ---
{
  const r = P.buka({ path: join(here, "contoh.pdf") });
  const t = P.teksTata({ id: r.id, page: 0 });
  const judul = t.baris.find(b => b.sel.some(s => s.teks.includes("Nota Dinas")));
  ok("teksTata: judul tebal & besar", judul && judul.bold && judul.size > 18);
  const baris = t.baris.find(b => b.sel.some(s => s.teks.startsWith("1.1")));
  ok("teksTata: baris biasa tidak terpecah", baris && baris.sel.length === 1, JSON.stringify(baris && baris.sel.map(s => s.teks)));
  // tabel: kolom berjarak lebar harus terpisah jadi sel
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const tb = await PDFDocument.create(); const f = await tb.embedFont(StandardFonts.Helvetica); const pg = tb.addPage([595, 842]);
  [["No", "Nama", "Unit", "Nilai"], ["1", "Budi", "ZKA", "90"], ["2", "Sari", "Daop 1", "85"]].forEach((row, r) => row.forEach((c, k) => pg.drawText(c, { x: 50 + k * 120, y: 780 - r * 20, size: 11, font: f })));
  const rt = P.buka({ bytes: (await tb.save()).buffer });
  const tt = P.teksTata({ id: rt.id, page: 0 });
  ok("teksTata: tabel 3 baris x 4 kolom", tt.baris.length === 3 && tt.baris.every(b => b.sel.length === 4), JSON.stringify(tt.baris.map(b => b.sel.map(s => s.teks))));
}

// --- lapisan OCR (teks tak terlihat) ---
{
  const doc = new mupdf.PDFDocument();
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, doc.newDictionary(), ""));
  const b = doc.saveToBuffer(""); const r = P.buka({ bytes: b.asUint8Array().slice().buffer });
  ok("halaman kosong: panjang teks 0", P.panjangTeks({ id: r.id }).daftar[0] === 0);
  P.ocrTulis({ id: r.id, page: 0, kata: [{ teks: "Keselamatan", x0: 100, y0: 100, x1: 220, y1: 118 }, { teks: "kereta", x0: 230, y0: 100, x1: 290, y1: 118 }] });
  const hasil = P.cari({ id: r.id, needle: "kereta" }).hasil;
  ok("OCR: kata bisa dicari", hasil.length === 1, JSON.stringify(hasil[0] && hasil[0].kotak[0].map(Math.round)));
  const k = hasil[0].kotak[0];
  ok("OCR: posisi kata sesuai kotak", Math.abs(k[0] - 230) < 3 && Math.abs(k[2] - 290) < 6, JSON.stringify(k.map(Math.round)));
  const pix = P.render({ id: r.id, page: 0, scale: 1, rotate: 0 });
  const pm = mupdf.Image ? new mupdf.Image(pix.png).toPixmap() : null;
  const px = pm.getPixels(); let gelap = 0; for (let i = 0; i < px.length; i++) if (px[i] < 200) gelap++;
  ok("OCR: teks tidak terlihat", gelap === 0, `${gelap} piksel gelap`);
}
console.log("selesai");
