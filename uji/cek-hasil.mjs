// Periksa PDF hasil uji: jumlah anotasi tinta & coretan per halaman. Jalankan: node uji/cek-hasil.mjs [berkas]
import * as mupdf from "mupdf";
import { readFileSync } from "node:fs";
const berkas = process.argv[2] || new URL("./contoh-hasil-uji.pdf", import.meta.url);
const doc = mupdf.Document.openDocument(readFileSync(berkas), "application/pdf");
console.log("halaman:", doc.countPages());
for (let i = 0; i < doc.countPages(); i++) {
  const p = doc.loadPage(i);
  const a = p.getAnnotations().filter(x => x.getType() === "Ink");
  if (!a.length) continue;
  console.log(`hal ${i + 1}: ${a.length} anotasi tinta`);
  for (const x of a) console.log("   warna", x.getColor(), "lebar", x.getBorderWidth(), "opasitas", x.getOpacity(), "coretan", x.getInkList().map(j => j.length + " titik").join(", "));
}
