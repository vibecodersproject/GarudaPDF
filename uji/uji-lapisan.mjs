// Uji lapisan gambar: gambar sisipan = di depan teks; ke belakang/depan; pindah mempertahankan lapisan;
// gambar lain yang bertumpuk tidak ikut hilang. Jalankan: node uji/uji-lapisan.mjs [berkas.pdf]
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const berkas = process.argv[2] || join(here, "contoh-tabel.pdf");
const png = readFileSync(join(here, "..", "build", "icon.png"));
const { id, pages } = P.buka({ path: berkas });
const daftar = () => P.gambarDaftar({ id, page: 0 }).daftar;
const dekat = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 2);
const cari = r => daftar().find(g => dekat(g.bbox, r));
const baris = P.teksBlok({ id, page: 0 }).blocks.flatMap(b => b.lines)[0];
const awal = daftar().length;

// gambar menutupi baris teks pertama
const R1 = [baris.bbox[0] - 5, baris.bbox[1] - 20, baris.bbox[0] + 120, baris.bbox[1] + 105];
P.gambarTambah({ id, page: 0, rect: R1, bytes: png });
ok("gambar baru bertambah", daftar().length === awal + 1);
ok("gambar sisipan ada di depan teks", cari(R1)?.depan === true, JSON.stringify(cari(R1)?.bbox));

// ke belakang
const hb = (() => { try { P.gambarLapis({ id, page: 0, idx: cari(R1).idx, ke: "belakang" }); return true; } catch (e) { console.log("   ditolak:", e.message); return false; } })();
if (hb) {
  ok("ke belakang: kini di belakang teks", cari(R1)?.depan === false);
  ok("teks tetap ada", P.teksBlok({ id, page: 0 }).blocks.flatMap(b => b.lines).some(l => l.teks === baris.teks));
  // pindah sedikit: lapisan tetap
  const R2 = R1.map((v, i) => v + (i % 2 ? 0 : 4));
  P.gambarUbah({ id, page: 0, idx: cari(R1).idx, rectBaru: R2 });
  ok("pindah: tetap di belakang", cari(R2)?.depan === false);
  P.gambarLapis({ id, page: 0, idx: cari(R2).idx, ke: "depan" });
  ok("ke depan lagi", cari(R2)?.depan === true);
  P.gambarUbah({ id, page: 0, idx: cari(R2).idx, rectBaru: R1 });
  ok("pindah: tetap di depan", cari(R1)?.depan === true);
}

// transparansi: sudut ikon transparan harus tetap terang sesudah gambar dipindah (dulu jadi hitam)
const sudutTerang = (r) => { const h = P.render({ id, page: 0, scale: 2, rotate: 0 }); const pm = new mupdf.Image(h.png).toPixmap(); const px = pm.getPixels(), n = pm.getNumberOfComponents() + pm.getAlpha(), w = pm.getWidth(); const x = Math.round((r[0] + 2) * 2), y = Math.round((r[1] + 2) * 2), i = (y * w + x) * n; return px[i] > 200 && px[i + 1] > 200 && px[i + 2] > 200; };
ok("transparansi saat disisipkan", sudutTerang(R1));
{ const R5 = [R1[0] + 2, R1[1] + 2, R1[2] + 2, R1[3] + 2]; P.gambarUbah({ id, page: 0, idx: cari(R1).idx, rectBaru: R5 }); ok("transparansi tetap sesudah dipindah", sudutTerang(R5)); P.gambarUbah({ id, page: 0, idx: cari(R5).idx, rectBaru: R1 }); }

// gambar kedua bertumpuk: memindah yang satu tidak boleh menghilangkan yang lain
const R3 = [R1[0] + 40, R1[1] + 40, R1[2] + 40, R1[3] + 40];
P.gambarTambah({ id, page: 0, rect: R3, bytes: png });
const R4 = [R3[0] + 150, R3[1], R3[2] + 150, R3[3]];
P.gambarUbah({ id, page: 0, idx: cari(R3).idx, rectBaru: R4 });
ok("gambar bertumpuk tidak ikut hilang", !!cari(R1), `jumlah ${daftar().length}`);
ok("gambar yang dipindah di tempat baru", !!cari(R4));
P.gambarUbah({ id, page: 0, idx: cari(R4).idx, rectBaru: null });
ok("hapus satu gambar saja", !cari(R4) && !!cari(R1));

// riwayat: urungkan ke belakang
const hu = (() => { try { return P.gambarLapis({ _catat: true, id, page: 0, idx: cari(R1).idx, ke: "belakang" }); } catch { return null; } })();
if (hu) { P.urung({ id, token: hu.riwayat }); ok("urungkan lapisan", cari(R1)?.depan === true); }
