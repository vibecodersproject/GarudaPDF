// Uji regresi untuk bug temuan audit back end (27 Okt 2026). Jalankan: node uji/uji-audit.mjs
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK  " : "GAGAL ") + nama, info); if (!kondisi) process.exitCode = 1; };
const teks = (id, i) => P.teks({ id, page: i }).teks;
const contoh = readFileSync(join(here, "contoh.pdf"));

// 1. dokumen bersandi: susun ulang tidak boleh mengosongkan halaman
{
  const d = mupdf.Document.openDocument(contoh, "application/pdf").asPDF();
  const buf = d.saveToBuffer("encrypt=aes-256,user-password=rahasia,owner-password=pemilik");
  const r = P.buka({ bytes: buf.asUint8Array().slice().buffer });
  ok("pdf bersandi minta sandi", r.butuhSandi === true);
  const s = P.sandi({ id: r.id, password: "rahasia" });
  ok("sandi diterima", s.ok);
  P.halamanSusun({ id: r.id, order: [1, 0, 2, 3, 4] });
  ok("susun ulang pdf bersandi: teks tetap utuh", teks(r.id, 0).includes("Lampiran Tabel") && teks(r.id, 1).includes("Nota Dinas"));
  P.halamanSisip({ id: r.id, at: 0, sumber: { id: r.id }, srcIndices: [4] });
  ok("sisip dari diri sendiri pdf bersandi", teks(r.id, 0).includes("Penutup"));
}

// 2. Resources diwarisi dari /Pages tidak boleh hilang setelah stempel
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  const pdf = (await import("../src/main/engine-ops.mjs")).docs.get(r.id).pdf;
  const halObj = pdf.findPage(0);
  const res = halObj.get("Resources");
  const pages = halObj.get("Parent");
  pages.put("Resources", res); halObj.delete("Resources"); // pindahkan Resources ke /Pages (pewarisan)
  const sebelum = teks(r.id, 0);
  P.stempel({ id: r.id, perHalaman: [{ page: 0, items: [{ teks: "STEMPEL", size: 20, x: 100, y: 100, align: "kiri", color: [1, 0, 0] }] }] });
  const sesudah = teks(r.id, 0);
  ok("resources warisan: teks lama masih terbaca setelah stempel", sesudah.includes("Nota Dinas Contoh") && sesudah.includes("STEMPEL"), `${sebelum.length} -> ${sesudah.length} karakter`);
  const { blocks } = P.teksBlok({ id: r.id, page: 0 });
  ok("resources warisan: font lama masih dikenali", blocks.some(b => b.lines.some(l => l.teks.includes("Nota Dinas") && /Helvetica/.test(l.font.nama))));
}

// 3. susun dengan indeks tak valid tidak merusak dokumen
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  let galat = "";
  try { P.halamanSusun({ id: r.id, order: [0, 1, 99] }); } catch (e) { galat = e.message; }
  ok("susun indeks 99 ditolak", /tidak valid/.test(galat));
  ok("dokumen tetap 5 halaman", P.info({ id: r.id }).pages.length === 5);
  galat = ""; try { P.halamanHapus({ id: r.id, indices: [99] }); } catch (e) { galat = e.message; }
  ok("hapus indeks 99 ditolak", galat.length > 0 && P.info({ id: r.id }).pages.length === 5);
}

// 5+6. duplikat halaman tidak berbagi anotasi; anotasi langsung punya ref unik
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  P.anotasiBuat({ id: r.id, page: 0, jenis: "Square", rect: [50, 50, 150, 150], color: [1, 0, 0] });
  P.halamanSusun({ id: r.id, order: [0, 0, 1, 2, 3, 4] });
  const a0 = P.anotasiBaca({ id: r.id, page: 0 }).daftar, a1 = P.anotasiBaca({ id: r.id, page: 1 }).daftar;
  ok("duplikat: ref anotasi berbeda", a0.length === 1 && a1.length === 1 && a0[0].ref !== a1[0].ref, `${a0[0] && a0[0].ref} vs ${a1[0] && a1[0].ref}`);
  P.anotasiUbah({ id: r.id, page: 0, ref: a0[0].ref, ubah: { teks: "hanya di hal 1" } });
  ok("duplikat: ubah satu tidak mengubah yang lain", P.anotasiBaca({ id: r.id, page: 1 }).daftar[0].teks !== "hanya di hal 1");

  // anotasi langsung (dict di dalam /Annots, bukan objek tak langsung)
  const pdf = (await import("../src/main/engine-ops.mjs")).docs.get(r.id).pdf;
  const hal = pdf.findPage(2);
  const arr = pdf.newArray();
  for (const [x, nama] of [[60, "A"], [200, "B"]]) {
    const d = pdf.newDictionary();
    d.put("Type", pdf.newName("Annot")); d.put("Subtype", pdf.newName("Square"));
    const rect = pdf.newArray(); [x, 60, x + 80, 140].forEach(v => rect.push(v)); d.put("Rect", rect);
    d.put("Contents", pdf.newString(nama));
    arr.push(d);
  }
  hal.put("Annots", arr);
  const daftar = P.anotasiBaca({ id: r.id, page: 2 }).daftar;
  ok("anotasi langsung: ref unik & bukan 0", daftar.length === 2 && daftar[0].ref !== daftar[1].ref && daftar.every(a => a.ref > 0), daftar.map(a => a.ref).join(","));
  P.anotasiHapus({ id: r.id, page: 2, ref: daftar.find(a => a.teks === "B").ref });
  const sisa = P.anotasiBaca({ id: r.id, page: 2 }).daftar;
  ok("anotasi langsung: hapus tepat sasaran", sisa.length === 1 && sisa[0].teks === "A");
}

// 4. graft anotasi + Popup ber-/P tidak menyeret seluruh dokumen
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  const pdf = (await import("../src/main/engine-ops.mjs")).docs.get(r.id).pdf;
  P.anotasiBuat({ id: r.id, page: 0, jenis: "Text", rect: [10, 10, 30, 30], teks: "catatan" });
  const hal = pdf.findPage(0);
  const note = hal.get("Annots").get(0);
  const pop = pdf.newDictionary(); pop.put("Type", pdf.newName("Annot")); pop.put("Subtype", pdf.newName("Popup")); pop.put("P", hal);
  const rect = pdf.newArray(); [40, 40, 200, 120].forEach(v => rect.push(v)); pop.put("Rect", rect); pop.put("Parent", note);
  const popInd = pdf.addObject(pop); note.put("Popup", popInd); hal.get("Annots").push(popInd);
  const tanpa = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  const ukTanpa = P.halamanEkstrak({ id: tanpa.id, indices: [0] }).bytes.length;
  const ukDengan = P.halamanEkstrak({ id: r.id, indices: [0] }).bytes.length;
  const ek = mupdf.Document.openDocument(P.halamanEkstrak({ id: r.id, indices: [0] }).bytes, "application/pdf");
  ok("ekstrak 1 halaman + popup: tidak ikut menyalin halaman lain", ek.countPages() === 1 && ukDengan < ukTanpa + 1500, `${ukTanpa} -> ${ukDengan} byte`);
}

// 7. kolom read-only tidak bisa diisi
{
  const r = P.buka({ path: join(here, "formulir.pdf") });
  const pdf = (await import("../src/main/engine-ops.mjs")).docs.get(r.id).pdf;
  const w = P.formulirBaca({ id: r.id, page: 0 }).daftar.find(x => x.nama === "nama");
  // tandai field "nama" hanya-baca (Ff bit 1); pdf-lib menaruh /T & /Ff di objek induk widget
  const obj = pdf.findPage(0).get("Annots");
  for (let k = 0; k < obj.length; k++) {
    const a = obj.get(k); const par = a.get("Parent");
    const field = par && !par.isNull() ? par : a;
    const t = field.get("T");
    if (t && !t.isNull() && t.asString() === "nama") field.put("Ff", 1);
  }
  let galat = ""; try { P.formulirIsi({ id: r.id, page: 0, ref: w.ref, nilai: "x" }); } catch (e) { galat = e.message; }
  ok("kolom hanya-baca ditolak", /hanya-baca/.test(galat), galat);
}

// 10. cari pada halaman diputar: kotak hasil tidak terbalik
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  const h = P.cari({ id: r.id, needle: "kereta" }).hasil[0].kotak[0];
  ok("kotak cari valid (x0<x1, y0<y1)", h[0] < h[2] && h[1] < h[3], JSON.stringify(h.map(Math.round)));
}

// 12. tintaTulis dengan data rusak tidak menghapus tinta lama
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  P.tintaTulis({ id: r.id, page: 0, strokes: [{ points: [[10, 10], [50, 50]], color: [1, 0, 0], width: 2, opacity: 1 }] });
  P.tintaTulis({ id: r.id, page: 0, strokes: [{ points: [[10, 10], [60, 60]] }, null, { points: "rusak" }] });
  const s = P.tintaBaca({ id: r.id, page: 0 }).strokes;
  ok("tinta: data tanpa warna tetap tersimpan dengan bawaan", s.length === 1 && s[0].color.join() === "0,0,0", JSON.stringify(s[0] && s[0].color));
}

// 14. stempel di banyak halaman memakai satu objek font
{
  const r = P.buka({ bytes: contoh.buffer.slice(contoh.byteOffset, contoh.byteOffset + contoh.byteLength) });
  const pdf = (await import("../src/main/engine-ops.mjs")).docs.get(r.id).pdf;
  P.stempel({ id: r.id, perHalaman: [0, 1, 2, 3, 4].map(i => ({ page: i, items: [{ teks: "Hal " + (i + 1), size: 10, x: 50, y: 50, align: "kiri" }] })) });
  const refs = new Set([0, 1, 2, 3, 4].map(i => pdf.findPage(i).get("Resources").get("Font").get("PKFHelvetica").asIndirect()));
  ok("font stempel dipakai bersama", refs.size === 1, [...refs].join(","));
}
// --- audit 28 Okt 2026 ---
// formulir diisi → diratakan → dikompres: isian tetap ada
{
  const r = P.buka({ path: join(here, "formulir.pdf") });
  const w = P.formulirBaca({ id: r.id, page: 0 }).daftar.find(x => x.nama === "nama");
  P.formulirIsi({ id: r.id, page: 0, ref: w.ref, nilai: "Budi Santoso" });
  P.ratakan({ id: r.id, anotasi: true, formulir: true });
  const sebelum = teks(r.id, 0);
  P.kompres({ id: r.id, maksPx: 1100, jpeg: 55 });
  const sesudah = teks(r.id, 0);
  ok("kompres setelah ratakan: isian tetap", sesudah.includes("Budi Santoso") && sesudah.length === sebelum.length, `${sebelum.length} -> ${sesudah.length}`);
  const simpanan = mupdf.Document.openDocument(P.simpan({ id: r.id }).bytes, "application/pdf");
  const st = simpanan.loadPage(0).toStructuredText("").asText();
  ok("kompres setelah ratakan: berkas tersimpan utuh", st.includes("Budi Santoso"));
}
// sandi berkoma ditolak; tanpa sandi pembatas + izin dibatasi → sandi buka tidak memberi hak penuh
{
  const r = P.buka({ path: join(here, "contoh.pdf") });
  let galat = ""; try { P.proteksiAtur({ id: r.id, userPassword: "a,b", izin: {} }); } catch (e) { galat = e.message; }
  ok("sandi berkoma ditolak", /koma/.test(galat));
  P.proteksiAtur({ id: r.id, userPassword: "buka1", izin: { cetak: true, salin: false } });
  const d = mupdf.Document.openDocument(P.simpan({ id: r.id }).bytes, "application/pdf");
  ok("sandi buka saja: izin salin tetap dibatasi", d.authenticatePassword("buka1") > 0 && !d.hasPermission("copy"));
}
// angka Excel format Indonesia
{
  const require2 = (await import("node:module")).createRequire(import.meta.url);
  const { keAngka } = require2("../src/main/convert.js");
  ok("Excel: 1.500 = 1500, 2,5 = 2.5, 0812… teks, 007 teks", keAngka("1.500") === 1500 && keAngka("2,5") === 2.5 && keAngka("0812345678") === null && keAngka("007") === null && keAngka("12") === 12 && keAngka("1.234.567,89") === 1234567.89);
}
console.log("selesai");
