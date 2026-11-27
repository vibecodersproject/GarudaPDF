// Uji anotasi komentar/markup/bentuk/stempel tanpa Electron. Jalankan: node uji/uji-anotasi.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };

const r = P.buka({ path: join(here, "contoh.pdf") });
const id = r.id, penulis = "Budi (uji)";

let a = P.anotasiBuat({ id, page: 0, jenis: "FreeText", rect: [60, 480, 320, 520], teks: "Mohon ditindaklanjuti.\nTerima kasih.", size: 12, color: [0.8, 0.1, 0.1], penulis }).anot;
ok("typewriter dibuat", a.type === "FreeText" && a.teks.includes("Mohon") && a.penulis === penulis, JSON.stringify(a.rect));

let n = P.anotasiBuat({ id, page: 0, jenis: "Text", rect: [500, 100, 520, 120], teks: "Catatan tempel: cek nomor surat.", icon: "Comment", color: [1, 0.8, 0], penulis }).anot;
ok("catatan tempel", n.type === "Text" && n.icon === "Comment");

const sel = P.pilihTeks({ id, page: 0, a: [48, 150], b: [300, 170] });
ok("seleksi teks -> quad", sel.quads.length >= 1 && sel.teks.length > 5, JSON.stringify(sel.teks.slice(0, 40)));
let h = P.anotasiBuat({ id, page: 0, jenis: "Highlight", quads: sel.quads, color: [1, 0.9, 0.2], teks: sel.teks, penulis }).anot;
ok("highlight", h.type === "Highlight");
P.anotasiBuat({ id, page: 0, jenis: "Underline", quads: P.pilihTeks({ id, page: 0, a: [48, 170], b: [300, 190] }).quads, color: [0, 0.3, 1], penulis });
P.anotasiBuat({ id, page: 0, jenis: "StrikeOut", quads: P.pilihTeks({ id, page: 0, a: [48, 190], b: [300, 210] }).quads, color: [1, 0, 0], penulis });

let k = P.anotasiBuat({ id, page: 0, jenis: "Square", rect: [40, 240, 300, 300], color: [0.1, 0.5, 0.2], interior: [0.9, 1, 0.9], borderWidth: 2, opacity: 0.8, penulis }).anot;
ok("kotak", k.type === "Square" && k.interior);
P.anotasiBuat({ id, page: 0, jenis: "Circle", rect: [320, 240, 420, 300], color: [0.5, 0.1, 0.6], borderWidth: 3, penulis });
let g = P.anotasiBuat({ id, page: 0, jenis: "Line", line: [[60, 560], [300, 600]], color: [0, 0, 0], borderWidth: 2, panah: true, penulis }).anot;
ok("panah", g.type === "Line" && g.line && g.line.length === 2);

// stempel gambar: pakai PNG render halaman kecil sebagai gambar uji
const png = P.render({ id, page: 1, scale: 0.2, rotate: 0, tanpaTinta: false }).png;
let s = P.anotasiBuat({ id, page: 0, jenis: "Stamp", rect: [380, 620, 540, 700], png: png.buffer, teks: "Stempel: DISETUJUI", penulis }).anot;
ok("stempel gambar", s.type === "Stamp" && Math.abs(s.rect[2] - s.rect[0] - 160) < 1, JSON.stringify(s.rect));

let daftar = P.anotasiBaca({ id, page: 0 }).daftar;
ok("daftar anotasi hal 1", daftar.length === 9, daftar.map(x => x.type).join(","));

a = P.anotasiUbah({ id, page: 0, ref: a.ref, ubah: { teks: "Sudah diubah.", rect: [60, 480, 320, 500], size: 14 } }).anot;
ok("ubah typewriter", a.teks === "Sudah diubah." && a.size === 14);
P.anotasiUbah({ id, page: 0, ref: s.ref, ubah: { rect: [380, 620, 460, 660] } });
ok("ubah ukuran stempel", Math.abs(P.anotasiBaca({ id, page: 0 }).daftar.find(x => x.ref === s.ref).rect[2] - 460) < 1);

ok("hapus", P.anotasiHapus({ id, page: 0, ref: n.ref }).ok && P.anotasiBaca({ id, page: 0 }).daftar.length === 8);
ok("semua", P.anotasiSemua({ id }).daftar.length === 8);

writeFileSync(join(here, "_anotasi-hal1.png"), P.render({ id, page: 0, scale: 1, rotate: 0, tanpaTinta: false }).png);
const { bytes } = P.simpan({ id });
const cek = mupdf.Document.openDocument(bytes, "application/pdf");
const pg = cek.loadPage(0);
ok("simpan & buka ulang", pg.getAnnotations().length === 8, `${bytes.length} byte`);
console.log("selesai");
