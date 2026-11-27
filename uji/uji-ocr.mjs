// Uji OCR offline: halaman contoh dirender jadi gambar (tanpa teks), di-OCR, lalu ditulis sebagai lapisan teks tak terlihat.
// Jalankan: node uji/uji-ocr.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const ocr = require("../src/main/ocr.js");
const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const dirData = join(here, "_ocr-data"); mkdirSync(dirData, { recursive: true });

// "PDF hasil scan": halaman berisi gambar saja
const src = P.buka({ path: join(here, "contoh.pdf") });
const gb = P.renderGambar({ id: src.id, page: 0, dpi: 200, format: "png" });
const doc = new mupdf.PDFDocument();
const img = doc.addImage(new mupdf.Image(gb.bytes));
const res = doc.newDictionary(); const xo = doc.newDictionary(); xo.put("Im0", img); res.put("XObject", xo);
doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, "q 595 0 0 842 0 0 cm /Im0 Do Q"));
const scanBytes = doc.saveToBuffer("garbage,compress").asUint8Array().slice();
writeFileSync(join(here, "scan.pdf"), scanBytes);
const r = P.buka({ bytes: scanBytes.buffer });
ok("PDF scan: tidak ada teks", P.panjangTeks({ id: r.id }).daftar[0] === 0);

const dpi = 300, skala = dpi / 72;
const t0 = Date.now();
const png = P.renderGambar({ id: r.id, page: 0, dpi, format: "png", denganAnotasi: false }).bytes;
const { kata, teks } = await ocr.kenali(dirData, png);
const detik = ((Date.now() - t0) / 1000).toFixed(1);
ok("OCR mengenali kata", kata.length > 100, `${kata.length} kata, ${detik} dtk`);
ok("OCR akurat (kata kunci)", /Nota Dinas Contoh/.test(teks) && /keselamatan/i.test(teks) && /kereta/i.test(teks), JSON.stringify(teks.slice(0, 80)));
P.ocrTulis({ id: r.id, page: 0, kata: kata.map(k => ({ teks: k.teks, x0: k.x0 / skala, y0: k.y0 / skala, x1: k.x1 / skala, y1: k.y1 / skala })) });
const hasil = P.cari({ id: r.id, needle: "kereta" }).hasil;
ok("setelah OCR: kata bisa dicari", hasil.length >= 1);
const asli = P.cari({ id: src.id, needle: "kereta" }).hasil[0].kotak[0];
const baru = hasil[0].kotak[0];
ok("posisi hasil cari dekat posisi asli", Math.abs(asli[0] - baru[0]) < 6 && Math.abs(asli[1] - baru[1]) < 6, `asli ${asli.map(Math.round)} vs OCR ${baru.map(Math.round)}`);
const sel = P.pilihTeks({ id: r.id, page: 0, a: [40, 150], b: [560, 185] });
ok("setelah OCR: teks bisa diblok & disalin", /Kata kunci/i.test(sel.teks), JSON.stringify(sel.teks.slice(0, 60)));
writeFileSync(join(here, "_scan-ocr.pdf"), P.simpan({ id: r.id }).bytes);
await ocr.berhenti();
console.log("selesai");
