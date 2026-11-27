// Membuat uji/formulir.pdf: formulir (teks, kotak centang, radio, pilihan) + gambar tertanam. Jalankan: node uji/buat-formulir.mjs
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as mupdf from "mupdf";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
// gambar uji: render halaman 2 contoh.pdf kecil
const src = mupdf.Document.openDocument(readFileSync(join(here, "contoh.pdf")), "application/pdf");
const pix = src.loadPage(1).toPixmap(mupdf.Matrix.scale(0.3, 0.3), mupdf.ColorSpace.DeviceRGB, false, false);
const pngBytes = pix.asPNG();

const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
const page = pdf.addPage([595, 842]);
page.drawText("FORMULIR PERMOHONAN CUTI", { x: 48, y: 790, size: 18, font: bold, color: rgb(0.1, 0.2, 0.5) });
page.drawText("Isi formulir di bawah ini dengan lengkap.", { x: 48, y: 768, size: 11, font });
const form = pdf.getForm();
const label = (t, y) => page.drawText(t, { x: 48, y, size: 11, font });
label("Nama lengkap", 730); form.createTextField("nama").addToPage(page, { x: 180, y: 722, width: 300, height: 22 });
label("NIPP", 695); const nipp = form.createTextField("nipp"); nipp.setMaxLength(8); nipp.addToPage(page, { x: 180, y: 687, width: 120, height: 22 });
label("Alasan", 660); const alasan = form.createTextField("alasan"); alasan.enableMultiline(); alasan.addToPage(page, { x: 180, y: 600, width: 300, height: 70 });
label("Jenis cuti", 570); const jenis = form.createRadioGroup("jenis");
jenis.addOptionToPage("Tahunan", page, { x: 180, y: 562, width: 16, height: 16 }); page.drawText("Tahunan", { x: 202, y: 566, size: 10, font });
jenis.addOptionToPage("Sakit", page, { x: 280, y: 562, width: 16, height: 16 }); page.drawText("Sakit", { x: 302, y: 566, size: 10, font });
label("Setuju syarat", 535); form.createCheckBox("setuju").addToPage(page, { x: 180, y: 528, width: 16, height: 16 });
label("Unit", 500); const unit = form.createDropdown("unit"); unit.addOptions(["ZKA", "Daop 1", "Daop 2", "Daop 8"]); unit.addToPage(page, { x: 180, y: 492, width: 160, height: 22 });
page.drawText("Lampiran foto:", { x: 48, y: 450, size: 11, font });
const png = await pdf.embedPng(pngBytes);
page.drawImage(png, { x: 180, y: 250, width: 150, height: 150 * png.height / png.width });
page.drawText("Paragraf ini adalah contoh teks yang akan diedit lewat alat Edit teks.", { x: 48, y: 200, size: 11, font });
page.drawText("Baris kedua paragraf, dengan huruf tebal.", { x: 48, y: 184, size: 11, font: bold, color: rgb(0.6, 0.1, 0.1) });
writeFileSync(join(here, "formulir.pdf"), await pdf.save());
console.log("ditulis uji/formulir.pdf");
