// Uji edit teks, objek gambar, formulir, ratakan tanpa Electron. Jalankan: node uji/uji-edit.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const teks = (id, i) => P.teks({ id, page: i }).teks;

const r = P.buka({ path: join(here, "formulir.pdf") });
const id = r.id;

// --- edit teks ---
let { blocks } = P.teksBlok({ id, page: 0 });
const blok = blocks.find(b => b.lines.some(l => l.teks.includes("Paragraf ini")));
ok("blok teks ditemukan", !!blok && blok.lines.length === 2, blok && blok.lines.map(l => `${l.font.nama} ${l.size.toFixed(1)} bold=${l.font.bold} warna=${l.color.map(v => v.toFixed(1))}`).join(" | "));
const l0 = blok.lines[0], l1 = blok.lines[1];
P.teksGanti({ id, page: 0, bbox: blok.bbox, baris: [
  { teks: "Paragraf ini SUDAH DIGANTI lewat PDFku.", x: l0.origin[0], y: l0.origin[1], size: l0.size, font: l0.font, color: l0.color },
  { teks: "Baris kedua juga diganti, tetap tebal & merah.", x: l1.origin[0], y: l1.origin[1], size: l1.size, font: l1.font, color: l1.color },
] });
let t = teks(id, 0);
ok("teks lama hilang, teks baru ada", !t.includes("contoh teks yang akan diedit") && t.includes("SUDAH DIGANTI") && t.includes("tetap tebal"));
({ blocks } = P.teksBlok({ id, page: 0 }));
const baru = blocks.find(b => b.lines.some(l => l.teks.includes("tetap tebal")));
ok("baris baru memakai font tebal serupa", baru && /Bold/.test(baru.lines.find(l => l.teks.includes("tetap tebal")).font.nama));

// --- objek gambar ---
let { daftar: gbr } = P.gambarDaftar({ id, page: 0 });
ok("gambar ditemukan", gbr.length === 1, JSON.stringify(gbr[0] && gbr[0].bbox.map(Math.round)));
const bb = gbr[0].bbox;
P.gambarUbah({ id, page: 0, idx: 0, rectBaru: [bb[0] + 200, bb[1] - 20, bb[0] + 200 + (bb[2] - bb[0]) * 0.7, bb[1] - 20 + (bb[3] - bb[1]) * 0.7] });
({ daftar: gbr } = P.gambarDaftar({ id, page: 0 }));
ok("gambar dipindah & dikecilkan", gbr.length === 1 && Math.abs(gbr[0].bbox[0] - (bb[0] + 200)) < 2 && Math.abs((gbr[0].bbox[2] - gbr[0].bbox[0]) - (bb[2] - bb[0]) * 0.7) < 2, JSON.stringify(gbr[0] && gbr[0].bbox.map(Math.round)));
const pngKecil = P.render({ id: r.id, page: 0, scale: 0.1, rotate: 0, tanpaTinta: false }).png;
P.gambarTambah({ id, page: 0, rect: [400, 600, 500, 700], bytes: pngKecil.buffer });
({ daftar: gbr } = P.gambarDaftar({ id, page: 0 }));
ok("gambar baru ditambah", gbr.length === 2);
P.gambarUbah({ id, page: 0, idx: 1, rectBaru: null });
({ daftar: gbr } = P.gambarDaftar({ id, page: 0 }));
ok("gambar dihapus", gbr.length === 1);

// --- formulir ---
let { daftar: f } = P.formulirBaca({ id, page: 0 });
ok("widget terbaca", f.length === 7, f.map(w => `${w.nama}:${w.type}`).join(","));
const cari = n => f.find(w => w.nama === n);
P.formulirIsi({ id, page: 0, ref: cari("nama").ref, nilai: "Budi Santoso" });
P.formulirIsi({ id, page: 0, ref: cari("nipp").ref, nilai: "12345" });
P.formulirIsi({ id, page: 0, ref: cari("alasan").ref, nilai: "Keperluan keluarga\ndua hari" });
P.formulirIsi({ id, page: 0, ref: cari("setuju").ref, nilai: true });
P.formulirIsi({ id, page: 0, ref: cari("unit").ref, nilai: "Daop 2" });
const radio = f.filter(w => w.type === "radiobutton");
P.formulirIsi({ id, page: 0, ref: radio[1].ref, nilai: true });
({ daftar: f } = P.formulirBaca({ id, page: 0 }));
ok("nilai teks tersimpan", cari("nama").nilai === "Budi Santoso" && cari("nipp").nilai === "12345");
ok("centang & pilihan", cari("setuju").aktif === true && cari("unit").nilai === "Daop 2");
ok("radio kedua aktif", f.filter(w => w.type === "radiobutton")[1].aktif === true && f.filter(w => w.type === "radiobutton")[0].aktif === false);
ok("formulirAda", P.formulirAda({ id }).jumlah === 7);

writeFileSync(join(here, "_edit-sebelum-ratakan.png"), P.render({ id, page: 0, scale: 1, rotate: 0, tanpaTinta: false }).png);
// --- ratakan ---
P.ratakan({ id, anotasi: true, formulir: true });
({ daftar: f } = P.formulirBaca({ id, page: 0 }));
ok("setelah ratakan: widget hilang", f.length === 0);
t = teks(id, 0);
ok("nilai formulir jadi teks halaman", t.includes("Budi Santoso") && t.includes("Daop 2"));
writeFileSync(join(here, "_edit-hal1.png"), P.render({ id, page: 0, scale: 1, rotate: 0, tanpaTinta: false }).png);
const { bytes } = P.simpan({ id });
writeFileSync(join(here, "_edit-hasil.pdf"), bytes);
ok("simpan", mupdf.Document.openDocument(bytes, "application/pdf").countPages() === 1, bytes.length + " byte");
console.log("selesai");
