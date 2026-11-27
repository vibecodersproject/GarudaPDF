// Mesin Typewriter: warna & ukuran benar-benar berubah di halaman (dibaca dari piksel), bertahan setelah disimpan.
// Jalankan: node uji/uji-typewriter.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";

const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info === "" ? "" : typeof info === "string" ? info : JSON.stringify(info)); if (!kondisi) process.exitCode = 1; };
// jumlah piksel "mirip warna" pada area halaman, skala 2×
function hitung(id, rect, cocok) {
  const pm = new mupdf.Image(P.render({ id, page: 0, scale: 2, rotate: 0 }).png).toPixmap(), n = pm.getNumberOfComponents(), st = pm.getStride(), d = pm.getPixels();
  let jml = 0;
  for (let y = Math.round(rect[1] * 2); y < rect[3] * 2; y++) for (let x = Math.round(rect[0] * 2); x < rect[2] * 2; x++) { const i = y * st + x * n; if (cocok(d[i], d[i + 1], d[i + 2])) jml++; }
  return jml;
}
const merah = (r, g, b) => r > 170 && g < 90 && b < 90, biru = (r, g, b) => b > 170 && r < 90 && g < 90, gelap = (r, g, b) => r < 70 && g < 70 && b < 70;

const d = P.dokumenBaru({ w: 595, h: 842 }), id = d.id, R = [100, 100, 400, 140];
const { anot } = P.anotasiBuat({ id, page: 0, jenis: "FreeText", rect: R, teks: "Contoh tulisan", size: 18, color: [0.9, 0.1, 0.1] });
ok("warna terbaca dari tulisannya", anot.color.map(v => Math.round(v * 10)).join() === "9,1,1", anot.color);
ok("ukuran terbaca", anot.size === 18);
ok("tulisan merah tampil di halaman", hitung(id, R, merah) > 50);

const h1 = P.anotasiUbah({ id, page: 0, ref: anot.ref, ubah: { color: [0.1, 0.1, 0.9] } }).anot;
ok("ubah warna: tercatat", h1.color.map(v => Math.round(v * 10)).join() === "1,1,9", h1.color);
ok("ubah warna: tampil biru, merah hilang", hitung(id, R, biru) > 50 && hitung(id, R, merah) === 0, { biru: hitung(id, R, biru), merah: hitung(id, R, merah) });
ok("ubah warna: ukuran tetap", h1.size === 18);
const luasAwal = hitung(id, R, biru);
const h2 = P.anotasiUbah({ id, page: 0, ref: anot.ref, ubah: { size: 28 } }).anot;
ok("ubah ukuran: tercatat, warna tetap", h2.size === 28 && h2.color[2] > 0.8, h2);
ok("ubah ukuran: tulisan benar-benar membesar", hitung(id, R, biru) > luasAwal * 1.5, { awal: luasAwal, kini: hitung(id, R, biru) });
const h3 = P.anotasiUbah({ id, page: 0, ref: anot.ref, ubah: { teks: "Sudah diubah" } }).anot;
ok("ubah isi: warna & ukuran tetap", h3.teks === "Sudah diubah" && h3.size === 28 && h3.color[2] > 0.8);
const latar = (r, g, b) => r > 240 && g > 240 && b > 240;
ok("kotak tidak terisi warna latar", hitung(id, R, latar) > (R[2] - R[0]) * (R[3] - R[1]) * 4 * 0.6);

// bertahan setelah disimpan dan dibuka lagi
const bytes = P.simpan({ id }).bytes, b = P.buka({ bytes: new Uint8Array(bytes) });
const baca = P.anotasiBaca({ id: b.id, page: 0 }).daftar;
ok("disimpan & dibuka lagi: isi, warna, ukuran utuh", baca.length === 1 && baca[0].teks === "Sudah diubah" && baca[0].size === 28 && baca[0].color[2] > 0.8, baca[0]);
ok("disimpan & dibuka lagi: tampil biru", hitung(b.id, R, biru) > 50);
const h4 = P.anotasiUbah({ id: b.id, page: 0, ref: baca[0].ref, ubah: { color: [0, 0, 0] } }).anot;
ok("berkas yang dibuka lagi: warna masih bisa diubah", hitung(b.id, R, gelap) > 50 && hitung(b.id, R, biru) === 0, h4.color);

// bentuk lain tetap memakai warna anotasi biasa
const k = P.anotasiBuat({ id, page: 0, jenis: "Square", rect: [100, 300, 200, 400], color: [1, 0, 0], borderWidth: 3 }).anot;
const k2 = P.anotasiUbah({ id, page: 0, ref: k.ref, ubah: { color: [0, 0, 1] } }).anot;
ok("kotak: warna garis tetap bisa diubah", k2.color[2] === 1 && hitung(id, [95, 295, 205, 405], biru) > 50);
