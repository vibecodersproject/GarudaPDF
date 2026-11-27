// Uji cepat API MuPDF.js yang dipakai mesin PDFku. Jalankan: node uji/uji-mupdf.mjs
import * as mupdf from "mupdf";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const doc = mupdf.Document.openDocument(readFileSync(join(here, "contoh.pdf")), "application/pdf");
console.log("halaman:", doc.countPages(), "pdf:", doc.isPDF(), "judul:", doc.getMetaData("info:Title"));
const pdf = doc.asPDF();
const page = pdf.loadPage(0);
console.log("bounds:", page.getBounds());

// render
const pix = page.toPixmap(mupdf.Matrix.scale(1, 1), mupdf.ColorSpace.DeviceRGB, false, true);
console.log("pixmap:", pix.getWidth(), "x", pix.getHeight(), "png bytes:", pix.asPNG().length);

// teks & cari
const st = page.toStructuredText("preserve-whitespace");
console.log("cari 'kereta':", JSON.stringify(page.search("kereta", {})).slice(0, 120));
console.log("teks:", st.asText().slice(0, 80).replace(/\n/g, " | "));

// anotasi tinta
const ink = page.createAnnotation("Ink");
ink.setInkList([[[100, 100], [150, 120], [200, 100]], [[100, 200], [200, 220]]]);
ink.setColor([1, 0, 0]);
ink.setBorderWidth(3);
ink.setOpacity(0.9);
ink.update();
const annots = page.getAnnotations();
console.log("anotasi:", annots.map(a => a.getType()), "inklist:", JSON.stringify(annots[0].getInkList()));
console.log("flags:", annots[0].getFlags(), "IS_HIDDEN:", mupdf.PDFAnnotation.IS_HIDDEN);

// render tanpa tinta (sembunyikan sementara)
annots[0].setFlags(annots[0].getFlags() | mupdf.PDFAnnotation.IS_HIDDEN);
const pix2 = page.toPixmap(mupdf.Matrix.scale(1, 1), mupdf.ColorSpace.DeviceRGB, false, true);
annots[0].setFlags(annots[0].getFlags() & ~mupdf.PDFAnnotation.IS_HIDDEN);
console.log("render tanpa tinta ok:", pix2.getWidth());

// putar halaman + simpan
const obj = page.getObject();
obj.put("Rotate", 90);
const out = pdf.saveToBuffer("garbage,compress");
writeFileSync(join(here, "_keluaran-uji.pdf"), out.asUint8Array());
console.log("simpan ok:", out.getLength(), "byte; outline:", doc.loadOutline());
