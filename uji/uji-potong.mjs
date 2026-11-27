// Uji crop gambar: isi potongan benar (bukan terbalik/bergeser), transparansi ikut, gambar lain aman, data luar potongan hilang.
// Jalankan: node uji/uji-potong.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };

// gambar uji 200x100 empat warna: kiri-atas merah, kanan-atas hijau, kiri-bawah biru, kanan-bawah kuning
const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 200, 100], false);
{ const px = pix.getPixels(), st = pix.getStride(); for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) { const i = y * st + x * 3; const c = y < 50 ? (x < 100 ? [255, 0, 0] : [0, 255, 0]) : (x < 100 ? [0, 0, 255] : [255, 255, 0]); px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; } }
const pngUji = pix.asPNG();

// gambar melewati tepi halaman: kotaknya kotak sebenarnya, jadi digeser lagi tidak gepeng; seluruhnya keluar = ditahan
{
  const d2 = P.dokumenBaru({ w: 595, h: 842 }), id2 = d2.id, L = () => P.gambarDaftar({ id: id2, page: 0 }).daftar[0].bbox.map(Math.round);
  P.gambarTambah({ id: id2, page: 0, rect: [400, 100, 700, 300], bytes: pngUji });
  ok("sebagian keluar: kotak utuh, tidak terpotong tepi halaman", L().join() === "400,100,700,300", L().join());
  const h1 = P.gambarUbah({ id: id2, page: 0, idx: 0, rectBaru: [100, 100, 400, 300] });
  ok("digeser kembali: ukuran utuh", L().join() === "100,100,400,300" && h1.bbox[2] === 400, L().join());
  const h2 = P.gambarUbah({ id: id2, page: 0, idx: 0, rectBaru: [900, 1000, 1200, 1200] });
  ok("diseret seluruhnya ke luar: tetap ada 24 pt di halaman", L().join() === "571,818,871,1018" && Math.round(h2.bbox[0]) === 571, L().join());
  const h3 = P.gambarUbah({ id: id2, page: 0, idx: 0, rectBaru: [-900, -900, -600, -700] });
  ok("diseret ke kiri-atas: tetap ada 24 pt di halaman", L().join() === "-276,-176,24,24" && Math.round(h3.bbox[2]) === 24, L().join());
  P.gambarPotong({ id: id2, page: 0, idx: 0, potong: [0.5, 0.5, 1, 1] });
  ok("potong gambar sebagian keluar: isi benar", L().join() === "-126,-76,24,24", L().join());
  P.tutup({ id: id2 });
}

const doc = P.dokumenBaru({ w: 595, h: 842 }), id = doc.id;
P.gambarTambah({ id, page: 0, rect: [100, 100, 300, 200], bytes: pngUji });
const daftar = () => P.gambarDaftar({ id, page: 0 }).daftar;
ok("gambar tegak bisa dipotong", daftar()[0].tegak === true, JSON.stringify(daftar()[0]));
const warna = (x, y) => { const pm = new mupdf.Image(P.render({ id, page: 0, scale: 2, rotate: 0 }).png).toPixmap(), n = pm.getNumberOfComponents() + pm.getAlpha(), i = Math.round(y * 2) * pm.getStride() + Math.round(x * 2) * n, a = pm.getPixels(); return [a[i], a[i + 1], a[i + 2]]; };
const dekat = (a, b) => a.every((v, k) => Math.abs(v - b[k]) < 40);

// sisakan belahan kanan-bawah (kuning) + sedikit yang lain: l=.25 t=.25 r=1 b=1
const h = P.gambarPotong({ _catat: true, id, page: 0, idx: 0, potong: [0.25, 0.25, 1, 1] });
const g = daftar()[0];
ok("kotak baru tepat", Math.abs(g.bbox[0] - 150) < 1 && Math.abs(g.bbox[1] - 125) < 1 && Math.abs(g.bbox[2] - 300) < 1 && Math.abs(g.bbox[3] - 200) < 1, JSON.stringify(g.bbox));
ok("jumlah piksel ikut terpotong", g.w === 150 && g.h === 75, `${g.w}x${g.h}`);
ok("kiri-atas potongan = merah", dekat(warna(160, 130), [255, 0, 0]), warna(160, 130));
ok("kanan-atas potongan = hijau", dekat(warna(290, 130), [0, 255, 0]), warna(290, 130));
ok("kiri-bawah potongan = biru", dekat(warna(160, 190), [0, 0, 255]), warna(160, 190));
ok("kanan-bawah potongan = kuning", dekat(warna(290, 190), [255, 255, 0]), warna(290, 190));
ok("area yang dibuang kini kosong", dekat(warna(120, 110), [255, 255, 255]), warna(120, 110));
// urungkan
P.urung({ id, token: h.riwayat });
ok("urungkan: gambar utuh lagi", daftar()[0].w === 200 && dekat(warna(110, 110), [255, 0, 0]));
ok("nilai potongan salah ditolak", (() => { try { P.gambarPotong({ id, page: 0, idx: 0, potong: [0.8, 0, 0.2, 1] }); return false; } catch { return daftar().length === 1 && daftar()[0].w === 200; } })());

// transparansi ikut terpotong
const png = readFileSync(join(here, "..", "build", "icon.png"));
const d2 = P.dokumenBaru({ w: 595, h: 842 });
P.gambarTambah({ id: d2.id, page: 0, rect: [100, 100, 300, 300], bytes: png });
P.gambarPotong({ id: d2.id, page: 0, idx: 0, potong: [0, 0, 0.5, 0.5] });
{ const pm = new mupdf.Image(P.render({ id: d2.id, page: 0, scale: 2, rotate: 0 }).png).toPixmap(), n = pm.getNumberOfComponents() + pm.getAlpha(), i = Math.round(102 * 2) * pm.getStride() + Math.round(102 * 2) * n, a = pm.getPixels(); ok("sudut transparan tetap transparan", a[i] > 200 && a[i + 1] > 200 && a[i + 2] > 200, [a[i], a[i + 1], a[i + 2]]); }

// gambar lain yang bertumpuk aman, lapisan belakang tetap
const d3 = P.dokumenBaru({ w: 595, h: 842 });
P.gambarTambah({ id: d3.id, page: 0, rect: [50, 50, 350, 350], bytes: png });
P.gambarTambah({ id: d3.id, page: 0, rect: [100, 100, 300, 200], bytes: pngUji });
const atas = P.gambarDaftar({ id: d3.id, page: 0 }).daftar.find(x => x.w === 200 && x.h === 100);
P.gambarPotong({ id: d3.id, page: 0, idx: atas.idx, potong: [0, 0, 0.5, 1] });
const sisa = P.gambarDaftar({ id: d3.id, page: 0 }).daftar;
ok("gambar lain yang bertumpuk tidak hilang", sisa.length === 2, JSON.stringify(sisa.map(x => [x.w, x.h])));

// data di luar potongan tidak tersisa di berkas
const d4 = P.dokumenBaru({ w: 595, h: 842 });
P.gambarTambah({ id: d4.id, page: 0, rect: [100, 100, 300, 200], bytes: pngUji });
P.gambarPotong({ id: d4.id, page: 0, idx: 0, potong: [0, 0, 0.5, 0.5] });
const simpan = P.simpan({ id: d4.id }).bytes;
const ulang = mupdf.Document.openDocument(simpan, "application/pdf");
const hal = ulang.loadPage(0), st = hal.toStructuredText("preserve-images"); const ukuran = []; st.walk({ onImageBlock(b, t, im) { ukuran.push([im.getWidth(), im.getHeight()]); } });
ok("setelah disimpan, gambar di berkas hanya potongannya", ukuran.length === 1 && ukuran[0][0] === 100 && ukuran[0][1] === 50, JSON.stringify(ukuran));
