// Uji operasi halaman & stempel tanpa Electron. Jalankan: node uji/uji-ops.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const contoh = join(here, "contoh.pdf");
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const ukuran = (r) => r.pages.map(p => `${Math.round(p.w)}x${Math.round(p.h)}`).join(" ");
const teksHal = (id, i) => P.teks({ id, page: i }).teks;

let r = P.buka({ path: contoh });
const id = r.id;
ok("buka", r.pages.length === 5, ukuran(r));

r = P.halamanPutar({ id, indices: [2], derajat: 90 });
ok("putar hal 3 (lanskap -> potret)", Math.round(r.pages[2].w) === 595 && Math.round(r.pages[2].h) === 842, ukuran(r));

r = P.halamanSisip({ id, at: 1, sumber: { id }, srcIndices: [0] });
ok("duplikat hal 1 ke posisi 2", r.pages.length === 6 && teksHal(id, 1).includes("Nota Dinas Contoh"), ukuran(r));

r = P.halamanHapus({ id, indices: [1] });
ok("hapus duplikat", r.pages.length === 5 && teksHal(id, 1).includes("Lampiran Tabel"));

r = P.halamanKosong({ id, at: 5, w: 595, h: 842 });
ok("sisip halaman kosong di akhir", r.pages.length === 6);

r = P.halamanSisip({ id, at: 0, sumber: { path: contoh }, srcIndices: [4] });
ok("sisip hal 5 dari berkas lain ke awal", r.pages.length === 7 && teksHal(id, 0).includes("Penutup"));

r = P.halamanSusun({ id, order: [6, 5, 4, 3, 2, 1, 0] });
ok("balik urutan", r.pages.length === 7 && teksHal(id, 6).includes("Penutup") && teksHal(id, 1).includes("Penutup"));

r = P.halamanSusun({ id, order: [1, 2, 3, 4, 5, 6] }); // buang hal kosong di depan
ok("susun: buang 1 halaman", r.pages.length === 6);

r = P.halamanGanti({ id, targets: [0], sumber: { path: contoh }, srcIndices: [1] });
ok("ganti hal 1 dengan Lampiran dari berkas lain", r.pages.length === 6 && teksHal(id, 0).includes("Lampiran Tabel"));

// tukar hal 1 <-> 2 lewat susun
const n = r.pages.length;
const order = [...Array(n).keys()]; [order[0], order[1]] = [order[1], order[0]];
r = P.halamanSusun({ id, order });
ok("tukar hal 1 dan 2", teksHal(id, 1).includes("Lampiran Tabel"));

// stempel: nomor halaman kanan bawah + header + watermark di semua halaman
const perHalaman = [];
for (let i = 0; i < r.pages.length; i++) {
  const { W, H } = P.ukuranHalamanPdf({ id, page: i });
  perHalaman.push({ page: i, items: [
    { teks: `Hal. ${i + 1}/${r.pages.length}`, size: 10, x: W - 36, y: H - 24, align: "kanan", color: [0.2, 0.2, 0.2] },
    { teks: "Dokumen Uji", size: 9, x: 36, y: 20, align: "kiri", color: [0.4, 0.4, 0.4] },
    { teks: "RAHASIA", size: 72, x: W / 2, y: H / 2, align: "tengah", tengahVertikal: true, color: [0.9, 0.1, 0.1], opacity: 0.15, angle: 45, font: "helvetica-bold" },
  ] });
}
r = P.stempel({ id, perHalaman });
ok("stempel: teks nomor terbaca", teksHal(id, 0).includes("Hal. 1/6") && teksHal(id, 0).includes("RAHASIA"));
ok("stempel di halaman yang diputar", teksHal(id, 3).includes("Hal. 4/6"));

// render hal 1 & hal 4 (diputar) untuk cek visual
for (const i of [0, 3]) {
  const png = P.render({ id, page: i, scale: 0.8, rotate: 0, tanpaTinta: false }).png;
  writeFileSync(join(here, `_ops-hal${i + 1}.png`), png);
}

const { bytes } = P.halamanEkstrak({ id, indices: [0, 2] });
const ek = mupdf.Document.openDocument(bytes, "application/pdf");
ok("ekstrak 2 halaman", ek.countPages() === 2);

const { daftar } = P.halamanPisah({ id, kelompok: [[0, 1], [2, 3], [4, 5]] });
ok("pisah jadi 3 berkas", daftar.length === 3 && mupdf.Document.openDocument(daftar[2], "application/pdf").countPages() === 2);

const g = P.gabung({ sumber: [{ path: contoh }, { id, srcIndices: [0] }, { path: contoh, srcIndices: [0, 1] }] });
ok("gabung 5 + 1 + 2", g.pages.length === 8 && teksHal(g.id, 5).includes("Hal. 1/6"));

const s = P.simpan({ id });
writeFileSync(join(here, "_ops-hasil.pdf"), s.bytes);
const cek = mupdf.Document.openDocument(s.bytes, "application/pdf");
ok("simpan & buka ulang", cek.countPages() === 6, `${s.bytes.length} byte`);
console.log("selesai");
