// Uji ubah gambar/Office → PDF. Jalankan: node uji/uji-kepdf.mjs   (Office diuji hanya bila terpasang; batas 90 dtk)
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const K = require("../src/main/convert.js");
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "_kepdf"); mkdirSync(out, { recursive: true });
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const mesin = async (cmd, args) => P[cmd](args);

// gambar → PDF
const src = P.buka({ path: join(here, "contoh.pdf") });
const png = P.renderGambar({ id: src.id, page: 0, dpi: 150, format: "png" });
writeFileSync(join(out, "foto.png"), png.bytes);
await K.kePdf(mesin, join(out, "foto.png"), join(out, "foto.pdf"));
const d = mupdf.Document.openDocument(readFileSync(join(out, "foto.pdf")), "application/pdf");
const b = d.loadPage(0).getBounds();
ok("PNG → PDF, ukuran halaman ≈ A4 (150 dpi)", d.countPages() === 1 && Math.abs(b[2] - 595) < 2 && Math.abs(b[3] - 842) < 2, `${Math.round(b[2])}x${Math.round(b[3])} pt`);
ok("jenis sumber dikenali", K.jenisSumberPdf("a.docx") === "word" && K.jenisSumberPdf("b.xlsx") === "excel" && K.jenisSumberPdf("c.pptx") === "ppt" && K.jenisSumberPdf("d.jpg") === "gambar" && K.jenisSumberPdf("e.exe") === null);

// Word → PDF (bila ada); docx dibuat dari uji-convert bawaan
if (await K.adaWord()) {
  await K.keWord(mesin, { id: src.id, n: 2, tujuan: join(out, "sumber.docx"), pakaiWord: false });
  const t0 = Date.now();
  try {
    const { officeKePdf } = { officeKePdf: null };
    await K.kePdf(mesin, join(out, "sumber.docx"), join(out, "sumber.pdf"));
    const w = mupdf.Document.openDocument(readFileSync(join(out, "sumber.pdf")), "application/pdf");
    ok("DOCX → PDF lewat Word", w.countPages() >= 1 && w.loadPage(0).toStructuredText("").asText().includes("Nota Dinas"), `${w.countPages()} hal, ${((Date.now() - t0) / 1000).toFixed(0)} dtk`);
  } catch (e) { ok("DOCX → PDF lewat Word", false, e.message); }
  // batch: 2 docx + 1 png dalam satu panggilan → Word dibuka sekali
  await K.keWord(mesin, { id: src.id, n: 1, tujuan: join(out, "sumber2.docx"), pakaiWord: false });
  const t1 = Date.now();
  const hasil = await K.kePdfBanyak(mesin, [{ sumber: join(out, "sumber.docx"), tujuan: join(out, "b1.pdf") }, { sumber: join(out, "sumber2.docx"), tujuan: join(out, "b2.pdf") }, { sumber: join(out, "foto.png"), tujuan: join(out, "b3.pdf") }, { sumber: join(out, "tidak-ada.docx"), tujuan: join(out, "b4.pdf") }]);
  ok("batch 3 berkas sukses, 1 gagal dilaporkan", hasil.filter(h => h.ok).length === 3 && hasil[3].ok === false && hasil[3].galat.length > 0, `${((Date.now() - t1) / 1000).toFixed(0)} dtk; galat: ${hasil[3].galat.slice(0, 60)}`);
} else console.log("LEWATI Word tidak ada");
console.log("selesai");
