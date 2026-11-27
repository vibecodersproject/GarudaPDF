// Uji edit teks memakai font asli: Arial tetap Arial (bukan Times), baris lain tidak tersentuh, teks bisa dicari,
// berkas tidak membengkak. Jalankan: node uji/uji-edit-font.mjs [berkas.pdf halaman]
// (bawaan: uji/contoh-arial.pdf buatan sendiri — Arial subset Identity-H + ToUnicode seperti keluaran Office)
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const rata = s => s.replace(/\u00a0/g, " ");

const contoh = join(here, "contoh-arial.pdf");
if (!existsSync(contoh)) {
  const doc = new mupdf.PDFDocument();
  const arial = new mupdf.Font("ArialMT", "C:\\Windows\\Fonts\\arial.ttf");
  const arialB = new mupdf.Font("Arial-BoldMT", "C:\\Windows\\Fonts\\arialbd.ttf");
  const res = doc.newDictionary(); const fd = doc.newDictionary();
  fd.put("F1", doc.addFont(arial)); fd.put("F2", doc.addFont(arialB)); res.put("Font", fd);
  const hex = (f, s) => [...s].map(c => f.encodeCharacter(c.codePointAt(0)).toString(16).padStart(4, "0")).join("");
  const isi = `BT /F2 20 Tf 50 780 Td <${hex(arialB, "Judul Rencana Keselamatan")}> Tj ET\n` +
    `BT /F1 11 Tf 50 740 Td <${hex(arial, "Fitur Rencana Keselamatan hanya tersedia pada akun")}> Tj ET\n` +
    `BT /F1 11 Tf 50 726 Td <${hex(arial, "Manager / Safety Officer.")}> Tj ET\n` +
    `BT /F1 11 Tf 50 690 Td <${hex(arial, "Baris lain yang tidak boleh berubah.")}> Tj ET\n`;
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, isi));
  writeFileSync(contoh, doc.saveToBuffer("garbage,compress").asUint8Array());
}

const berkas = process.argv[2] || contoh, hal = +(process.argv[3] || 1) - 1;
const ukuranAwal = P.simpan({ id: P.buka({ path: berkas }).id }).bytes.length;
const { id } = P.buka({ path: berkas });
const baris = () => P.teksBlok({ id, page: hal }).blocks.flatMap(b => b.lines);
const semua = baris();
const sasaran = semua.find(l => /Fitur Rencana Keselamatan/.test(rata(l.teks))) || semua[0];
ok("baris sasaran ditemukan", !!sasaran, sasaran && `${sasaran.font.nama} css=${sasaran.font.css} ${sasaran.size.toFixed(1)}pt`);
ok("editor tahu nama font CSS asli (bukan Times)", sasaran && /arial/i.test(sasaran.font.css || ""), sasaran && sasaran.font.css);
const lainSebelum = semua.filter(l => l !== sasaran).map(l => rata(l.teks).trim());
const ganti = (l, teks) => P.teksGanti({ id, page: hal, hapus: [l.bbox], baris: [{ teks, x: l.origin[0], y: l.origin[1], size: l.size, font: l.font, color: l.color }] });

// 1) edit biasa: huruf yang ada di subset -> font tertanam asli dipakai ulang, tanpa font baru
const teks1 = "Fitur Rencana Keselamatan hanya untuk Manager";
const h1 = ganti(sasaran, teks1);
ok("tanpa font pengganti", h1.pengganti.length === 0, JSON.stringify(h1.pengganti));
let hasil = baris().find(l => rata(l.teks).includes("hanya untuk Manager"));
// (contoh-arial.pdf memetakan glyph spasi ke U+00A0 di ToUnicode-nya sendiri, jadi spasi diratakan dulu)
ok("teks baru ada & bisa dicari", !!hasil && rata(hasil.teks).includes(teks1), hasil && JSON.stringify(hasil.teks.trim()));
ok("font hasil = font asli dokumen (bukan Times/Helvetica)", hasil && hasil.font.nama === sasaran.font.nama, hasil && hasil.font.nama);
ok("ukuran huruf sama", hasil && Math.abs(hasil.size - sasaran.size) < 0.05, hasil && hasil.size.toFixed(2));
ok("posisi baseline sama", hasil && Math.abs(hasil.origin[1] - sasaran.origin[1]) < 0.5 && Math.abs(hasil.origin[0] - sasaran.origin[0]) < 0.5);
const lainSesudah = baris().filter(l => l !== hasil).map(l => rata(l.teks).trim());
const hilang = lainSebelum.filter(t => !lainSesudah.includes(t));
ok("baris lain tidak tersentuh", hilang.length === 0, hilang.join(" | "));
const ukuran1 = P.simpan({ id }).bytes.length;
ok("berkas tidak membengkak (font asli dipakai ulang)", ukuran1 - ukuranAwal < 30 * 1024, `${(ukuranAwal / 1024).toFixed(0)} KB -> ${(ukuran1 / 1024).toFixed(0)} KB`);

// 2) huruf di luar subset & simbol: huruf -> font Windows yang sama (Arial), ✓ -> Segoe UI Symbol
const teks2 = "Zebra QWERTY ✓ selesai 2026";
const h2 = ganti(hasil, teks2);
ok("tanpa font pengganti (edit 2)", h2.pengganti.length === 0, JSON.stringify(h2.pengganti));
const { bytes } = P.simpan({ id });
const ulang = mupdf.Document.openDocument(bytes, "application/pdf").loadPage(hal);
const teksUlang = rata(ulang.toStructuredText().asText());
ok("setelah disimpan & dibuka ulang, teks baru utuh", teksUlang.includes(teks2), JSON.stringify(teksUlang.split("\n").find(s => s.includes("Zebra"))));
const fontHuruf = new Map();
ulang.toStructuredText().walk({ onChar(c, o, font) { if ("ZQ✓2".includes(c)) fontHuruf.set(c, font.getName()); } });
ok("huruf baru tetap keluarga Arial, ✓ memakai Segoe UI Symbol", [..."ZQ2"].every(c => /Arial/i.test(fontHuruf.get(c) || "")) && /Segoe/i.test(fontHuruf.get("✓") || ""), JSON.stringify(Object.fromEntries(fontHuruf)));
console.log(`  ukuran akhir ${(bytes.length / 1024).toFixed(0)} KB (Arial/Segoe UI Symbol ditanam hanya bila hurufnya tak ada di subset)`);

writeFileSync(join(here, "_edit-font.png"), ulang.toPixmap(mupdf.Matrix.scale(1.5, 1.5), mupdf.ColorSpace.DeviceRGB, false, true).asPNG());
console.log("render:", join(here, "_edit-font.png"));
