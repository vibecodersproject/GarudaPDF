// Membuat uji/contoh.pdf (5 halaman, teks dummy, ukuran campur) untuk pengujian.
// Jalankan: node uji/buat-contoh.mjs
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
pdf.setTitle("Contoh PDFku");
pdf.setAuthor("PDFku uji");

const ukuran = [[595, 842], [595, 842], [842, 595], [612, 792], [595, 842]];
const judul = ["Nota Dinas Contoh", "Lampiran Tabel", "Halaman Lanskap", "Surat Letter", "Penutup"];
const isi = [
  "Ini halaman uji untuk PDFku. Teks ini bisa dicari, diblok, dan disalin.",
  "Kata kunci untuk pencarian: keselamatan, kereta, workshop, fatigue.",
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod",
  "tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam.",
];

for (let i = 0; i < ukuran.length; i++) {
  const [w, h] = ukuran[i];
  const page = pdf.addPage([w, h]);
  page.drawRectangle({ x: 36, y: h - 90, width: w - 72, height: 54, color: rgb(0.93, 0.95, 1) });
  page.drawText(judul[i], { x: 48, y: h - 70, size: 22, font: bold, color: rgb(0.1, 0.2, 0.5) });
  page.drawText(`Halaman ${i + 1} dari ${ukuran.length}`, { x: 48, y: h - 100, size: 11, font });
  isi.forEach((t, k) => page.drawText(t, { x: 48, y: h - 150 - k * 20, size: 12, font }));
  for (let k = 0; k < 18; k++) {
    page.drawText(`${i + 1}.${k + 1}  Baris isi dummy nomor ${k + 1} pada halaman ${i + 1}.`, {
      x: 48, y: h - 250 - k * 18, size: 11, font, color: rgb(0.2, 0.2, 0.2),
    });
  }
  page.drawText("PDFku", { x: w - 120, y: 30, size: 10, font, color: rgb(0.6, 0.6, 0.6), rotate: degrees(0) });
}
writeFileSync(join(here, "contoh.pdf"), await pdf.save());
console.log("ditulis uji/contoh.pdf");
