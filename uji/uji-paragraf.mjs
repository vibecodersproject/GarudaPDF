// Uji paragraf per kolom (sel tabel bersebelahan tidak digabung), perataan kiri/tengah/kanan-kiri, dan memindah satu kata.
// Jalankan: node uji/uji-paragraf.mjs [berkas.pdf halaman]  (bawaan: uji/contoh-tabel.pdf buatan sendiri, Arial seperti keluaran Office)
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const rata = s => s.replace(/\u00a0/g, " ").trim();

const contoh = join(here, "contoh-tabel.pdf");
if (!existsSync(contoh)) {
  const doc = new mupdf.PDFDocument();
  const arial = new mupdf.Font("ArialMT", "C:\\Windows\\Fonts\\arial.ttf");
  const res = doc.newDictionary(); const fd = doc.newDictionary();
  fd.put("F1", doc.addFont(arial)); res.put("Font", fd);
  const hex = s => [...s].map(c => arial.encodeCharacter(c.codePointAt(0)).toString(16).padStart(4, "0")).join("");
  const lebar = (s, n) => [...s].reduce((w, c) => w + arial.advanceGlyph(arial.encodeCharacter(c.codePointAt(0)), 0), 0) * n;
  let isi = "";
  // dua sel tabel bersebelahan, teks di tengah sel (seperti tabel dari Excel/Word); baris pertama kedua sel sejajar
  const sel = (cx, baris) => baris.forEach((t, n) => { isi += `BT /F1 8 Tf ${(cx - lebar(t, 8) / 2).toFixed(2)} ${700 - n * 10} Td <${hex(t)}> Tj ET\n`; });
  sel(120, ["2.2 Workshop", "Penyusunan", "IBPR Korporat"]);
  sel(200, ["3.1 Diskusi &", "observasi unit", "Operasi"]);
  // sel di bawahnya (baris tabel berikutnya), jaraknya rapat
  isi += `BT /F1 8 Tf ${(120 - lebar("Kantor Pusat,", 8) / 2).toFixed(2)} 666 Td <${hex("Kantor Pusat,")}> Tj ET\n`;
  // paragraf rata kiri
  ["Paragraf biasa rata kiri baris pertama", "baris kedua lebih pendek", "baris ketiga"].forEach((t, n) => { isi += `BT /F1 10 Tf 60 ${600 - n * 12} Td <${hex(t)}> Tj ET\n`; });
  doc.insertPage(-1, doc.addPage([0, 0, 595, 842], 0, res, isi));
  writeFileSync(contoh, doc.saveToBuffer("garbage,compress").asUint8Array());
}

const berkas = process.argv[2] || contoh, hal = +(process.argv[3] || 1) - 1;
const { id } = P.buka({ path: berkas });
const blok = () => P.teksBlok({ id, page: hal }).blocks;
const cari = (bl, s) => bl.find(b => b.lines.some(l => rata(l.teks).startsWith(s)));

let bl = blok();
const a = cari(bl, "2.2 Workshop"), b = cari(bl, "3.1 Diskusi");
ok("sel bersebelahan jadi paragraf terpisah", a && b && a !== b, a && a.lines.map(l => rata(l.teks)).join(" / "));
ok("satu sel = 3 baris", a && a.lines.length === 3);
ok("jarak antarbaris terbaca (bukan 0–2 pt)", a && Math.abs(a.leading - 10) < 0.6, a && a.leading);
ok("perataan tengah terdeteksi", a && a.rata === "tengah", a && a.rata);
const p = cari(bl, "Paragraf biasa");
ok("perataan kiri terdeteksi", p && p.rata === "kiri", p && p.rata);
ok("sel baris tabel berikutnya tidak ikut digabung", !a.lines.some(l => /Kantor/.test(l.teks)));

// tulis ulang baris kedua sel kiri rata tengah: posisinya tetap di tengah kolom
const tulis = (blk, l, teks, opsi) => P.teksGanti({ id, page: hal, hapus: [l.bbox], baris: [{ teks, x: l.origin[0], y: l.origin[1], size: l.size, font: l.font, color: l.color, kolom: blk.kolom, ...opsi }] });
const tengahKolom = (a.kolom[0] + a.kolom[1]) / 2;
tulis(a, a.lines[1], "Penyusunan Ulang", { rata: "tengah" });
bl = blok();
let l = bl.flatMap(x => x.lines).find(x => rata(x.teks) === "Penyusunan Ulang");
ok("rata tengah: teks baru di tengah kolom", l && Math.abs((l.bbox[0] + l.bbox[2]) / 2 - tengahKolom) < 0.8, l && ((l.bbox[0] + l.bbox[2]) / 2).toFixed(2) + " vs " + tengahKolom.toFixed(2));

// rata kanan-kiri: baris bukan akhir paragraf direnggangkan sampai tepi kanan kolom
const p2 = cari(bl, "Paragraf biasa");
tulis(p2, p2.lines[1], "baris kedua lebih pendek", { rata: "penuh", penuh: true });
l = P.teksKata({ id, page: hal }).lines.filter(x => Math.abs(x.origin[1] - p2.lines[1].origin[1]) < 0.5);
const kanan = Math.max(...l.map(x => x.bbox[2])), kiri = Math.min(...l.map(x => x.bbox[0]));
ok("rata kanan-kiri: sampai tepi kanan kolom", Math.abs(kanan - p2.kolom[1]) < 1, `${kanan.toFixed(1)} vs ${p2.kolom[1].toFixed(1)}`);
ok("rata kanan-kiri: mulai di tepi kiri kolom", Math.abs(kiri - p2.kolom[0]) < 1);
tulis(p2, p2.lines[2], "baris ketiga", { rata: "penuh", penuh: false });
l = P.teksKata({ id, page: hal }).lines.find(x => rata(x.teks) === "baris ketiga");
ok("baris akhir paragraf tidak direnggangkan", l && l.bbox[2] < p2.kolom[1] - 20);

// pindah satu kata: kata tetangga tetap ada
const kal = P.teksKata({ id, page: hal }).lines.find(x => rata(x.teks).startsWith("3.1 Diskusi"));
const kata = kal.kata.find(k => k.teks === "Diskusi"), hk = kata.bbox[3] - kata.bbox[1];
P.teksGanti({ id, page: hal, hapus: [[kata.bbox[0] + 0.3, kata.bbox[1] + hk * 0.18, kata.bbox[2] - 0.3, kata.bbox[3] - hk * 0.18]], baris: [{ teks: kata.teks, x: kata.x, y: kal.origin[1] + 40, size: kal.size, font: kal.font, color: kal.color, potongan: kata.potongan }] });
const sesudah = P.teksKata({ id, page: hal }).lines;
// (celah bekas kata membuat MuPDF memecah baris jadi dua, jadi semua baris di garis dasar itu digabung)
const asal = sesudah.filter(x => Math.abs(x.origin[1] - kal.origin[1]) < 0.5 && x.bbox[0] > 150).map(x => x.teks).join("|");
ok("kata pindah ke posisi baru", sesudah.some(x => rata(x.teks) === "Diskusi" && Math.abs(x.origin[1] - kal.origin[1] - 40) < 0.5));
ok("kata tetangga tidak ikut terhapus", /3\.1/.test(asal) && /&/.test(asal) && !/Diskusi/.test(asal), JSON.stringify(asal));
