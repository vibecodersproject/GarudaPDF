// Uji riwayat Urungkan/Ulangi mesin: potret sebelum perubahan (args._catat), urung/ulang berurutan, operasi gagal tidak
// meninggalkan dokumen setengah berubah, dan dokumen bersandi tetap bisa dipulihkan.
// Jalankan: node uji/uji-riwayat.mjs   (memakai uji/contoh-tabel.pdf dari uji-paragraf.mjs)
import { perintah as P } from "../src/main/engine-ops.mjs";
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const contoh = join(here, "contoh-tabel.pdf");
if (!existsSync(contoh)) execFileSync(process.execPath, [join(here, "uji-paragraf.mjs")], { stdio: "ignore" });

const { id } = P.buka({ path: contoh });
const teks = () => P.teks({ id, page: 0 }).teks.replace(/ /g, " ");
const baris = () => P.teksBlok({ id, page: 0 }).blocks.flatMap(b => b.lines);
const awal = teks();

// 1) edit teks tercatat
const l = baris().find(x => /Kantor.Pusat/.test(x.teks));
const h1 = P.teksGanti({ _catat: true, id, page: 0, hapus: [l.bbox], baris: [{ teks: "Gedung Baru", x: l.origin[0], y: l.origin[1], size: l.size, font: l.font, color: l.color }] });
ok("edit teks memberi token riwayat", typeof h1.riwayat === "number");
ok("teks berubah", /Gedung Baru/.test(teks()) && !/Kantor.Pusat/.test(teks()));
// 2) komentar tercatat
const h2 = P.anotasiBuat({ _catat: true, id, page: 0, jenis: "Text", rect: [300, 300, 320, 320], teks: "cek" });
ok("komentar memberi token riwayat", typeof h2.riwayat === "number");
const jumlahAnot = () => P.anotasiBaca({ id, page: 0 }).daftar.length;
ok("komentar ada", jumlahAnot() === 1, jumlahAnot());
// 3) tanpa _catat (mis. dari OCR di proses utama): tidak dipotret
const h3 = P.anotasiBuat({ id, page: 0, jenis: "Text", rect: [340, 300, 360, 320], teks: "tanpa catat" });
ok("tanpa _catat tidak dipotret", h3.riwayat == null);
const ref3 = P.anotasiBaca({ id, page: 0 }).daftar.find(a => a.teks === "tanpa catat").ref;
P.anotasiHapus({ id, page: 0, ref: ref3 });
ok("komentar tak tercatat dihapus lagi", jumlahAnot() === 1);

// urung berurutan
P.urung({ id, token: h2.riwayat });
ok("urung komentar: komentar hilang", jumlahAnot() === 0, jumlahAnot());
ok("urung komentar: edit teks tetap", /Gedung Baru/.test(teks()));
P.urung({ id, token: h1.riwayat });
ok("urung edit teks: teks asli kembali", teks() === awal);
// ulang
P.ulang({ id, token: h1.riwayat });
ok("ulang edit teks", /Gedung Baru/.test(teks()));
P.ulang({ id, token: h2.riwayat });
ok("ulang komentar", jumlahAnot() === 1, JSON.stringify(P.anotasiBaca({ id, page: 0 }).daftar.map(a => [a.type, a.teks])));
// langkah baru menghapus daftar Ulangi
P.urung({ id, token: h2.riwayat });
const h4 = P.halamanPutar({ _catat: true, id, indices: [0], derajat: 90 });
let gagalUlang = false; try { P.ulang({ id, token: h2.riwayat }); } catch { gagalUlang = true; }
ok("langkah baru menghapus Ulangi", gagalUlang);
P.urung({ id, token: h4.riwayat });
ok("urung putar halaman", P.info({ id }).pages[0].w < P.info({ id }).pages[0].h);

// operasi gagal: dokumen dikembalikan ke potret
const sebelum = teks(), nUndo = () => { try { P.urung({ id, token: -1 }); } catch {} };
let lempar = false;
try { P.teksGanti({ _catat: true, id, page: 0, hapus: [[0, 0, 600, 900]], baris: [{ teks: "x", x: 10, y: 10, size: 10, potongan: [{ teks: "x", size: "rusak", font: { nama: {} } }] }] }); } catch { lempar = true; }
ok("operasi gagal tidak merusak dokumen", !lempar || teks() === sebelum, lempar ? "dilempar & dipulihkan" : "tidak gagal");
nUndo();

// dokumen bersandi: potret tetap bisa dibuka ulang
const kunci = P.proteksiAtur ? (() => {
  const { id: id2 } = P.buka({ path: contoh });
  P.proteksiAtur({ id: id2, userPassword: "abc", ownerPassword: "abc", izin: { cetak: true } });
  const b = P.simpan({ id: id2 }).bytes; P.tutup({ id: id2 });
  const jalur = join(here, "_riwayat-bersandi.pdf"); writeFileSync(jalur, b); return jalur;
})() : null;
if (kunci) {
  const r = P.buka({ path: kunci, password: "abc" });
  const L = P.teksBlok({ id: r.id, page: 0 }).blocks.flatMap(b => b.lines)[0];
  const hk = P.teksGanti({ _catat: true, id: r.id, page: 0, hapus: [L.bbox], baris: [{ teks: "Rahasia", x: L.origin[0], y: L.origin[1], size: L.size, font: L.font, color: L.color }] });
  P.urung({ id: r.id, token: hk.riwayat });
  ok("dokumen bersandi bisa diurungkan", !/Rahasia/.test(P.teks({ id: r.id, page: 0 }).teks));
}
