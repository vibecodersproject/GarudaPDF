// Uji mesin "blok area" (Edit gambar): pilih garis tabel + teks + gambar dalam satu area, pindah, ubah ukuran, hapus, urungkan.
// Jalankan: node uji/uji-area.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let gagal = 0;
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK    " : "GAGAL ") + nama, typeof info === "string" ? info : JSON.stringify(info)); if (!kondisi) { gagal++; process.exitCode = 1; } };

// Halaman uji (A4, koordinat tampilan y ke bawah = 842 - y PDF):
//  - tabel 2 sel per sel `re S` di kiri atas (x 72..272, y tampilan 100..140), teks "SEL KIRI" & "SEL KANAN"
//  - garis grid panjang satu path banyak segmen (m l m l …) melintang di y tampilan 200 & 240, x 72..520
//  - baris panjang satu TJ: "AWAL tengah AKHIR" di y tampilan 300 (area hanya memotong kata "tengah")
//  - gambar 60×40 di x 300..360, y tampilan 400..440
const doc = new mupdf.PDFDocument();
const font = doc.addSimpleFont(new mupdf.Font("Helvetica"), "Latin");
const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 6, 4], false); pix.clear(40);
const img = doc.addImage(new mupdf.Image(pix));
const isi = [
  "0 0 0 RG 1 w",
  "72 702 100 40 re S", "172 702 100 40 re S",
  "BT /F1 12 Tf 80 717 Td (SEL KIRI) Tj ET",
  "BT /F1 12 Tf 180 717 Td (SEL KANAN) Tj ET",
  "0.5 w 72 642 m 520 642 l 72 602 m 520 602 l 100 642 m 100 602 l 400 642 m 400 602 l S",
  "BT /F1 12 Tf 72 542 Td [(AWAL) -250 (tengah) -250 (AKHIR)] TJ ET",
  "q 60 0 0 40 300 402 cm /Im1 Do Q",
].join("\n");
const res = doc.addObject({ Font: { F1: font }, XObject: { Im1: img } });
doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, isi));
// hal. 2 diputar 90°, hal. 3 ber-CropBox yang tidak mulai di 0,0: koordinat tampilan ≠ koordinat isi halaman
doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 90, res, "BT /F1 14 Tf 100 700 Td (PUTAR) Tj ET\n1 w 100 650 m 300 650 l S"));
doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, "BT /F1 14 Tf 150 700 Td (POTONG) Tj ET"));
{ const a = doc.newArray(); for (const v of [100, 100, 500, 800]) a.push(v); doc.loadPage(2).getObject().put("CropBox", a); }
// hal. 4 = tabel gaya Excel (garis = bidang tipis `re f`): kolom 50..300 & 300..400, garis atas dan garis bawah judul
// memanjang sampai x 460 (sel lebih di kanan, seperti PDF daftar hadir dari Google Sheets), baris lain sampai 400
const g4 = ["0 0 0 rg",
  "49.7 742 0.6 -80 re f", "299.7 742 0.6 -80 re f", "399.7 742 0.6 -80 re f",          // garis tegak (atas y 742, bawah 662)
  "50 741.7 410 0.6 re f", "50 721.7 410 0.6 re f",                                  // garis atas & bawah judul: kebablasan sampai 460
  "50 701.7 350 0.6 re f", "50 681.7 350 0.6 re f", "50 661.7 350 0.6 re f",          // garis baris lain
  "BT /F1 10 Tf 60 728 Td (Nama) Tj ET", "BT /F1 10 Tf 310 728 Td (Telepon) Tj ET"].join("\n");
doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, g4));
const dir = mkdtempSync(join(tmpdir(), "garudapdf-area-")), f = join(dir, "area.pdf");
writeFileSync(f, doc.saveToBuffer("").asUint8Array());

let id;
try {
  ({ id } = P.buka({ path: f }));
  const teksDi = (kata) => { const r = P.cari({ id, needle: kata }).hasil; return r.length ? r[0].kotak[0] : null; };
  const semuaTeks = () => P.teks({ id, page: 0 }).teks.replace(/\s+/g, " ").trim();

  // 1) sel kiri: 1 kotak re + teks SEL KIRI; garis grid panjang & sel kanan tidak ikut
  const s1 = P.areaPilih({ id, page: 0, rect: [66, 94, 176, 146] });
  ok("sel kiri: kotak sel + teksnya terpilih", s1.jumlah.garis === 1 && s1.jumlah.teks === 1 && s1.jumlah.gambar === 0, s1.jumlah);
  // 2) satu segmen garis grid panjang (path yang sama dengan segmen lain) — garis tegak x=100 saja
  const s2 = P.areaPilih({ id, page: 0, rect: [95, 195, 105, 245] });
  ok("satu sisi grid dari path panjang bisa dipilih sendiri", s2.jumlah.garis === 1 && s2.n === 1, s2);
  // 3) area memotong baris: hanya huruf "tengah"
  const tengah0 = teksDi("tengah"), awal0 = teksDi("AWAL"), akhir0 = teksDi("AKHIR");
  const s3 = P.areaPilih({ id, page: 0, rect: [tengah0[0] - 1, tengah0[1] - 3, tengah0[2] + 1, tengah0[3] + 3] });
  ok("area di tengah baris: hanya 6 huruf 'tengah'", s3.n === 6 && s3.jumlah.teks === 1, s3.n);
  // 4) pindah kata "tengah" 0, +80 pt: AWAL & AKHIR tetap di tempat (huruf diganti geseran seukuran)
  const h4 = P.areaUbah({ _catat: true, id, page: 0, rect: [tengah0[0] - 1, tengah0[1] - 3, tengah0[2] + 1, tengah0[3] + 3], dari: s3.bbox, ke: [s3.bbox[0], s3.bbox[1] + 80, s3.bbox[2], s3.bbox[3] + 80] });
  const tengah1 = teksDi("tengah"), awal1 = teksDi("AWAL"), akhir1 = teksDi("AKHIR");
  ok("kata pindah 80 pt ke bawah", tengah1 && Math.abs(tengah1[1] - tengah0[1] - 80) < 0.5 && Math.abs(tengah1[0] - tengah0[0]) < 0.5, { tengah0, tengah1 });
  ok("kata lain di baris yang sama tidak bergeser", Math.abs(awal1[0] - awal0[0]) < 0.01 && Math.abs(akhir1[0] - akhir0[0]) < 0.01 && Math.abs(akhir1[1] - akhir0[1]) < 0.01, { akhir0, akhir1 });
  ok("hasil pindah tetap terpilih (n sama)", h4.n === 6, h4.n);
  ok("riwayat urungkan tercatat", !!h4.riwayat);
  // 5) pindah lagi kelompok yang sama (blok): +20 pt ke kanan, isi halaman tidak menumpuk salinan
  const h5 = P.areaUbah({ _catat: true, id, page: 0, blok: true, dari: h4.bbox, ke: [h4.bbox[0] + 20, h4.bbox[1], h4.bbox[2] + 20, h4.bbox[3]] });
  const tengah2 = teksDi("tengah");
  ok("pindah lagi (kelompok): +20 pt", Math.abs(tengah2[0] - tengah1[0] - 20) < 0.5 && P.cari({ id, needle: "tengah" }).hasil.length === 1, { tengah1, tengah2 });
  // 6) ubah ukuran 2x dari sudut kiri atas
  const b = h5.bbox, h6 = P.areaUbah({ id, page: 0, blok: true, dari: b, ke: [b[0], b[1], b[0] + (b[2] - b[0]) * 2, b[1] + (b[3] - b[1]) * 2] });
  const tengah3 = teksDi("tengah");
  ok("ubah ukuran 2x: kata jadi 2x lebih lebar", Math.abs((tengah3[2] - tengah3[0]) / (tengah2[2] - tengah2[0]) - 2) < 0.05, { lebarLama: tengah2[2] - tengah2[0], lebarBaru: tengah3[2] - tengah3[0] });
  // 7) blok sel kiri + gambar + grid sekaligus lalu geser: semuanya ikut
  const area7 = [66, 94, 380, 450];
  const s7 = P.areaPilih({ id, page: 0, rect: area7 });
  ok("area besar: garis, teks, gambar terpilih bersama", s7.jumlah.garis >= 3 && s7.jumlah.teks >= 2 && s7.jumlah.gambar === 1, s7.jumlah);
  const g0 = P.gambarDaftar({ id, page: 0 }).daftar[0].bbox;
  P.areaUbah({ id, page: 0, rect: area7, dari: s7.bbox, ke: [s7.bbox[0] + 30, s7.bbox[1] + 15, s7.bbox[2] + 30, s7.bbox[3] + 15] });
  const g1 = P.gambarDaftar({ id, page: 0 }).daftar[0].bbox;
  ok("gambar ikut bergeser 30, 15", Math.abs(g1[0] - g0[0] - 30) < 0.5 && Math.abs(g1[1] - g0[1] - 15) < 0.5, { g0, g1 });
  const kiri = teksDi("SEL KIRI"); ok("teks sel ikut bergeser", kiri && Math.abs(kiri[0] - 110) < 1, kiri);
  // 8) hapus kelompok terakhir
  P.areaUbah({ id, page: 0, blok: true, hapus: true });
  ok("hapus: teks & gambar di area hilang", !teksDi("SEL KIRI") && P.gambarDaftar({ id, page: 0 }).daftar.length === 0, semuaTeks());
  const luar = P.areaPilih({ id, page: 0, rect: [395, 195, 405, 245] });
  ok("hapus: benda di luar area (garis tegak x 400) tetap ada", luar.jumlah.garis === 1, luar.jumlah);
  // 9) urungkan kembali ke sebelum langkah 4
  P.urung({ id, token: h4.riwayat });
  const t9 = teksDi("tengah"), k9 = teksDi("SEL KIRI");
  ok("urungkan: kata & sel kembali ke posisi semula", t9 && Math.abs(t9[1] - tengah0[1]) < 0.01 && k9 && Math.abs(k9[0] - 80) < 1, { t9, k9 });
  // 10) area kosong
  let galat = ""; try { P.areaUbah({ id, page: 0, rect: [500, 700, 560, 760], dari: [500, 700, 560, 760], ke: [510, 700, 570, 760] }); } catch (e) { galat = e.message; }
  ok("area kosong: pesan jelas", /Tidak ada garis, teks, atau gambar/.test(galat), galat);
  // 10b) halaman diputar & ber-CropBox: geser 30 pt ke kanan di layar = 30 pt ke kanan di tampilan
  for (const [hal, kata] of [[1, "PUTAR"], [2, "POTONG"]]) {
    const cari = () => P.cari({ id, needle: kata }).hasil.find(x => x.page === hal).kotak[0];
    const k0 = cari(), r = [k0[0] - 2, k0[1] - 2, k0[2] + 2, k0[3] + 2];
    const s = P.areaPilih({ id, page: hal, rect: r });
    ok(`hal. ${hal + 1}: kata terpilih di koordinat tampilan`, s.n === kata.length && Math.abs(s.bbox[0] - k0[0]) < 2, { s: s.bbox, k0 });
    P.areaUbah({ id, page: hal, rect: r, dari: s.bbox, ke: [s.bbox[0] + 30, s.bbox[1], s.bbox[2] + 30, s.bbox[3]] });
    const k1 = cari();
    ok(`hal. ${hal + 1}: geser 30 pt ke kanan di layar`, Math.abs(k1[0] - k0[0] - 30) < 0.5 && Math.abs(k1[1] - k0[1]) < 0.5, { k0, k1 });
  }
  { // garis di halaman diputar: tampil tegak (x tetap), dipilih sendiri
    const s = P.areaPilih({ id, page: 1, rect: [0, 0, 842, 595] });
    ok("hal. 2: garis halaman diputar ikut terbaca", s.jumlah.garis === 1, s.jumlah);
  }
  // 10c) sel lebih di kanan tabel (hal. 4): blok sel itu (mulai sedikit di kanan garis tegak kolom terakhir) lalu hapus →
  // garis atas & bawah judul terpotong tepat di garis tegak x 400, garis tegak & tabel lain utuh
  { // y tampilan = 842 - y PDF: garis atas 100, garis bawah judul 120
    const garis = () => P.areaPilih({ id, page: 3, rect: [0, 0, 595, 842] }).kotak.filter(b => Math.min(b[2] - b[0], b[3] - b[1]) < 1.5).map(b => b.map(v => +v.toFixed(1)));
    const s = P.areaPilih({ id, page: 3, rect: [403, 95, 470, 125] });
    ok("sel lebih: 2 potongan garis terpilih (garis tegak x 400 tidak)", s.jumlah.garis === 2 && s.kotak.every(b => Math.abs(b[0] - 400.3) < 0.01 && Math.abs(b[2] - 460) < 0.01), s.kotak);
    P.areaUbah({ id, page: 3, rect: [403, 95, 470, 125], hapus: true });
    const g = garis();
    ok("sel lebih dihapus: tidak ada garis melewati x 400.3", g.every(b => b[2] <= 400.31), g);
    ok("garis atas & bawah judul tetap ada sampai garis tegak", g.filter(b => b[2] - b[0] > 300 && b[2] >= 399.95 && b[2] <= 400.31).length === 5, g);
    ok("garis tegak kolom terakhir utuh (tinggi 80)", g.some(b => Math.abs(b[0] - 399.7) < 0.05 && Math.abs(b[3] - b[1] - 80) < 0.05), g);
    // blok satu garis tegak (pembatas kolom) → garis mendatar yang melintas tidak terpotong
    const s2 = P.areaPilih({ id, page: 3, rect: [296, 90, 304, 190] });
    ok("blok garis tegak: garis mendatar yang melintas tidak ikut", s2.jumlah.garis === 1 && s2.kotak[0][3] - s2.kotak[0][1] > 70, s2.kotak);
    // klik satu garis
    const k = P.areaPilih({ id, page: 3, titik: [200, 140.4], tol: 3 });
    ok("klik garis mendatar: garis itu terpilih utuh", k.n === 1 && Math.abs(k.kotak[0][0] - 50) < 0.01 && Math.abs(k.kotak[0][2] - 400) < 0.01, k.kotak);
    const k2 = P.areaPilih({ id, page: 3, titik: [200, 150], tol: 3 });
    ok("klik di tengah sel kosong: tidak memilih apa-apa", k2.n === 0, k2.n);
  }
  // 11) simpan & buka lagi: isi halaman sah, teks bisa dicari
  P.areaUbah({ id, page: 0, rect: [66, 94, 176, 146], dari: [72, 100, 172, 140], ke: [72, 500, 172, 540] });
  const { bytes } = P.simpan({ id });
  const d2 = mupdf.Document.openDocument(bytes, "application/pdf"), p2 = d2.loadPage(0);
  const teks2 = p2.toStructuredText().asText().replace(/\s+/g, " ");
  ok("simpan & buka lagi: teks utuh & bisa dibaca", /SEL KIRI/.test(teks2) && /SEL KANAN/.test(teks2) && /AWAL/.test(teks2) && /AKHIR/.test(teks2), teks2);
  const q = p2.search("SEL KIRI", "")[0][0]; ok("simpan & buka lagi: posisi sel kiri di tempat baru", Math.abs(Math.min(q[1], q[5]) - 500) < 25, q);
} catch (e) { ok("uji berjalan sampai selesai", false, e.stack); }
finally { try { if (id) P.tutup({ id }); } catch {} try { rmSync(dir, { recursive: true, force: true }); } catch {} console.log(gagal ? `\n${gagal} gagal` : "\nSemua lulus"); }
