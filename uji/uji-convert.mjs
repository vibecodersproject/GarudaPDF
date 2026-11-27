// Uji konversi ke gambar, Word (bawaan & Microsoft Word bila ada), Excel, PowerPoint. Jalankan: node uji/uji-convert.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import { createRequire } from "node:module";
import { existsSync, statSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const K = require("../src/main/convert.js");
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "_convert"); mkdirSync(out, { recursive: true });
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const mesin = async (cmd, args) => P[cmd](args);
const kb = p => existsSync(p) ? (statSync(p).size / 1024).toFixed(0) + " KB" : "tidak ada";

const r = P.buka({ path: join(here, "contoh.pdf") });
const gb = await K.keGambar(mesin, { id: r.id, indices: [0, 2], dpi: 100, format: "png", folder: out, namaDasar: "contoh" });
ok("gambar PNG per halaman", gb.length === 2 && gb.every(existsSync), gb.map(p => p.split(/[\\/]/).pop()).join(", "));

await K.keWord(mesin, { id: r.id, n: r.pages.length, tujuan: join(out, "contoh-bawaan.docx"), pakaiWord: false });
ok("Word bawaan (.docx)", existsSync(join(out, "contoh-bawaan.docx")), kb(join(out, "contoh-bawaan.docx")));
const zipTeks = readFileSync(join(out, "contoh-bawaan.docx")).includes("PK");
ok("docx berformat zip", zipTeks);

// Microsoft Word bisa menunggu klik OK (dialog konversi PDF) → hanya diuji bila PDFKU_UJI_WORD=1 (ada orang di depan layar).
// Tanpa itu, diuji jalur cadangannya: batas waktu singkat → proses Word milik konversi dihentikan → hasil bawaan tetap jadi.
if (await K.adaWord()) {
  const t0 = Date.now();
  const tunggu = process.env.PDFKU_UJI_WORD === "1";
  const h = await K.keWord(mesin, { id: r.id, n: r.pages.length, tujuan: join(out, "contoh-word.docx"), batasMs: tunggu ? 180000 : 20000 });
  ok(tunggu ? "Word lewat Microsoft Word" : "Word macet → cadangan bawaan", (tunggu ? h.cara === "word" : true) && existsSync(join(out, "contoh-word.docx")), `cara=${h.cara} ${h.alasan || ""} ${kb(join(out, "contoh-word.docx"))}, ${((Date.now() - t0) / 1000).toFixed(0)} dtk`);
} else console.log("LEWATI Microsoft Word tidak terpasang");

await K.keExcel(mesin, { id: r.id, indices: [0, 1], tujuan: join(out, "contoh.xlsx") });
const ExcelJS = require("exceljs"); const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(join(out, "contoh.xlsx"));
ok("Excel: 2 sheet, ada teks judul", wb.worksheets.length === 2 && String(wb.worksheets[0].getRow(1).getCell(1).value).includes("Nota Dinas"), kb(join(out, "contoh.xlsx")));

// halaman tanpa teks (scan) tidak boleh menggagalkan Excel
const scan = P.buka({ path: join(here, "scan.pdf") });
let galatScan = ""; try { await K.keExcel(mesin, { id: scan.id, indices: [0], tujuan: join(out, "scan.xlsx") }); } catch (e) { galatScan = e.message; }
ok("Excel dari halaman scan (tanpa teks) tidak gagal", !galatScan && existsSync(join(out, "scan.xlsx")), galatScan);

await K.kePpt(mesin, { id: r.id, indices: [0, 1, 2], pages: r.pages, tujuan: join(out, "contoh.pptx") });
ok("PowerPoint 3 slide", existsSync(join(out, "contoh.pptx")) && statSync(join(out, "contoh.pptx")).size > 50000, kb(join(out, "contoh.pptx")));
console.log("selesai");
