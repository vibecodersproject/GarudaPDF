// OCR offline (Tesseract.js, bahasa Indonesia + Inggris). Data bahasa disalin dari node_modules ke folder data aplikasi.
const fs = require("node:fs");
const path = require("node:path");

let pekerja = null, siap = null, folderData = "";

function siapkanData(dirTujuan) {
  fs.mkdirSync(dirTujuan, { recursive: true });
  for (const bhs of ["ind", "eng"]) {
    const tujuan = path.join(dirTujuan, `${bhs}.traineddata.gz`);
    // 4.0.0_best_int: cukup akurat & kecil (±1–3 MB per bahasa)
    const sumber = require.resolve(`@tesseract.js-data/${bhs}/4.0.0_best_int/${bhs}.traineddata.gz`);
    const ukuran = fs.statSync(sumber).size;
    try { if (fs.statSync(tujuan).size === ukuran) continue; } catch {} // salinan setengah jadi disalin ulang
    const tmp = tujuan + ".tmp";
    fs.copyFileSync(sumber, tmp);
    fs.renameSync(tmp, tujuan);
  }
}

async function mulai(dirData) {
  if (siap) return siap;
  folderData = dirData;
  siap = (async () => {
    siapkanData(path.join(dirData, "tessdata"));
    const { createWorker } = require("tesseract.js");
    pekerja = await createWorker(["ind", "eng"], 1, {
      langPath: path.join(dirData, "tessdata"),
      cachePath: path.join(dirData, "tessdata-cache"),
      gzip: true,
      logger: () => {},
      errorHandler: (e) => console.error("ocr:", e),
    });
    await pekerja.setParameters({ preserve_interword_spaces: "1" });
    return pekerja;
  })();
  try { return await siap; } catch (e) { siap = null; throw e; }
}

// gambar PNG (bytes) → kata [{teks, x0,y0,x1,y1, conf}] dalam piksel gambar
async function kenali(dirData, png) {
  const w = await mulai(dirData);
  const { data } = await w.recognize(Buffer.from(png), {}, { blocks: true, text: true });
  const kata = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const k of l.words || []) {
    const t = (k.text || "").trim();
    if (!t || k.confidence < 30) continue;
    kata.push({ teks: t, x0: k.bbox.x0, y0: k.bbox.y0, x1: k.bbox.x1, y1: k.bbox.y1, conf: k.confidence });
  }
  return { kata, teks: data.text || "" };
}

async function berhenti() { if (pekerja) { try { await pekerja.terminate(); } catch {} } pekerja = null; siap = null; }

module.exports = { kenali, berhenti, siapkanData };
