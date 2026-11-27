// Terang & kontras gambar: nilai piksel berubah sesuai rumus, posisi & lapisan tetap, transparansi ikut, bisa diurungkan.
// Jalankan: node uji/uji-nada.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { readFileSync } from "node:fs";

const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info === "" ? "" : typeof info === "string" ? info : JSON.stringify(info)); if (!kondisi) process.exitCode = 1; };
function pngAbu(nilai, w = 100, h = 100, warna = false) {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false), d = pix.getPixels(), st = pix.getStride();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * st + x * 3, v = typeof nilai === "function" ? nilai(x, y) : nilai; d[i] = v; d[i + 1] = v; d[i + 2] = warna ? 40 : v; }
  return pix.asPNG();
}
const titik = (id, page, x, y) => { const pm = new mupdf.Image(P.render({ id, page, scale: 1, rotate: 0 }).png).toPixmap(), i = Math.round(y) * pm.getStride() + Math.round(x) * pm.getNumberOfComponents(), a = pm.getPixels(); return [a[i], a[i + 1], a[i + 2]]; };
const daftar = (id, page = 0) => P.gambarDaftar({ id, page }).daftar;
const dekat = (a, b, t = 3) => Math.abs(a - b) <= t;

// ---- rumus
{
  const { id } = P.dokumenBaru({ w: 300, h: 300 }), R = [50, 50, 150, 150];
  P.gambarTambah({ id, page: 0, rect: R, bytes: pngAbu(100) });
  ok("awal: abu 100", dekat(titik(id, 0, 100, 100)[0], 100), titik(id, 0, 100, 100));
  const h = P.gambarNada({ _catat: true, id, page: 0, idx: 0, terang: 40, kontras: 0, hitam: 0 });
  ok("Terang +40: naik 51 tingkat", dekat(titik(id, 0, 100, 100)[0], 151), titik(id, 0, 100, 100));
  ok("posisi & ukuran tetap", daftar(id)[0].bbox.map(Math.round).join() === R.join(), daftar(id)[0].bbox);
  ok("satu langkah Urungkan tercatat", !!h.riwayat);
  P.urung({ id, token: h.riwayat });
  ok("Urungkan: kembali ke asli", dekat(titik(id, 0, 100, 100)[0], 100), titik(id, 0, 100, 100));
  P.gambarNada({ id, page: 0, idx: 0, terang: 0, kontras: 0, hitam: 50 });
  ok("Pertebal hitam: abu gelap jadi lebih gelap", titik(id, 0, 100, 100)[0] < 70, titik(id, 0, 100, 100));
  let tolak = false; try { P.gambarNada({ id, page: 0, idx: 0, terang: 0, kontras: 0, hitam: 0 }); } catch { tolak = true; }
  ok("semua nol ditolak", tolak);
  P.tutup({ id });
}
// ---- tulisan buram: tulisan makin gelap, latar tidak ikut gelap
{
  const { id } = P.dokumenBaru({ w: 300, h: 300 });
  P.gambarTambah({ id, page: 0, rect: [0, 0, 200, 200], bytes: pngAbu((x, y) => (x < 50 ? 110 : 235)) });
  P.gambarNada({ id, page: 0, idx: 0, terang: 10, kontras: 20, hitam: 35 });
  const tulisan = titik(id, 0, 50, 100)[0], latar = titik(id, 0, 150, 100)[0];
  ok("perjelas tulisan: abu tulisan jauh lebih gelap, latar tetap terang", tulisan < 70 && latar > 225, { tulisan, latar });
  P.tutup({ id });
}
// ---- warna tetap warna; transparansi ikut; gambar besar tidak membengkak
{
  const { id } = P.dokumenBaru({ w: 300, h: 300 });
  P.gambarTambah({ id, page: 0, rect: [0, 0, 100, 100], bytes: pngAbu(200, 100, 100, true) });
  P.gambarNada({ id, page: 0, idx: 0, terang: -20, kontras: 0, hitam: 0 });
  const w = titik(id, 0, 50, 50);
  ok("gambar berwarna: tiap kanal berubah sendiri", w[0] < 180 && w[2] < 30, w);
  P.tutup({ id });
}
{
  const { id } = P.dokumenBaru({ w: 300, h: 300 });
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 100, 100], true), d = pix.getPixels(), st = pix.getStride();
  for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) { const i = y * st + x * 4; d[i] = d[i + 1] = d[i + 2] = x < 50 ? 100 : 0; d[i + 3] = x < 50 ? 255 : 0; }
  P.gambarTambah({ id, page: 0, rect: [0, 0, 100, 100], bytes: pix.asPNG() });
  P.gambarNada({ id, page: 0, idx: 0, terang: 40, kontras: 0, hitam: 0 });
  ok("transparan: bagian tembus tetap tembus", titik(id, 0, 75, 50)[0] > 245, titik(id, 0, 75, 50));
  ok("transparan: bagian isi berubah", dekat(titik(id, 0, 25, 50)[0], 151, 6), titik(id, 0, 25, 50));
  P.tutup({ id });
}
{
  const { id } = P.dokumenBaru({ w: 595, h: 842 });
  const scan = pngAbu((x, y) => 180 + Math.floor(Math.random() * 60), 1600, 2000);
  P.gambarTambah({ id, page: 0, rect: [0, 0, 595, 842], bytes: scan });
  const u0 = P.simpan({ id }).bytes.length;
  P.gambarNada({ id, page: 0, idx: 0, terang: 10, kontras: 10, hitam: 10 });
  const u1 = P.simpan({ id }).bytes.length;
  ok("scan besar: ukuran berkas tidak membengkak", u1 < u0 * 1.5, { sebelum: u0, sesudah: u1 });
  const g = P.gambarAmbil({ id, page: 0, idx: 0, maks: 500 }), im = new mupdf.Image(g.bytes);
  ok("pratinjau diperkecil, rasio utuh", Math.max(im.getWidth(), im.getHeight()) <= 501 && Math.abs(im.getWidth() / im.getHeight() - 0.8) < 0.02, [im.getWidth(), im.getHeight()]);
  ok("pratinjau menyebut ukuran asli", g.w === 1600 && g.h === 2000);
  P.tutup({ id });
}
// ---- cakupan
{
  const { id } = P.dokumenBaru({ w: 300, h: 300 });
  P.halamanKosong({ id, at: 1, w: 300, h: 300 });
  P.gambarTambah({ id, page: 0, rect: [10, 10, 60, 60], bytes: pngAbu(100) });
  P.gambarTambah({ id, page: 0, rect: [100, 10, 150, 60], bytes: pngAbu(100) });
  P.gambarTambah({ id, page: 1, rect: [10, 10, 60, 60], bytes: pngAbu(100) });
  const h1 = P.gambarNada({ id, page: 0, idx: 0, terang: 40, kontras: 0, hitam: 0, cakupan: "halaman" });
  ok("semua di halaman: 2 gambar, hanya halaman itu", h1.diubah === 2 && h1.halaman.join() === "0", h1);
  ok("semua di halaman: keduanya berubah", dekat(titik(id, 0, 30, 30)[0], 151) && dekat(titik(id, 0, 120, 30)[0], 151), [titik(id, 0, 30, 30), titik(id, 0, 120, 30)]);
  ok("halaman lain tidak tersentuh", dekat(titik(id, 1, 30, 30)[0], 100));
  const h2 = P.gambarNada({ id, page: 0, idx: 0, terang: 0, kontras: 0, hitam: 20, cakupan: "semua" });
  ok("seluruh dokumen: 3 gambar di 2 halaman, tiap gambar sekali", h2.diubah === 3 && h2.halaman.join() === "0,1", h2);
  ok("posisi semua gambar tetap", daftar(id, 0).length === 2 && daftar(id, 1).length === 1 && daftar(id, 1)[0].bbox.map(Math.round).join() === "10,10,60,60");
  P.tutup({ id });
}
// ---- lapisan: gambar di belakang teks tetap di belakang
{
  const berkas = new URL("./contoh.pdf", import.meta.url);
  const { id } = P.buka({ bytes: new Uint8Array(readFileSync(berkas)) });
  const baris = P.teksBlok({ id, page: 0 }).blocks.flatMap(b => b.lines)[0], r = baris.bbox;
  P.gambarTambah({ id, page: 0, rect: [r[0] - 5, r[1] - 5, r[2] + 5, r[3] + 5], bytes: pngAbu(180) });
  const c = daftar(id).find(g => Math.abs(g.bbox[0] - (r[0] - 5)) < 1);
  P.gambarLapis({ id, page: 0, idx: c.idx, ke: "belakang" });
  const c2 = daftar(id).find(g => Math.abs(g.bbox[0] - (r[0] - 5)) < 1);
  ok("sebelum: di belakang teks", c2.depan === false);
  P.gambarNada({ id, page: 0, idx: c2.idx, terang: 20, kontras: 0, hitam: 0 });
  const c3 = daftar(id).find(g => Math.abs(g.bbox[0] - (r[0] - 5)) < 1);
  ok("sesudah: tetap di belakang teks", c3 && c3.depan === false);
  ok("teks halaman tetap ada", P.teksBlok({ id, page: 0 }).blocks.flatMap(b => b.lines).some(l => l.teks === baris.teks));
  P.tutup({ id });
}
