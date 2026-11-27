// Uji pencarian teks (mesin): huruf besar/kecil & aksen diabaikan, frasa yang terpotong ganti baris tetap ketemu.
// Jalankan: node uji/uji-cari.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let gagal = 0;
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK    " : "GAGAL ") + nama, info); if (!kondisi) { gagal++; process.exitCode = 1; } };

// PDF uji: judul huruf kapital di awal kata, frasa dua baris, kata beraksen (WinAnsi), huruf kapital semua
const doc = new mupdf.PDFDocument();
const font = doc.addSimpleFont(new mupdf.Font("Helvetica"), "Latin");
const isi = [
  "BT /F1 14 Tf 72 760 Td (Perihal : Undangan Kunjungan dan Verifikasi Lapangan) Tj ET",
  "BT /F1 12 Tf 72 720 Td (Peserta mengikuti kegiatan kunjungan) Tj ET",
  "BT /F1 12 Tf 72 704 Td (dan verifikasi di lokasi.) Tj ET",
  "BT /F1 12 Tf 72 680 Td (Rapat di Caf\\351 Stasiun) Tj ET",
  "BT /F1 12 Tf 72 660 Td (SURAT EDARAN KESELAMATAN) Tj ET",
].join("\n");
const res = doc.addObject({ Font: { F1: font } });
doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, isi));
const dir = mkdtempSync(join(tmpdir(), "garudapdf-cari-")), f = join(dir, "cari.pdf");
writeFileSync(f, doc.saveToBuffer("").asUint8Array());

try {
  const { id } = P.buka({ path: f });
  const n = s => P.cari({ id, needle: s }).hasil.length;
  ok("huruf kecil menemukan huruf kapital di awal kata (kunjungan → Kunjungan)", n("kunjungan") === 2, n("kunjungan"));
  ok("huruf kapital semua menemukan huruf kecil (KUNJUNGAN)", n("KUNJUNGAN") === 2, n("KUNJUNGAN"));
  ok("tulisan kapital di dokumen ditemukan dengan huruf kecil (keselamatan)", n("keselamatan") === 1, n("keselamatan"));
  ok("frasa satu baris (verifikasi lapangan)", n("verifikasi lapangan") === 1, n("verifikasi lapangan"));
  ok("frasa yang terpotong ganti baris (kunjungan dan verifikasi)", n("kunjungan dan verifikasi") === 2, n("kunjungan dan verifikasi"));
  ok("aksen diabaikan (cafe → Café)", n("cafe") === 1, n("cafe"));
  ok("kata yang tidak ada tetap 0", n("kereta") === 0, n("kereta"));
  const h = P.cari({ id, needle: "kunjungan dan verifikasi" }).hasil.find(x => x.kotak.length > 1);
  ok("hasil dua baris punya kotak sorotan per baris", !!h && h.kotak.every(k => k[2] > k[0] && k[3] > k[1]), h && JSON.stringify(h.kotak));
  P.tutup({ id });
} catch (e) { ok("uji berjalan sampai selesai", false, e.message); }
finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} console.log(gagal ? `\n${gagal} gagal` : "\nSemua lulus"); }
