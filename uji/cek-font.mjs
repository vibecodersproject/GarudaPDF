// Alat riset: daftar font per baris teks di satu halaman PDF (nama, tebal/miring, ukuran, apakah tertanam).
// Pakai: node uji/cek-font.mjs <berkas.pdf> [halaman 1-based]
import * as mupdf from "mupdf";
import fs from "node:fs";
const [, , berkas, hal = "1"] = process.argv;
const doc = mupdf.Document.openDocument(fs.readFileSync(berkas), "application/pdf");
const page = doc.loadPage(+hal - 1);
const st = page.toStructuredText("preserve-whitespace");
let baris = null; const hasil = [];
st.walk({
  beginLine() { baris = { teks: "", font: null, size: 0, fonts: new Set() }; hasil.push(baris); },
  onChar(c, origin, font, size) { baris.teks += c; baris.fonts.add(font.getName()); if (!baris.font) { baris.font = font; baris.size = size; } },
});
for (const b of hasil.filter(b => b.teks.trim())) {
  const f = b.font;
  console.log(`${b.size.toFixed(1)}pt | ${[...b.fonts].join(", ")} | bold=${f.isBold()} italic=${f.isItalic()} serif=${f.isSerif()} | ${b.teks.trim().slice(0, 50)}`);
}
// font di Resources halaman
const res = page.getObject().getInheritable("Resources").get("Font");
if (res && !res.isNull()) res.forEach((v, k) => { const fd = v.resolve(); const desc = fd.get("FontDescriptor"); const d2 = desc.isNull() && fd.get("DescendantFonts").isArray() ? fd.get("DescendantFonts").get(0).resolve().get("FontDescriptor") : desc; const tertanam = d2 && !d2.isNull() && ["FontFile", "FontFile2", "FontFile3"].some(n => !d2.get(n).isNull()); console.log(`  /${k}: ${fd.get("Subtype")} ${fd.get("BaseFont")} enc=${fd.get("Encoding")} tertanam=${tertanam}`); });
