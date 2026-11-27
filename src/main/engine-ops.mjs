// Mesin PDF PDFku (MuPDF.js): semua operasi dokumen. Dipakai oleh engine-worker.mjs dan uji/uji-ops.mjs.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import * as mupdf from "mupdf";
import { cariFont } from "./font-sistem.mjs";
import { bacaHalaman, pilihUnit, pilihBlokAkhir, kotakPilihan, ubahPilihan, ubahBlokAkhir, matriksKotak } from "./isi-halaman.mjs";

export const docs = new Map(); // id -> { doc, pdf, path, pages: [{w,h}] }
let seq = 1;
const IS_HIDDEN = mupdf.PDFAnnotation.IS_HIDDEN;

function ambil(id) {
  const d = docs.get(id);
  if (!d) throw new Error("Dokumen tidak ditemukan: " + id);
  return d;
}
function pdfDari(d) { if (!d.pdf) throw new Error("Dokumen bukan PDF yang bisa diedit"); return d.pdf; }

function infoHalaman(d) {
  const n = d.doc.countPages();
  const pages = [];
  for (let i = 0; i < n; i++) {
    const p = d.doc.loadPage(i);
    const b = p.getBounds();
    pages.push({ w: b[2] - b[0], h: b[3] - b[1] });
    p.destroy();
  }
  d.pages = pages;
  return pages;
}

function outline(d) {
  const rapikan = (items) => (items || []).map(it => ({
    title: it.title || "(tanpa judul)",
    page: typeof it.page === "number" ? it.page : (it.uri ? aman(() => d.doc.resolveLink(it.uri), -1) : -1),
    down: it.down ? rapikan(it.down) : [],
  }));
  try { return rapikan(d.doc.loadOutline()); } catch { return []; }
}
function aman(fn, bawaan) { try { return fn(); } catch { return bawaan; } }

function ringkas(d, id) {
  return { id, pages: infoHalaman(d), judul: d.doc.getMetaData("info:Title") || "", outline: outline(d), bisaEdit: !!d.pdf, terenkripsi: !!d.terenkripsi, proteksi: d.proteksi ? (d.proteksi.hapus ? "hapus" : "pasang") : "" };
}

function daftarkan(doc, path) {
  const id = seq++;
  docs.set(id, { doc, pdf: doc.asPDF(), path: path || "", pages: [], proteksi: null, terenkripsi: false, undo: [], redo: [] });
  return id;
}

// ---------- riwayat Urungkan/Ulangi: potret utuh dokumen (bytes) sebelum tiap perubahan ----------
const RIWAYAT_MAKS = 40, RIWAYAT_BYTE_MAKS = 400 * 1024 * 1024;
let tokenSeq = 1;
function ambilPotret(d) {
  const buf = pdfDari(d).saveToBuffer(""); // apa adanya (enkripsi asli tetap), tanpa garbage agar cepat
  const bytes = buf.asUint8Array().slice(); buf.destroy();
  return bytes;
}
function catatPotret(d) {
  const token = tokenSeq++;
  d.undo.push({ token, bytes: ambilPotret(d) });
  d.redo = [];
  // batasi jumlah & ukuran: langkah tertua dibuang
  let total = d.undo.reduce((s, u) => s + u.bytes.length, 0);
  while (d.undo.length > RIWAYAT_MAKS || (total > RIWAYAT_BYTE_MAKS && d.undo.length > 1)) total -= d.undo.shift().bytes.length;
  return token;
}
function pulihkan(d, bytes) {
  const doc = mupdf.Document.openDocument(bytes.slice(), "application/pdf");
  if (doc.needsPassword() && !(d.sandi && doc.authenticatePassword(d.sandi))) { doc.destroy(); throw new Error("Dokumen bersandi tidak bisa dibuka ulang"); }
  try { d.doc.destroy(); } catch {}
  d.doc = doc; d.pdf = doc.asPDF();
}
// operasi yang mengubah isi dokumen: dipotret dulu bila diminta antarmuka (args._catat)
const OP_UBAH = ["halamanHapus", "halamanPutar", "halamanSisip", "halamanKosong", "halamanSusun", "halamanGanti", "stempel", "anotasiBuat", "anotasiUbah", "anotasiHapus", "teksGanti", "gambarUbah", "gambarLapis", "gambarPotong", "gambarNada", "gambarTambah", "areaUbah", "formulirIsi", "ratakan", "kompres", "tintaHapusSemua"];

// ---------- proteksi ----------
// bit izin PDF (ISO 32000 tabel 22): 3 cetak, 4 ubah, 5 salin, 6 komentar, 9 isi formulir, 10 aksesibilitas, 11 rakit halaman, 12 cetak kualitas tinggi
const IZIN_BIT = { cetak: 1 << 2, ubah: 1 << 3, salin: 1 << 4, komentar: 1 << 5, formulir: 1 << 8, aksesibilitas: 1 << 9, rakit: 1 << 10, cetakHq: 1 << 11 };
function nilaiIzin(izin) {
  let p = ~0xF3F; // semua bit cadangan = 1, bit izin = 0
  for (const [k, bit] of Object.entries(IZIN_BIT)) if (izin[k]) p |= bit;
  return p | 0;
}
function opsiSimpan(d) {
  const dasar = "garbage,compress";
  const pr = d.proteksi;
  if (!pr) return dasar;                     // tanpa perubahan: enkripsi lama (jika ada) dipertahankan
  if (pr.hapus) return dasar + ",decrypt";
  const esc = s => String(s).replace(/,/g, "");
  return `${dasar},encrypt=aes-256,user-password=${esc(pr.userPassword || "")},owner-password=${esc(pr.ownerPassword || pr.userPassword || "")},permissions=${nilaiIzin(pr.izin || {})}`;
}

function bukaSumber(sumber) {
  // sumber: { id } dokumen terbuka, { path, password } berkas, atau { bytes }
  if (sumber.id != null) return { pdf: pdfDari(ambil(sumber.id)), sementara: false };
  const data = sumber.bytes ? new Uint8Array(sumber.bytes) : readFileSync(sumber.path);
  const doc = mupdf.Document.openDocument(data, "application/pdf");
  if (doc.needsPassword() && !(sumber.password && doc.authenticatePassword(sumber.password))) { doc.destroy(); throw new Error("Berkas sumber terkunci kata sandi"); }
  const pdf = doc.asPDF();
  if (!pdf) { doc.destroy(); throw new Error("Berkas sumber bukan PDF"); }
  return { pdf, sementara: true, doc };
}

// Salinan beku dokumen (untuk duplikat/susun ulang dari diri sendiri)
function salinan(pdf) {
  const buf = pdf.saveToBuffer("encrypt=none"); // salinan tanpa enkripsi agar bisa dibaca tanpa sandi
  const doc = mupdf.Document.openDocument(buf.asUint8Array().slice(), "application/pdf");
  buf.destroy();
  return doc.asPDF();
}

function infoAnot(a, page) {
  const t = a.getType();
  const g = (fn, bawaan) => { try { const v = fn(); return v == null ? bawaan : v; } catch { return bawaan; } };
  const tgl = g(() => a.getModificationDate(), null) || g(() => a.getCreationDate(), null);
  const o = {
    ref: a.getObject().asIndirect(), page, type: t,
    rect: g(() => a.getRect(), [0, 0, 0, 0]),
    teks: g(() => a.getContents(), ""),
    penulis: g(() => a.getAuthor(), ""),
    tanggal: tgl && !isNaN(tgl.getTime()) ? tgl.toISOString() : "",
    color: g(() => { const c = a.getColor(); return c && c.length === 3 ? c : c && c.length === 1 ? [c[0], c[0], c[0]] : null; }, null),
    opacity: g(() => a.getOpacity(), 1),
    borderWidth: g(() => a.getBorderWidth(), 0),
  };
  if (t === "FreeText") { // warna tulisan Typewriter ada di default appearance, bukan di warna anotasi
    const da = g(() => a.getDefaultAppearance(), null), c = da && da.color;
    o.size = da && da.size || 12;
    o.color = c && c.length === 3 ? [...c] : c && c.length === 1 ? [c[0], c[0], c[0]] : [0, 0, 0];
  }
  if (t === "Line") o.line = g(() => a.getLine(), null);
  if (t === "Text") { o.icon = g(() => a.getIcon(), "Comment"); o.isOpen = g(() => a.getIsOpen(), false); }
  if (t === "Square" || t === "Circle") o.interior = g(() => { const c = a.getInteriorColor(); return c && c.length === 3 ? c : null; }, null);
  return o;
}

// Resources halaman: bila diwarisi dari /Pages, salin ke halaman agar tidak menimpa/mengubah dict bersama
function resourcesHalaman(pdf, obj) {
  let res = obj.get("Resources");
  if (res && !res.isNull()) return res;
  res = pdf.newDictionary();
  const warisan = obj.getInheritable("Resources");
  if (warisan && !warisan.isNull() && warisan.isDictionary()) warisan.forEach((v, k) => res.put(k, v));
  obj.put("Resources", res);
  return res;
}
// pastikan setiap anotasi di /Annots berupa objek tak langsung agar punya nomor referensi unik
function pastikanAnotIndirect(pdf, pageObj) {
  const annots = pageObj.get("Annots");
  if (!annots || annots.isNull() || !annots.isArray()) return;
  for (let k = 0; k < annots.length; k++) {
    const a = annots.get(k);
    if (a && !a.isNull() && a.isDictionary() && !a.isIndirect()) annots.put(k, pdf.addObject(a));
  }
}

// graftPage MuPDF membuang anotasi; salin /Annots secara manual lewat peta graft yang sama.
// /P (halaman induk) dilepas dari semua anotasi & popup-nya dulu agar pohon halaman sumber tidak ikut tersalin.
function graftHalaman(map, dstPdf, to, srcPdf, srcIndex) {
  map.graftPage(to, srcPdf, srcIndex);
  const srcPage = srcPdf.findPage(srcIndex);
  const annots = srcPage.get("Annots");
  if (!annots || annots.isNull() || !annots.isArray() || annots.length === 0) return;
  const dstPage = dstPdf.findPage(to);
  const baru = dstPdf.newArray();
  const dilepas = [];
  const lepasP = (dict) => { if (!dict || dict.isNull() || !dict.isDictionary()) return; const p = dict.get("P"); if (p && !p.isNull()) { dilepas.push([dict, p]); dict.delete("P"); } };
  try {
    for (let k = 0; k < annots.length; k++) { const a = annots.get(k); if (a && !a.isNull() && a.isDictionary()) { lepasP(a); lepasP(a.get("Popup")); } }
    for (let k = 0; k < annots.length; k++) {
      const a = annots.get(k);
      if (!a || a.isNull() || !a.isDictionary()) continue;
      const g = map.graftObject(a);
      g.put("P", dstPage);
      const pop = g.get("Popup"); if (pop && !pop.isNull() && pop.isDictionary()) pop.put("P", dstPage);
      baru.push(g);
    }
  } finally { for (const [dict, p] of dilepas) dict.put("P", p); }
  dstPage.put("Annots", baru);
}

function matriksRender(scale, rotate) {
  return mupdf.Matrix.concat(mupdf.Matrix.scale(scale, scale), mupdf.Matrix.rotate(rotate || 0));
}

// sembunyikan anotasi yang lolos `pilih(jenis)` selama fn() berjalan (tinta digambar antarmuka sendiri; cetak tanpa komentar/coretan)
function denganAnotTersembunyi(page, pilih, fn) {
  const disembunyikan = [];
  for (const a of page.getAnnotations()) {
    if (pilih(a.getType())) {
      const f = a.getFlags();
      if (!(f & IS_HIDDEN)) { a.setFlags(f | IS_HIDDEN); disembunyikan.push([a, f]); }
    }
  }
  try { return fn(); }
  finally { for (const [a, f] of disembunyikan) a.setFlags(f); }
}
function denganTintaTersembunyi(page, fn) { return denganAnotTersembunyi(page, t => t === "Ink", fn); }
// pilih anotasi yang disembunyikan dari opsi { tanpaTinta, tanpaKomentar } (komentar = semua anotasi selain tinta/widget/link)
function penyaring(opsi) {
  const { tanpaTinta, tanpaKomentar } = opsi || {};
  if (!tanpaTinta && !tanpaKomentar) return null;
  return t => (tanpaTinta && t === "Ink") || (tanpaKomentar && t !== "Ink" && t !== "Widget" && t !== "Link");
}

// ---------- stempel teks (nomor halaman, header/footer, watermark) ----------
function kotakHalaman(pageObj) {
  let box = pageObj.getInheritable("CropBox");
  if (!box || box.isNull() || box.length !== 4) box = pageObj.getInheritable("MediaBox");
  const v = [0, 1, 2, 3].map(i => box.get(i).asNumber());
  return { x0: Math.min(v[0], v[2]), y0: Math.min(v[1], v[3]), x1: Math.max(v[0], v[2]), y1: Math.max(v[1], v[3]) };
}
function rotasiHalaman(pageObj) {
  const r = pageObj.getInheritable("Rotate");
  const n = (r && !r.isNull()) ? r.asNumber() : 0;
  return ((Math.round(n / 90) * 90) % 360 + 360) % 360;
}
function keWinAnsi(s) {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c === 0x28 || c === 0x29 || c === 0x5c) out += "\\" + ch;
    else if (c >= 32 && c < 127) out += ch;
    else if (c >= 160 && c <= 255) out += "\\" + c.toString(8).padStart(3, "0");
    else if (c === 0x2013) out += "\\226"; else if (c === 0x2014) out += "\\227";
    else if (c === 0x2018) out += "\\221"; else if (c === 0x2019) out += "\\222";
    else if (c === 0x201c) out += "\\223"; else if (c === 0x201d) out += "\\224";
    else if (c === 0x2022) out += "\\225";
    else out += "?";
  }
  return out;
}
const fontCache = new Map();
const fontObjCache = new WeakMap(); // pdf -> Map(kunciFont -> PDFObject font), satu objek font per dokumen
function fontUntuk(nama) {
  if (!fontCache.has(nama)) fontCache.set(nama, new mupdf.Font(nama));
  return fontCache.get(nama);
}
// teks -> deret glyph id 2-byte heksadesimal untuk font Identity-H (CID = GID); peta gid->huruf dicatat untuk ToUnicode
function keGlyphHex(font, teks, peta) {
  let out = "";
  for (const ch of teks) {
    const cp = ch.codePointAt(0), gid = font.encodeCharacter(cp);
    if (peta && gid && (!peta.has(gid) || cp === 0x20)) peta.set(gid, cp); // spasi biasa menang atas U+00A0 yang berbagi glyph
    out += gid.toString(16).padStart(4, "0");
  }
  return out;
}
// ToUnicode buatan sendiri: ToUnicode dari addFont memetakan glyph spasi ke U+00A0, sehingga teks hasil edit sulit dicari/disalin
const petaUnicode = new WeakMap(); // pdf -> Map(kunciFont -> Map(gid -> codepoint))
function tulisToUnicode(pdf, fontObj, peta) {
  const hex4 = n => n.toString(16).toUpperCase().padStart(4, "0");
  const keUtf16 = cp => cp > 0xffff ? hex4(0xd800 + ((cp - 0x10000) >> 10)) + hex4(0xdc00 + ((cp - 0x10000) & 0x3ff)) : hex4(cp);
  const isi = [...peta].sort((a, b) => a[0] - b[0]);
  let bf = "";
  for (let k = 0; k < isi.length; k += 100) {
    const bagian = isi.slice(k, k + 100);
    bf += `${bagian.length} beginbfchar\n` + bagian.map(([g, cp]) => `<${hex4(g)}> <${keUtf16(cp)}>`).join("\n") + "\nendbfchar\n";
  }
  const cmap = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n" +
    "/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n" + bf +
    "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n";
  fontObj.put("ToUnicode", pdf.addStream(cmap, null));
}
// apakah font punya glyph untuk semua huruf teks (spasi & tab boleh kosong)
function fontMencakup(font, teks) {
  for (const ch of teks) { if (/\s/.test(ch)) continue; if (!font.encodeCharacter(ch.codePointAt(0))) return false; }
  return true;
}
// pecah teks menjadi potongan [teks, fontPilihan|null] berurutan: tiap huruf memakai pilihan pertama yang memuatnya;
// spasi ikut font potongan sebelumnya agar potongan tidak terpecah-pecah
function potongPilihan(pilihan, teks) {
  const hasil = [];
  for (const ch of teks) {
    const akhir = hasil[hasil.length - 1];
    let fa;
    if (/\s/.test(ch) && akhir && (!akhir[1] || akhir[1].font.encodeCharacter(ch.codePointAt(0)))) fa = akhir[1];
    else fa = pilihan.find(p => p.font.encodeCharacter(ch.codePointAt(0))) || null;
    if (akhir && akhir[1] === fa) akhir[0] += ch; else hasil.push([ch, fa]);
  }
  return hasil;
}
let fontSimbol;
function fontCadanganSimbol(teks) {
  if (fontSimbol === undefined) {
    const f = aman(() => cariFont("SegoeUISymbol"), null);
    fontSimbol = f ? fontSistem(f) : null;
  }
  return fontSimbol && fontMencakup(fontSimbol, teks) ? fontSimbol : null;
}
function lebarTeks(font, teks, size) {
  let w = 0;
  for (const ch of teks) { const g = font.encodeCharacter(ch); w += font.advanceGlyph(g, 0); }
  return w * size;
}
const FONT_NAMA = {
  helvetica: "Helvetica", "helvetica-bold": "Helvetica-Bold", "helvetica-italic": "Helvetica-Oblique", "helvetica-bold-italic": "Helvetica-BoldOblique",
  times: "Times-Roman", "times-bold": "Times-Bold", "times-italic": "Times-Italic", "times-bold-italic": "Times-BoldItalic",
  courier: "Courier", "courier-bold": "Courier-Bold", "courier-italic": "Courier-Oblique", "courier-bold-italic": "Courier-BoldOblique",
};
// font Windows (hasil cariFont) dimuat sekali per proses
const fontSistemCache = new Map();
function fontSistem(info) {
  const k = info.file + "#" + info.sub;
  if (!fontSistemCache.has(k)) fontSistemCache.set(k, aman(() => new mupdf.Font(info.ps || info.keluarga, readFileSync(info.file), info.sub), null));
  return fontSistemCache.get(k);
}
// ToUnicode CMap -> Map(codepoint -> kode karakter); hanya pemetaan satu huruf
export function bacaToUnicode(teks) {
  const peta = new Map();
  const dariHex = h => { const b = Buffer.from(h.length % 4 ? h.padStart(Math.ceil(h.length / 4) * 4, "0") : h, "hex"); b.swap16(); return b.toString("utf16le"); };
  // beberapa glyph bisa bermakna huruf sama (mis. spasi): pilih kode terkecil = glyph dasar
  const catat = (kode, s) => { const cps = [...s]; if (cps.length !== 1) return; const cp = cps[0].codePointAt(0); if (!peta.has(cp) || kode < peta.get(cp)) peta.set(cp, kode); };
  for (const blok of teks.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const m of blok[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) catat(parseInt(m[1], 16), dariHex(m[2]));
  for (const blok of teks.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blok[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]+>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
      if (hi - lo > 0xffff) continue;
      if (m[3].startsWith("[")) { [...m[3].matchAll(/<([0-9a-fA-F]+)>/g)].forEach((d, k) => catat(lo + k, dariHex(d[1]))); }
      else {
        const awal = [...dariHex(m[3].slice(1, -1))];
        if (awal.length !== 1) continue; // tujuan rentang harus tepat satu huruf (ada CMap berisi tujuan ganjil seperti <10787>)
        const cp0 = awal[0].codePointAt(0);
        for (let k = 0; k <= hi - lo && cp0 + k <= 0x10ffff; k++) catat(lo + k, String.fromCodePoint(cp0 + k));
      }
    }
  }
  return peta;
}
// pemuat font yang tertanam di Resources halaman: nama BaseFont -> { font, ref } atau null.
// Font Type0 Identity-H (umum di PDF dari Office) dipakai ulang apa adanya: huruf dipetakan lewat ToUnicode-nya,
// karena subset font itu biasanya tak punya tabel cmap sendiri. Tidak ada font baru yang ditanam -> berkas tidak membesar.
function fontTertanamHalaman(pageObj) {
  const hasil = new Map();
  let fonts = null;
  try { const res = pageObj.getInheritable("Resources"); fonts = res && !res.isNull() ? res.get("Font") : null; } catch { fonts = null; }
  const daftar = [];
  if (fonts && !fonts.isNull()) fonts.forEach(v => daftar.push(v));
  return nama => {
    if (hasil.has(nama)) return hasil.get(nama);
    let isi = null;
    for (const v of daftar) {
      try {
        const fd = v.resolve();
        if (fd.get("BaseFont").isNull() || fd.get("BaseFont").asName() !== nama) continue;
        if (fd.get("Subtype").asName() !== "Type0" || fd.get("Encoding").isNull() || fd.get("Encoding").asName() !== "Identity-H") continue;
        const cidFont = fd.get("DescendantFonts").get(0).resolve();
        const c2g = cidFont.get("CIDToGIDMap");
        if (c2g && !c2g.isNull() && !(c2g.isName() && c2g.asName() === "Identity")) continue; // hanya CID = GID
        const desc = cidFont.get("FontDescriptor");
        const ff = ["FontFile2", "FontFile3"].map(n => desc.get(n)).find(o => o && !o.isNull());
        const tu = fd.get("ToUnicode");
        if (!ff || !tu || tu.isNull()) continue;
        const peta = bacaToUnicode(tu.readStream().asString());
        // spasi biasa memakai glyph yang sama dengan U+00A0 bila ToUnicode hanya mencatat salah satunya
        if (!peta.has(0x20) && peta.has(0xa0)) peta.set(0x20, peta.get(0xa0));
        const asli = new mupdf.Font(nama, ff.readStream());
        // adaptor berantarmuka seperti mupdf.Font (encodeCharacter menerima huruf atau kode, advanceGlyph) untuk lebarTeks & keGlyphHex
        const font = { encodeCharacter: u => peta.get(typeof u === "string" ? u.codePointAt(0) : u) || 0, advanceGlyph: (g, w) => asli.advanceGlyph(g, w || 0) };
        isi = { font, ref: v };
        break;
      } catch { isi = null; }
    }
    hasil.set(nama, isi);
    return isi;
  };
}
// keluarga pengganti base-14 dari nama font; nama dipercaya lebih dulu daripada tanda serif di PDF
// (banyak PDF dari Office menandai Arial sebagai serif, sehingga dulu Arial berubah jadi Times)
const SANS = /arial|helvetica|calibri|segoe|verdana|tahoma|trebuchet|roboto|open ?sans|lato|montserrat|poppins|inter|noto ?sans|source ?sans|gill|futura|franklin|century ?gothic|candara|corbel|aptos|sans/;
const SERIF = /times|georgia|garamond|cambria|bookman|book ?antiqua|serif|roman|minion|palatino|baskerville|caslon|constantia/;
function keluargaBase14(info) {
  const nama = (info && info.nama || "").toLowerCase().replace(/^[a-z]{6}\+/, "");
  if ((info && info.mono) || /courier|mono|consol/.test(nama)) return "courier";
  if (SERIF.test(nama) && !/sans/.test(nama)) return "times";
  if (SANS.test(nama)) return "helvetica";
  return info && info.serif ? "times" : "helvetica";
}
// baris teks halaman + posisi tiap huruf: [{bbox, teks, origin, size, font, color, potongan, huruf:[{c, x, q:[x0,y0,x1,y1], g}]}]
// font = {nama, bold, italic, serif, mono, css (keluarga font Windows yang sama, untuk editor), ganti (base-14 serupa)};
// potongan = bagian baris bergaya sama (mis. kata tebal di tengah kalimat); font/size/color baris = potongan pertama
function bacaBaris(doc, page) {
  const p = doc.loadPage(page);
  try {
    const st = p.toStructuredText("preserve-whitespace");
    const lines = []; let baris = null;
    const infoFont = new Map();
    const keInfo = font => {
      const nama = font.getName();
      if (!infoFont.has(nama)) {
        const bold = font.isBold(), italic = font.isItalic();
        const sis = aman(() => cariFont(nama, { bold, italic }), null);
        infoFont.set(nama, { nama, bold: sis ? sis.bold : bold, italic: sis ? sis.italic : italic, serif: font.isSerif(), mono: font.isMono(), css: sis ? sis.keluarga : null, ganti: keluargaBase14({ nama, serif: font.isSerif(), mono: font.isMono() }) });
      }
      return infoFont.get(nama);
    };
    st.walk({
      beginLine(bbox) { baris = { bbox, teks: "", origin: null, size: 0, font: null, color: null, potongan: [], huruf: [] }; lines.push(baris); },
      onChar(c, origin, font, size, quad, color) {
        if (!baris) return;
        baris.teks += c;
        if (!baris.origin) baris.origin = [origin[0], origin[1]];
        if (size > baris.size) baris.size = size;
        const info = keInfo(font), warna = warnaDari(color);
        const akhir = baris.potongan[baris.potongan.length - 1];
        // spasi menempel ke potongan sebelumnya agar gaya tidak terpecah oleh spasi yang fontnya berbeda
        const sama = akhir && (/\s/.test(c) || (akhir.font.nama === info.nama && Math.abs(akhir.size - size) < 0.05 && akhir.color.every((v, k) => Math.abs(v - warna[k]) < 0.01)));
        if (sama) akhir.teks += c; else baris.potongan.push({ teks: c, font: info, size, color: warna });
        if (!baris.font) { baris.font = info; baris.color = warna; }
        const xs = [quad[0], quad[2], quad[4], quad[6]], ys = [quad[1], quad[3], quad[5], quad[7]];
        baris.huruf.push({ c, x: origin[0], q: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], g: { font: info, size, color: warna } });
      },
    });
    st.destroy();
    return lines.filter(l => l.teks.trim() && l.origin);
  } finally { p.destroy(); }
}
// baris -> paragraf per kolom: baris berikutnya masuk paragraf bila tepat di bawahnya (jarak garis dasar 0,4–1,6× ukuran,
// celah kecil) dan bertumpang tindih mendatar. Sel tabel bersebelahan jadi paragraf terpisah.
function susunParagraf(lines) {
  const urut = lines.slice().sort((a, b) => a.origin[1] - b.origin[1] || a.bbox[0] - b.bbox[0]);
  const grup = [];
  for (const l of urut) {
    let best = null, bestDy = Infinity;
    for (const g of grup) {
      const a = g.lines[g.lines.length - 1];
      const s = Math.max(a.size, l.size), dy = l.origin[1] - a.origin[1], celah = l.bbox[1] - a.bbox[3];
      if (dy < 0.4 * s || dy > 1.6 * s || celah > 0.5 * s || Math.min(a.size, l.size) / s < 0.6) continue;
      const tumpang = Math.min(a.bbox[2], l.bbox[2]) - Math.max(a.bbox[0], l.bbox[0]);
      if (tumpang < 0.3 * Math.min(a.bbox[2] - a.bbox[0], l.bbox[2] - l.bbox[0])) continue;
      if (dy < bestDy) { best = g; bestDy = dy; }
    }
    if (best) best.lines.push(l); else grup.push({ lines: [l] });
  }
  return grup.map(g => {
    const L = g.lines;
    const bbox = [Math.min(...L.map(l => l.bbox[0])), Math.min(...L.map(l => l.bbox[1])), Math.max(...L.map(l => l.bbox[2])), Math.max(...L.map(l => l.bbox[3]))];
    const dys = L.slice(1).map((l, n) => l.origin[1] - L[n].origin[1]).sort((a, b) => a - b);
    const leading = dys.length ? dys[Math.floor(dys.length / 2)] : null;
    let rata = null;
    if (L.length > 1) {
      const tol = Math.max(1, L[0].size * 0.15), tengah = (bbox[0] + bbox[2]) / 2;
      const kiri = L.every(l => Math.abs(l.bbox[0] - bbox[0]) < tol);
      const kanan = L.slice(0, -1).every(l => Math.abs(l.bbox[2] - bbox[2]) < tol);
      if (kiri && kanan && L.length > 2) rata = "penuh";
      else if (kiri) rata = "kiri";
      else if (L.every(l => Math.abs((l.bbox[0] + l.bbox[2]) / 2 - tengah) < tol)) rata = "tengah";
    }
    return { bbox, kolom: [bbox[0], bbox[2]], leading, rata, lines: L };
  });
}
// huruf satu baris -> kata (dipisah spasi), masing-masing dengan kotak, x garis dasar, dan potongan gaya
function kataDari(huruf) {
  const kata = []; let k = null;
  for (const h of huruf) {
    if (/\s/.test(h.c)) { k = null; continue; }
    if (!k) { k = { teks: "", bbox: h.q.slice(), x: h.x, potongan: [] }; kata.push(k); }
    k.teks += h.c;
    k.bbox = [Math.min(k.bbox[0], h.q[0]), Math.min(k.bbox[1], h.q[1]), Math.max(k.bbox[2], h.q[2]), Math.max(k.bbox[3], h.q[3])];
    const a = k.potongan[k.potongan.length - 1];
    if (a && a.font.nama === h.g.font.nama && Math.abs(a.size - h.g.size) < 0.05 && a.color.every((v, n) => Math.abs(v - h.g.color[n]) < 0.01)) a.teks += h.c;
    else k.potongan.push({ teks: h.c, ...h.g });
  }
  return kata;
}
// pilih font pengganti yang serupa dari font asli
function fontSerupa(info, paksa) {
  const nama = (info && info.nama || "").toLowerCase();
  const kel = paksa && paksa !== "otomatis" ? paksa : keluargaBase14(info);
  const bold = info && (info.bold || /bold|black|heavy|semibold|demi/.test(nama));
  const italic = info && (info.italic || /italic|oblique/.test(nama));
  return kel + (bold ? "-bold" : "") + (italic ? "-italic" : "");
}
// titik tampilan (kiri-atas, sudah berputar) -> ruang PDF
function keRuangPdf(box, rot, dx, dy) {
  switch (rot) {
    case 90: return [box.x0 + dy, box.y0 + dx];
    case 180: return [box.x1 - dx, box.y0 + dy];
    case 270: return [box.x1 - dy, box.y1 - dx];
    default: return [box.x0 + dx, box.y1 - dy];
  }
}
// tambahkan konten ke akhir halaman, terisolasi dari status grafis lama
function tambahKonten(pdf, obj, isi) {
  const lama = obj.get("Contents");
  const arr = pdf.newArray();
  arr.push(pdf.addStream("q\n", null));
  if (lama && !lama.isNull()) {
    if (lama.isArray()) { for (let i = 0; i < lama.length; i++) arr.push(lama.get(i)); }
    else arr.push(lama);
  }
  arr.push(pdf.addStream("\nQ\n" + isi, null));
  obj.put("Contents", arr);
}
function tambahKontenBelakang(pdf, obj, isi) {
  const lama = obj.get("Contents");
  const arr = pdf.newArray();
  arr.push(pdf.addStream(isi, null));
  if (lama && !lama.isNull()) {
    if (lama.isArray()) { for (let i = 0; i < lama.length; i++) arr.push(lama.get(i)); }
    else arr.push(lama);
  }
  obj.put("Contents", arr);
}
// urutan lukis halaman: untuk tiap gambar, apakah ada teks yang dilukis sesudahnya di atas gambar itu.
// Dipakai agar klik mengenai benda yang memang terlihat paling depan. kotakPenutup = bidang warna buram (untuk cek "ke belakang").
function bacaLukisan(p) {
  const gambar = [], bidang = [];
  const kali = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const catatGambar = ctm => {
    const u = [kali(ctm, 0, 0), kali(ctm, 1, 0), kali(ctm, 0, 1), kali(ctm, 1, 1)], xs = u.map(a => a[0]), ys = u.map(a => a[1]);
    gambar.push({ bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], teksDiDepan: false });
  };
  const dev = new mupdf.Device({
    fillImage(image, ctm) { catatGambar(ctm); },
    fillImageMask(image, ctm) { catatGambar(ctm); },
    fillText(text, ctm) {
      if (!gambar.length) return;
      text.walk({ showGlyph(font, trm) {
        const [x, y] = kali(ctm, trm[4], trm[5]);
        for (const g of gambar) if (!g.teksDiDepan && x >= g.bbox[0] && x <= g.bbox[2] && y >= g.bbox[1] && y <= g.bbox[3]) g.teksDiDepan = true;
      } });
    },
    fillPath(path, evenOdd, ctm, cs, color, alpha) {
      if (alpha < 0.99) return;
      // StrokeState wajib diberi isi lengkap: `new StrokeState()` melempar galat, dulu tertelan catch sehingga bidang selalu kosong
      try { bidang.push(path.getBounds(new mupdf.StrokeState({ lineCap: "Butt", lineJoin: "Miter", lineWidth: 0, miterLimit: 10 }), ctm)); } catch {}
    },
  });
  try { p.run(dev, mupdf.Matrix.identity); dev.close(); } finally { try { dev.destroy(); } catch {} }
  return { gambar, bidang };
}
// potongan piksel [l,t,r,b] (0..1) dari gambar, transparansi ikut. Data di luar potongan benar-benar hilang dari PDF.
function potongPiksel(pix, [l, t, r, b]) {
  const w = pix.getWidth(), h = pix.getHeight(), st = pix.getStride(), n = pix.getNumberOfComponents(); // n sudah termasuk alpha
  const x0 = Math.max(0, Math.round(l * w)), y0 = Math.max(0, Math.round(t * h));
  const x1 = Math.min(w, Math.max(x0 + 1, Math.round(r * w))), y1 = Math.min(h, Math.max(y0 + 1, Math.round(b * h)));
  const baru = new mupdf.Pixmap(pix.getColorSpace(), [0, 0, x1 - x0, y1 - y0], pix.getAlpha() > 0);
  const dari = pix.getPixels(), ke = baru.getPixels(), stBaru = baru.getStride(), lebar = (x1 - x0) * n;
  for (let y = y0; y < y1; y++) ke.set(dari.subarray(y * st + x0 * n, y * st + x0 * n + lebar), (y - y0) * stBaru);
  return baru;
}
function potongGambar(img, potong) {
  const pix = potongPiksel(img.toPixmap(), potong), m = img.getMask();
  return m ? new mupdf.Image(pix, new mupdf.Image(potongPiksel(m.toPixmap(), potong))) : new mupdf.Image(pix);
}
// terang & kontras. Rumus yang sama ada di PK.nadaLut (ui.js) untuk pratinjau.
function nadaLut({ terang = 0, kontras = 0, hitam = 0 }) {
  const lut = new Uint8Array(256), bp = hitam / 100 * 0.6, c = kontras >= 0 ? 1 + kontras / 50 : 1 + kontras / 100;
  for (let v = 0; v < 256; v++) {
    let x = v / 255;
    if (bp > 0) x = x <= bp ? 0 : (x - bp) / (1 - bp);
    x = (x - 0.5) * c + 0.5 + terang / 200;
    lut[v] = Math.round(Math.max(0, Math.min(1, x)) * 255);
  }
  return lut;
}
function nadaGambar(img, nada) {
  const asli = img.toPixmap(), cs = asli.getColorSpace(), abu = cs && cs.isGray();
  const sumber = abu || (cs && cs.isRGB()) ? asli : asli.convertToColorSpace(mupdf.ColorSpace.DeviceRGB, asli.getAlpha() > 0);
  const w = sumber.getWidth(), h = sumber.getHeight();
  // Salinan baru: pixmap sumber bisa dipakai bersama lewat cache MuPDF, mengubahnya langsung ikut mengubah gambar lain yang sama isinya.
  const pix = new mupdf.Pixmap(sumber.getColorSpace(), [0, 0, w, h], sumber.getAlpha() > 0);
  const lut = nadaLut(nada), s = sumber.getPixels(), d = pix.getPixels(), st0 = sumber.getStride(), st = pix.getStride(), n = pix.getNumberOfComponents(), warna = n - (pix.getAlpha() > 0 ? 1 : 0);
  for (let y = 0; y < h; y++) for (let x = 0, i0 = y * st0, i = y * st; x < w; x++, i0 += n, i += n) { for (let k = 0; k < warna; k++) d[i + k] = lut[s[i0 + k]]; for (let k = warna; k < n; k++) d[i + k] = s[i0 + k]; }
  const m = img.getMask();
  if (m) return new mupdf.Image(pix, new mupdf.Image(m.toPixmap()));
  // foto/scan besar disimpan JPEG berkualitas tinggi agar berkas tidak membengkak; gambar kecil dibiarkan tanpa susut
  if (w * h > 500000 && pix.getAlpha() === 0) return new mupdf.Image(pix.asJPEG(92));
  return new mupdf.Image(pix);
}
const jarakKotak = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]);
const bertumpuk = (a, b) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1]);
// gambar pada halaman menurut urutan structured text, plus tanda depan/belakang dari urutan lukis
function kotakDariMatriks(m) {
  const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]], ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
// geser kotak seperlunya agar minimal `sisa` pt masih di dalam halaman (gambar yang seluruhnya keluar halaman tak bisa diambil lagi)
function jagaDalamHalaman(r, b, sisa = 24) {
  const w = r[2] - r[0], h = r[3] - r[1];
  const x0 = Math.max(b[0] + sisa - w, Math.min(b[2] - sisa, r[0])), y0 = Math.max(b[1] + sisa - h, Math.min(b[3] - sisa, r[1]));
  return [x0, y0, x0 + w, y0 + h];
}
function daftarGambar(p, ambilPng) { // ambilPng: sertakan salinan gambar (g.img) untuk disisipkan lagi
  const st = p.toStructuredText("preserve-images"), daftar = [];
  st.walk({ onImageBlock(bboxTerpotong, transform, image) {
    // bbox teks terstruktur dipotong tepi halaman: gambar yang sebagian keluar halaman akan jadi gepeng bila dipasang lagi di kotak itu
    const bbox = kotakDariMatriks(transform);
    const g = { idx: daftar.length, bbox, w: image.getWidth(), h: image.getHeight(), tegak: Math.abs(transform[1]) < 1e-3 && Math.abs(transform[2]) < 1e-3 && transform[0] > 0 && transform[3] > 0, topeng: image.getImageMask() };
    if (ambilPng) { const m = image.getMask(); g.img = m ? new mupdf.Image(image.toPixmap(), new mupdf.Image(m.toPixmap())) : new mupdf.Image(image.toPixmap()); } // transparansi ikut (toPixmap saja membuat latar transparan jadi hitam)
    daftar.push(g);
  } });
  st.destroy();
  const { gambar } = bacaLukisan(p);
  for (const g of daftar) {
    let cocok = null; for (const l of gambar) if (!cocok || jarakKotak(l.bbox, g.bbox) < jarakKotak(cocok.bbox, g.bbox)) cocok = l;
    g.depan = !(cocok && cocok.teksDiDepan);
  }
  return daftar;
}
function warnaDari(c) {
  if (!c || !c.length) return [0, 0, 0];
  if (c.length === 3) return [c[0], c[1], c[2]];
  if (c.length === 1) return [c[0], c[0], c[0]];
  if (c.length === 4) return [(1 - c[0]) * (1 - c[3]), (1 - c[1]) * (1 - c[3]), (1 - c[2]) * (1 - c[3])];
  return [0, 0, 0];
}
const f3 = v => (+v).toFixed(3).replace(/\.?0+$/, "") || "0";

// item: { teks, size, x, y (koordinat tampilan, kiri-atas, pt), align: kiri|tengah|kanan, color:[r,g,b], opacity, angle (derajat, berlawanan jarum jam), font }
function stempelTeks(pdf, pageIndex, items) {
  const page = pdf.loadPage(pageIndex);
  try {
    const obj = page.getObject();
    const box = kotakHalaman(obj);
    const rot = rotasiHalaman(obj);
    const W = (rot % 180) ? box.y1 - box.y0 : box.x1 - box.x0;
    const H = (rot % 180) ? box.x1 - box.x0 : box.y1 - box.y0;

    const res = resourcesHalaman(pdf, obj);
    let fontDict = res.get("Font");
    if (!fontDict || fontDict.isNull()) { fontDict = pdf.newDictionary(); res.put("Font", fontDict); }
    let gsDict = res.get("ExtGState");
    if (!gsDict || gsDict.isNull()) { gsDict = pdf.newDictionary(); res.put("ExtGState", gsDict); }

    let isi = "";
    const fontDipakai = new Map(), cidDipakai = new Set();
    for (const it of items) {
      if (!it.teks) continue;
      // it.fontAsli = { kunci, font: mupdf.Font } -> font Type0/Identity-H tertanam (font asli dokumen);
      // selain itu font base-14 pengganti (Helvetica/Times/Courier)
      const cid = !!it.fontAsli;
      const namaFont = cid ? null : FONT_NAMA[it.font || "helvetica"] || "Helvetica";
      const kunciFont = cid ? "PKC" + it.fontAsli.kunci.replace(/[^A-Za-z0-9]/g, "").slice(0, 40) : "PKF" + namaFont.replace(/[^A-Za-z]/g, "");
      if (!fontDipakai.has(kunciFont)) {
        const ada = fontDict.get(kunciFont);
        if (!ada || ada.isNull()) {
          let cache = fontObjCache.get(pdf); if (!cache) { cache = new Map(); fontObjCache.set(pdf, cache); }
          // font tertanam dokumen (fontAsli.ref) dipakai ulang langsung; font Windows ditanam sekali per dokumen
          if (cid && it.fontAsli.ref) cache.set(kunciFont, it.fontAsli.ref);
          else if (!cache.has(kunciFont)) cache.set(kunciFont, cid ? pdf.addFont(it.fontAsli.font) : pdf.addSimpleFont(fontUntuk(namaFont), "Latin"));
          fontDict.put(kunciFont, cache.get(kunciFont));
        }
        fontDipakai.set(kunciFont, cid ? it.fontAsli.font : fontUntuk(namaFont));
      }
      const font = fontDipakai.get(kunciFont);
      const size = it.size || 10;
      const w = lebarTeks(font, it.teks, size);
      const a = (it.angle || 0) * Math.PI / 180;
      const arah = [Math.cos(a), -Math.sin(a)];       // arah teks di tampilan (y ke bawah)
      const turun = [Math.sin(a), Math.cos(a)];        // tegak lurus ke bawah
      let geser = 0;
      if (it.align === "tengah") geser = -w / 2; else if (it.align === "kanan") geser = -w;
      let dx = it.x + arah[0] * geser, dy = it.y + arah[1] * geser;
      if (it.align === "tengah" && it.tengahVertikal) { dx += turun[0] * size * 0.35; dy += turun[1] * size * 0.35; }
      // tampilan -> ruang PDF
      let X, Y;
      switch (rot) {
        case 90: X = box.x0 + dy; Y = box.y0 + dx; break;
        case 180: X = box.x1 - dx; Y = box.y0 + dy; break;
        case 270: X = box.x1 - dy; Y = box.y1 - dx; break;
        default: X = box.x0 + dx; Y = box.y1 - dy;
      }
      const sudut = (rot + (it.angle || 0)) * Math.PI / 180;
      const c = Math.cos(sudut), s = Math.sin(sudut);
      const op = Math.max(0, Math.min(1, it.opacity == null ? 1 : it.opacity));
      const kunciGs = "PKGS" + Math.round(op * 100);
      if (!gsDict.get(kunciGs) || gsDict.get(kunciGs).isNull()) {
        const gs = pdf.newDictionary(); gs.put("Type", pdf.newName("ExtGState")); gs.put("CA", op); gs.put("ca", op);
        gsDict.put(kunciGs, pdf.addObject(gs));
      }
      const [r, g, b] = it.color || [0, 0, 0];
      const f = v => (+v).toFixed(3).replace(/\.?0+$/, "");
      // takTerlihat (lapisan OCR): mode render 3 = tidak digambar tapi bisa dicari/diblok; Tz merentang kata agar pas lebar aslinya
      const mode = it.takTerlihat ? " 3 Tr" : "";
      const tz = it.lebarTarget && w > 0 ? ` ${f(Math.max(10, Math.min(1000, it.lebarTarget / w * 100)))} Tz` : "";
      let peta = null;
      if (cid && !it.fontAsli.ref) { // font tertanam asli sudah punya ToUnicode yang benar
        let semua = petaUnicode.get(pdf); if (!semua) { semua = new Map(); petaUnicode.set(pdf, semua); }
        if (!semua.has(kunciFont)) semua.set(kunciFont, new Map());
        peta = semua.get(kunciFont); cidDipakai.add(kunciFont);
      }
      const kode = t => cid ? `<${keGlyphHex(font, t, peta)}>` : `(${keWinAnsi(t)})`;
      // jarakSpasi (pt, rata kanan-kiri): geseran TJ sesudah tiap spasi — berlaku untuk font 2-byte juga (Tw tidak)
      const bagi = it.jarakSpasi ? it.teks.split(/(?<= )/) : [it.teks];
      const operan = bagi.length > 1 ? `[${bagi.map(kode).join(` ${f(-it.jarakSpasi * 1000 / size)} `)}] TJ` : `${kode(it.teks)} Tj`;
      isi += `q /${kunciGs} gs ${f(r)} ${f(g)} ${f(b)} rg BT${mode}${tz} /${kunciFont} ${f(size)} Tf ${f(c)} ${f(s)} ${f(-s)} ${f(c)} ${f(X)} ${f(Y)} Tm ${operan} ET Q\n`;
    }
    if (!isi) return;
    for (const k of cidDipakai) tulisToUnicode(pdf, fontDict.get(k), petaUnicode.get(pdf).get(k));
    tambahKonten(pdf, obj, isi);
    return { W, H };
  } finally { page.destroy(); }
}

// kotak centang / radio: aktif bila status tampilan (/AS) bukan Off — nilai field dibagi satu grup radio
function widgetAktif(w) {
  try {
    const as = w.getObject().get("AS");
    if (as && !as.isNull()) return as.asName() !== "Off";
    const v = w.getValue(); return v !== "" && v !== "Off";
  } catch { return false; }
}

// sisipkan gambar (PNG/JPEG bytes) sebagai XObject pada rect tampilan [x0,y0,x1,y1]
let seqGambar = 1;
// belakang = digambar paling awal di halaman (di belakang teks); selain itu paling akhir (di depan teks)
function sisipGambar(pdf, pageIndex, rect, bytes, belakang = false) {
  const page = pdf.loadPage(pageIndex);
  try {
    const obj = page.getObject();
    const box = kotakHalaman(obj); const rot = rotasiHalaman(obj);
    const res = resourcesHalaman(pdf, obj);
    let xo = res.get("XObject");
    if (!xo || xo.isNull()) { xo = pdf.newDictionary(); res.put("XObject", xo); }
    const img = bytes instanceof mupdf.Image ? bytes : new mupdf.Image(bytes);
    const nama = "PKIm" + (seqGambar++);
    xo.put(nama, pdf.addImage(img));
    const [x0, y0, x1, y1] = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])];
    const BL = keRuangPdf(box, rot, x0, y1), BR = keRuangPdf(box, rot, x1, y1), TL = keRuangPdf(box, rot, x0, y0);
    const cm = [BR[0] - BL[0], BR[1] - BL[1], TL[0] - BL[0], TL[1] - BL[1], BL[0], BL[1]].map(f3).join(" ");
    const isi = `q ${cm} cm /${nama} Do Q\n`;
    if (belakang) tambahKontenBelakang(pdf, obj, isi); else tambahKonten(pdf, obj, isi);
  } finally { page.destroy(); }
}

// ---------- pencarian teks ----------
// Ditulis sendiri, tidak memakai page.search MuPDF: tanpa opsi MuPDF membedakan huruf besar/kecil ("kunjungan" tak menemukan
// "Kunjungan"), dan MuPDF.js salah mengelompokkan hasil bila satu halaman punya >1 hasil (frasa yang terpotong ganti baris
// terhitung dua hasil). Di sini: huruf besar/kecil & aksen diabaikan, spasi/ganti baris di antara kata boleh berapa saja.
const polosHuruf = c => c.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
function polaCari(needle) {
  const kata = polosHuruf(String(needle || "")).trim().split(/\s+/).filter(Boolean);
  if (!kata.length) return null;
  return new RegExp(kata.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "g");
}
// kembalikan daftar hasil; tiap hasil = kotak sorotan per baris [x0, y0, x1, y1]
function cariDiTeks(st, pola) {
  let teks = ""; const asal = []; // asal[k] = { quad, baris } untuk huruf ke-k teks, null untuk pemisah
  let nomorBaris = -1;
  st.walk({
    beginLine() { nomorBaris++; if (teks) { teks += " "; asal.push(null); } },
    onChar(c, _o, _f, _s, quad) { for (const h of polosHuruf(c)) { teks += h; asal.push({ quad, baris: nomorBaris }); } },
    endTextBlock() { if (teks) { teks += " "; asal.push(null); } },
  });
  const hasil = [];
  pola.lastIndex = 0;
  for (let m; (m = pola.exec(teks)); ) {
    if (!m[0].length) { pola.lastIndex++; continue; }
    const perBaris = new Map();
    for (let k = m.index; k < m.index + m[0].length; k++) {
      const a = asal[k]; if (!a) continue;
      const q = a.quad, x0 = Math.min(q[0], q[2], q[4], q[6]), y0 = Math.min(q[1], q[3], q[5], q[7]), x1 = Math.max(q[0], q[2], q[4], q[6]), y1 = Math.max(q[1], q[3], q[5], q[7]);
      const b = perBaris.get(a.baris);
      if (!b) perBaris.set(a.baris, [x0, y0, x1, y1]);
      else { b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y1); }
    }
    if (perBaris.size) hasil.push([...perBaris.values()]);
  }
  return hasil;
}

export const perintah = {
  buka({ path, bytes, password }) {
    const data = bytes ? new Uint8Array(bytes) : readFileSync(path);
    const doc = mupdf.Document.openDocument(data, "application/pdf");
    const id = daftarkan(doc, path);
    const d = docs.get(id);
    d.terenkripsi = aman(() => { const pdf = doc.asPDF(); const enc = pdf && pdf.getTrailer().get("Encrypt"); return !!(enc && !enc.isNull()); }, false);
    if (doc.needsPassword()) {
      if (!password || !doc.authenticatePassword(password)) return { id, butuhSandi: true };
      d.sandi = password;
    }
    return { ...ringkas(d, id), butuhSandi: false };
  },
  sandi({ id, password }) {
    const d = ambil(id);
    if (!d.doc.authenticatePassword(password)) return { ok: false };
    d.sandi = password; // disimpan di memori saja, untuk membuka ulang potret riwayat (urungkan) dokumen bersandi
    return { ok: true, ...ringkas(d, id) };
  },
  // ---------- riwayat (Urungkan/Ulangi) ----------
  // potret seluruh dokumen sebelum perubahan; token = penanda langkah di daftar riwayat antarmuka
  riwayatCatat({ id }) { return { riwayat: catatPotret(ambil(id)) }; },
  urung({ id, token }) {
    const d = ambil(id);
    const k = d.undo.findIndex(u => u.token === token);
    if (k < 0) throw new Error("Langkah ini sudah terlalu lama untuk diurungkan");
    const potret = d.undo[k];
    d.redo.push({ token, bytes: ambilPotret(d) });
    d.undo.length = k; // langkah sesudahnya (bila ada, mis. tak tercatat di antarmuka) ikut terbuang
    pulihkan(d, potret.bytes);
    return ringkas(d, id);
  },
  ulang({ id, token }) {
    const d = ambil(id);
    const k = d.redo.findIndex(u => u.token === token);
    if (k < 0) throw new Error("Langkah ini tidak bisa diulangi lagi");
    const potret = d.redo[k];
    d.undo.push({ token, bytes: ambilPotret(d) });
    d.redo.length = k;
    pulihkan(d, potret.bytes);
    return ringkas(d, id);
  },
  tutup({ id }) {
    const d = docs.get(id);
    if (d) { try { d.doc.destroy(); } catch {} docs.delete(id); }
    return { ok: true };
  },
  info({ id }) { const d = ambil(id); return ringkas(d, id); },
  // malam: terang↔gelap dibalik tetapi warna (logo, stempel) tetap asli (invertLuminance)
  render({ id, page, scale, rotate, tanpaTinta, malam }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page);
    try {
      const m = matriksRender(scale, rotate);
      const gambar = () => p.toPixmap(m, mupdf.ColorSpace.DeviceRGB, false, true);
      const pix = (tanpaTinta && d.pdf) ? denganTintaTersembunyi(p, gambar) : gambar();
      if (malam) pix.invertLuminance();
      const png = pix.asPNG();
      const w = pix.getWidth(), h = pix.getHeight();
      pix.destroy();
      return { png, w, h };
    } finally { p.destroy(); }
  },
  teks({ id, page }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page);
    let st = null;
    try { st = p.toStructuredText("preserve-whitespace"); return { teks: st.asText() }; }
    finally { if (st) st.destroy(); p.destroy(); }
  },
  cari({ id, needle, maks = 500 }) {
    const d = ambil(id);
    const hasil = [];
    const n = d.doc.countPages();
    const pola = polaCari(needle);
    if (!pola) return { hasil };
    for (let i = 0; i < n && hasil.length < maks; i++) {
      const p = d.doc.loadPage(i); let st = null;
      try {
        st = p.toStructuredText();
        for (const kotak of cariDiTeks(st, pola)) { hasil.push({ page: i, kotak }); if (hasil.length >= maks) break; }
      } finally { try { st && st.destroy(); } catch {} p.destroy(); }
    }
    return { hasil };
  },
  tintaBaca({ id, page }) {
    const d = ambil(id);
    if (!d.pdf) return { strokes: [] };
    const p = d.pdf.loadPage(page);
    try {
      const strokes = [];
      for (const a of p.getAnnotations()) {
        if (a.getType() !== "Ink") continue;
        let warna = [0, 0, 0];
        try { const c = a.getColor(); if (c && c.length === 3) warna = c; else if (c && c.length === 1) warna = [c[0], c[0], c[0]]; } catch {}
        let lebar = 1; try { lebar = a.getBorderWidth() || 1; } catch {}
        let opasitas = 1; try { opasitas = a.getOpacity(); } catch {}
        for (const jalur of a.getInkList()) strokes.push({ points: jalur.map(pt => [pt[0], pt[1]]), color: warna, width: lebar, opacity: opasitas });
      }
      return { strokes };
    } finally { p.destroy(); }
  },
  // hapus semua coretan pena di seluruh dokumen
  tintaHapusSemua({ id }) {
    const d = ambil(id); const pdf = pdfDari(d);
    let jumlah = 0;
    for (let i = 0; i < pdf.countPages(); i++) {
      const p = pdf.loadPage(i);
      try { for (const a of p.getAnnotations()) if (a.getType() === "Ink") { p.deleteAnnotation(a); jumlah++; } }
      finally { p.destroy(); }
    }
    return { jumlah };
  },
  // gambar (PNG/JPEG) → dokumen PDF baru; ukuran halaman mengikuti piksel gambar pada dpi (bawaan 150)
  gambarKePdf({ daftar, dpi = 150 }) {
    const baru = new mupdf.PDFDocument();
    for (const b of daftar) {
      const img = new mupdf.Image(b.bytes ? new Uint8Array(b.bytes) : readFileSync(b.path));
      const w = img.getWidth() * 72 / dpi, h = img.getHeight() * 72 / dpi;
      const res = baru.newDictionary(); const xo = baru.newDictionary(); xo.put("Im0", baru.addImage(img)); res.put("XObject", xo);
      baru.insertPage(-1, baru.addPage([0, 0, w, h], 0, res, `q ${f3(w)} 0 0 ${f3(h)} 0 0 cm /Im0 Do Q`));
    }
    const buf = baru.saveToBuffer("garbage,compress");
    const bytes = buf.asUint8Array().slice(); buf.destroy(); baru.destroy();
    return { bytes, halaman: daftar.length };
  },
  tintaTulis({ id, page, strokes }) {
    const d = ambil(id);
    const p = pdfDari(d).loadPage(page);
    try {
      // validasi dulu; tinta lama baru dihapus setelah yang baru siap, agar kegagalan tidak menghilangkan coretan
      const grup = new Map();
      for (const s of strokes || []) {
        if (!s || !Array.isArray(s.points) || s.points.length === 0) continue;
        const color = Array.isArray(s.color) && s.color.length === 3 ? s.color.map(v => Math.max(0, Math.min(1, +v || 0))) : [0, 0, 0];
        const width = Math.max(0.1, +s.width || 1), opacity = Math.max(0.05, Math.min(1, s.opacity == null ? 1 : +s.opacity || 1));
        const kunci = color.join(",") + "|" + width + "|" + opacity;
        if (!grup.has(kunci)) grup.set(kunci, { color, width, opacity, jalur: [] });
        const pts = s.points.filter(pt => Array.isArray(pt) && pt.length >= 2 && isFinite(pt[0]) && isFinite(pt[1])).map(pt => [+pt[0], +pt[1]]);
        if (pts.length) grup.get(kunci).jalur.push(pts.length === 1 ? [pts[0], pts[0]] : pts);
      }
      const lama = p.getAnnotations().filter(a => a.getType() === "Ink");
      for (const g of grup.values()) {
        if (!g.jalur.length) continue;
        const a = p.createAnnotation("Ink");
        a.setInkList(g.jalur); a.setColor(g.color); a.setBorderWidth(g.width); a.setOpacity(g.opacity); a.update();
      }
      for (const a of lama) p.deleteAnnotation(a);
      return { ok: true };
    } finally { p.destroy(); }
  },
  simpan({ id, opsi }) {
    const d = ambil(id);
    const buf = pdfDari(d).saveToBuffer(opsi || opsiSimpan(d));
    const bytes = buf.asUint8Array().slice();
    buf.destroy();
    return { bytes };
  },
  // salinan polos tanpa sandi untuk konversi/cetak (mis. dibuka Word)
  bytesPolos({ id }) {
    const d = ambil(id);
    const buf = pdfDari(d).saveToBuffer("garbage,compress,decrypt");
    const bytes = buf.asUint8Array().slice(); buf.destroy();
    return { bytes };
  },

  // ---------- proteksi ----------
  proteksiAtur({ id, userPassword, ownerPassword, izin }) {
    const d = ambil(id); pdfDari(d);
    if (!userPassword && !ownerPassword) throw new Error("Isi minimal satu kata sandi");
    // MuPDF memisah opsi simpan dengan koma tanpa escape → sandi berkoma akan tersimpan berbeda; tolak
    if (/,/.test(String(userPassword || "") + String(ownerPassword || ""))) throw new Error("Kata sandi tidak boleh memuat tanda koma (,)");
    const izinDibatasi = Object.values(izin || {}).some(v => !v);
    // tanpa sandi pembatas tetapi ada izin dibatasi: sandi pemilik acak agar sandi buka tidak memberi hak penuh
    const pemilik = ownerPassword || (izinDibatasi ? randomUUID().replace(/-/g, "") : userPassword) || "";
    d.proteksi = { userPassword: userPassword || "", ownerPassword: pemilik, izin: izin || {} };
    return ringkas(d, id);
  },
  proteksiHapus({ id }) {
    const d = ambil(id); pdfDari(d);
    d.proteksi = { hapus: true };
    return ringkas(d, id);
  },

  // ---------- kompres ----------
  // kualitas: { maksPx, jpeg } — gambar lebih besar dari maksPx (sisi terpanjang) diperkecil & dikodekan ulang JPEG
  kompres({ id, maksPx = 1600, jpeg = 70, hapusMetadata = false }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const ukuranAwal = (() => { const b = pdf.saveToBuffer("garbage,compress"); const n = b.getLength(); b.destroy(); return n; })();
    const sudah = new Set();
    let diubah = 0;
    for (let i = 0; i < pdf.countPages(); i++) {
      const page = pdf.findPage(i);
      const res = page.getInheritable("Resources");
      if (!res || res.isNull()) continue;
      const xo = res.get("XObject");
      if (!xo || xo.isNull() || !xo.isDictionary()) continue;
      const kunci = []; xo.forEach((v, k) => kunci.push([k, v]));
      for (const [, ref] of kunci) {
        if (!ref || ref.isNull() || !ref.isIndirect()) continue;
        const num = ref.asIndirect(); if (sudah.has(num)) continue; sudah.add(num);
        const obj = ref; // operasi stream MuPDF butuh referensi tak langsung, bukan objek hasil resolve
        if (!obj.isStream()) continue;
        const sub = obj.get("Subtype"); if (!sub || sub.isNull() || sub.asName() !== "Image") continue;
        const im = obj.get("ImageMask"); if (im && !im.isNull() && im.asBoolean()) continue;
        const bpc = obj.get("BitsPerComponent"); if (bpc && !bpc.isNull() && bpc.asNumber() === 1) continue; // hitam-putih 1 bit sudah kecil
        let pix = null, kecil = null, rgb = null;
        try {
          const img = pdf.loadImage(ref);
          pix = img.toPixmap();
          const w = pix.getWidth(), h = pix.getHeight();
          const skala = Math.min(1, maksPx / Math.max(w, h));
          const nw = Math.max(1, Math.round(w * skala)), nh = Math.max(1, Math.round(h * skala));
          kecil = skala < 1 ? pix.warp([[0, 0], [w, 0], [w, h], [0, h]], nw, nh) : pix;
          const n = kecil.getNumberOfComponents();
          const abu = n === 1;
          rgb = kecil.convertToColorSpace(abu ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB, false);
          const data = rgb.asJPEG(jpeg);
          const lama = obj.readRawStream().length;
          if (data.length >= lama * 0.95 && skala === 1) continue; // tidak menghemat
          const smask = obj.get("SMask");
          const baru = pdf.newDictionary();
          baru.put("Type", pdf.newName("XObject")); baru.put("Subtype", pdf.newName("Image"));
          baru.put("Width", nw); baru.put("Height", nh); baru.put("BitsPerComponent", 8);
          baru.put("ColorSpace", pdf.newName(abu ? "DeviceGray" : "DeviceRGB"));
          baru.put("Filter", pdf.newName("DCTDecode"));
          if (smask && !smask.isNull()) baru.put("SMask", smask);
          // ganti isi objek di tempat (nomor objek tetap, semua halaman yang memakainya ikut)
          for (const k of ["DecodeParms", "Decode", "Filter", "Length", "ColorSpace", "Width", "Height", "BitsPerComponent", "Intent", "Interpolate"]) obj.delete(k);
          baru.forEach((v, k) => obj.put(k, v));
          obj.writeRawStream(data);
          diubah++;
        } catch { /* gambar yang tidak bisa dibaca dibiarkan */ }
        finally { for (const p of [rgb, kecil !== pix ? kecil : null, pix]) if (p) try { p.destroy(); } catch {} }
      }
    }
    if (hapusMetadata) { try { pdf.getTrailer().get("Root").delete("Metadata"); } catch {} }
    try { pdf.subsetFonts(); } catch {}
    // tanpa "clean": garbage≥2 + clean pada dokumen yang masih terbuka merusak referensi (isian formulir yang diratakan hilang)
    const b = pdf.saveToBuffer("garbage=4,compress,compress-fonts,compress-images");
    const ukuranAkhir = b.getLength(); b.destroy();
    return { ...ringkas(d, id), ukuranAwal, ukuranAkhir, gambarDiubah: diubah };
  },

  // ---------- render ke berkas gambar ----------
  renderGambar({ id, page, dpi = 150, format = "png", kualitas = 85, denganAnotasi = true, tanpaTinta = false, tanpaKomentar = false }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page);
    let pix = null;
    try {
      const gambar = () => p.toPixmap(mupdf.Matrix.scale(dpi / 72, dpi / 72), mupdf.ColorSpace.DeviceRGB, false, denganAnotasi);
      const saring = d.pdf && denganAnotasi ? penyaring({ tanpaTinta, tanpaKomentar }) : null;
      pix = saring ? denganAnotTersembunyi(p, saring, gambar) : gambar();
      pix.setResolution(dpi, dpi);
      const bytes = format === "jpg" ? pix.asJPEG(kualitas) : pix.asPNG();
      return { bytes: bytes.slice(), w: pix.getWidth(), h: pix.getHeight() };
    } finally { if (pix) pix.destroy(); p.destroy(); }
  },

  // ---------- OCR ----------
  // jumlah karakter teks per halaman (untuk mendeteksi halaman hasil scan)
  panjangTeks({ id }) {
    const d = ambil(id);
    const daftar = [];
    for (let i = 0; i < d.doc.countPages(); i++) {
      const p = d.doc.loadPage(i); let st = null;
      try { st = p.toStructuredText(""); daftar.push(st.asText().replace(/\s+/g, "").length); }
      finally { if (st) st.destroy(); p.destroy(); }
    }
    return { daftar };
  },
  // tulis hasil OCR sebagai teks tak terlihat. kata: [{teks, x0,y0,x1,y1}] dalam koordinat tampilan (pt)
  ocrTulis({ id, page, kata }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const items = [];
    for (const k of kata || []) {
      const teks = String(k.teks || "").trim(); if (!teks) continue;
      const h = Math.max(1, k.y1 - k.y0), w = Math.max(1, k.x1 - k.x0);
      items.push({ teks, size: h * 0.95, x: k.x0, y: k.y1 - h * 0.18, align: "kiri", takTerlihat: true, lebarTarget: w, font: "helvetica" });
    }
    if (items.length) stempelTeks(pdf, page, items);
    return { jumlah: items.length };
  },

  // ---------- data teks untuk konversi Office ----------
  // baris per halaman: [{y, size, bold, sel:[{x, teks}]}] — sel dipisah bila jarak antar huruf lebar (kolom tabel)
  teksTata({ id, page }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page);
    let st = null;
    try {
      const b = p.getBounds();
      st = p.toStructuredText("preserve-whitespace");
      const baris = []; let cur = null;
      st.walk({
        beginLine() { cur = { chars: [] }; baris.push(cur); },
        onChar(c, origin, font, size, quad) { if (cur) cur.chars.push({ c, x0: Math.min(quad[0], quad[4]), x1: Math.max(quad[2], quad[6]), y: origin[1], size, bold: font.isBold() || /bold|black|heavy/i.test(font.getName()) }); },
      });
      const hasil = [];
      for (const l of baris) {
        const ch = l.chars.filter(c => c.c !== "\n"); if (!ch.some(c => c.c.trim())) continue;
        const size = Math.max(...ch.map(c => c.size));
        // sel baru bila jarak antar huruf (bukan spasi) lebih dari ~3 lebar spasi → kolom tabel
        const sel = []; let s = null, akhir = -1e9;
        for (const c of ch) {
          if (!c.c.trim()) { if (s) s.teks += c.c; continue; }
          const jarak = c.x0 - akhir;
          if (!s || jarak > size * 1.1) { s = { x: c.x0, teks: "" }; sel.push(s); }
          s.teks += c.c; akhir = c.x1;
        }
        hasil.push({ y: ch[0].y, size, bold: ch.filter(c => c.c.trim()).every(c => c.bold), sel: sel.map(x => ({ x: x.x, teks: x.teks.trim() })).filter(x => x.teks) });
      }
      // gabungkan baris yang baseline-nya sama (blok berbeda di baris yang sama, mis. kolom tabel)
      hasil.sort((a, b2) => a.y - b2.y || (a.sel[0] ? a.sel[0].x : 0) - (b2.sel[0] ? b2.sel[0].x : 0));
      const gabung = [];
      for (const r of hasil) {
        const prev = gabung[gabung.length - 1];
        if (prev && Math.abs(prev.y - r.y) < Math.min(prev.size, r.size) * 0.4) { prev.sel.push(...r.sel); prev.sel.sort((a, c) => a.x - c.x); prev.bold = prev.bold && r.bold; }
        else gabung.push({ ...r });
      }
      return { lebar: b[2] - b[0], tinggi: b[3] - b[1], baris: gabung };
    } finally { if (st) st.destroy(); p.destroy(); }
  },

  // ---------- olah halaman ----------
  halamanHapus({ id, indices }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const n = pdf.countPages();
    const urut = [...new Set(indices)].filter(i => Number.isInteger(i) && i >= 0 && i < n).sort((a, b) => b - a);
    if (!urut.length) throw new Error("Tidak ada halaman yang dipilih");
    if (urut.length >= n) throw new Error("Tidak bisa menghapus semua halaman");
    for (const i of urut) pdf.deletePage(i);
    return ringkas(d, id);
  },
  halamanPutar({ id, indices, derajat }) {
    const d = ambil(id); const pdf = pdfDari(d);
    for (const i of new Set(indices)) {
      const obj = pdf.findPage(i);
      const r = rotasiHalaman(obj);
      obj.put("Rotate", ((r + derajat) % 360 + 360) % 360);
    }
    return ringkas(d, id);
  },
  // sisip halaman `srcIndices` (atau semua) dari sumber ke posisi `at` (0..n)
  halamanSisip({ id, at, sumber, srcIndices }) {
    const d = ambil(id); const pdf = pdfDari(d);
    let src = bukaSumber(sumber);
    let srcPdf = src.pdf;
    if (sumber.id === id) { srcPdf = salinan(pdf); src = { pdf: srcPdf, sementara: true, doc: srcPdf }; }
    try {
      const n = srcPdf.countPages();
      const daftar = (srcIndices && srcIndices.length ? srcIndices : [...Array(n).keys()]).filter(i => i >= 0 && i < n);
      let pos = Math.max(0, Math.min(pdf.countPages(), at));
      const map = pdf.newGraftMap();
      for (const i of daftar) { graftHalaman(map, pdf, pos, srcPdf, i); pos++; }
      return { ...ringkas(d, id), jumlah: daftar.length };
    } finally { if (src.sementara) try { src.doc.destroy(); } catch {} }
  },
  halamanKosong({ id, at, w, h }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const obj = pdf.addPage([0, 0, w || 595, h || 842], 0, pdf.newDictionary(), "");
    pdf.insertPage(Math.max(0, Math.min(pdf.countPages(), at)), obj);
    return ringkas(d, id);
  },
  // susun ulang: order = daftar indeks lama untuk tiap posisi baru (boleh duplikat / dibuang)
  halamanSusun({ id, order }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const n = pdf.countPages();
    if (!Array.isArray(order) || !order.length) throw new Error("Urutan kosong");
    if (!order.every(i => Number.isInteger(i) && i >= 0 && i < n)) throw new Error("Urutan halaman tidak valid");
    const beku = salinan(pdf);
    try {
      // satu peta graft per kemunculan indeks yang sama, agar halaman duplikat tidak berbagi objek anotasi
      const peta = [pdf.newGraftMap()];
      const hitung = new Map();
      order.forEach((lama, k) => {
        const ke = hitung.get(lama) || 0; hitung.set(lama, ke + 1);
        while (peta.length <= ke) peta.push(pdf.newGraftMap());
        graftHalaman(peta[ke], pdf, k, beku, lama);
      });
      for (let i = n + order.length - 1; i >= order.length; i--) pdf.deletePage(i);
    } finally { try { beku.destroy(); } catch {} }
    return ringkas(d, id);
  },
  // ganti halaman target dengan halaman dari sumber (jumlah sama urut; sisa sumber diabaikan)
  halamanGanti({ id, targets, sumber, srcIndices }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const src = bukaSumber(sumber);
    try {
      const n = src.pdf.countPages();
      const daftar = (srcIndices && srcIndices.length ? srcIndices : [...Array(n).keys()]).filter(i => i >= 0 && i < n);
      const t = [...new Set(targets)].sort((a, b) => a - b);
      const map = pdf.newGraftMap();
      for (let k = 0; k < t.length && k < daftar.length; k++) {
        graftHalaman(map, pdf, t[k], src.pdf, daftar[k]);
        pdf.deletePage(t[k] + 1);
      }
      return ringkas(d, id);
    } finally { if (src.sementara) try { src.doc.destroy(); } catch {} }
  },
  // dokumen baru dari halaman terpilih -> bytes
  halamanEkstrak({ id, indices }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const baru = new mupdf.PDFDocument();
    const map = baru.newGraftMap();
    let k = 0;
    for (const i of indices) { graftHalaman(map, baru, k, pdf, i); k++; }
    const buf = baru.saveToBuffer("garbage,compress");
    const bytes = buf.asUint8Array().slice(); buf.destroy(); baru.destroy();
    return { bytes };
  },
  // pisah: kelompok = [[idx,...], ...] -> daftar bytes
  halamanPisah({ id, kelompok }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const hasil = [];
    for (const grp of kelompok) {
      const baru = new mupdf.PDFDocument();
      const map = baru.newGraftMap();
      grp.forEach((i, k) => graftHalaman(map, baru, k, pdf, i));
      const buf = baru.saveToBuffer("garbage,compress");
      hasil.push(buf.asUint8Array().slice()); buf.destroy(); baru.destroy();
    }
    return { daftar: hasil };
  },
  // gabung banyak sumber -> dokumen baru terbuka (id baru)
  // PDF baru dari nol: satu halaman kosong berukuran w x h pt
  dokumenBaru({ w, h }) {
    if (!(w > 0 && h > 0)) throw new Error("Ukuran kertas tidak valid");
    const baru = new mupdf.PDFDocument();
    baru.insertPage(-1, baru.addPage([0, 0, w, h], 0, baru.newDictionary(), ""));
    const id = daftarkan(baru, "");
    return ringkas(docs.get(id), id);
  },
  gabung({ sumber }) {
    const baru = new mupdf.PDFDocument();
    let k = 0;
    for (const s of sumber) {
      const src = bukaSumber(s);
      try {
        const map = baru.newGraftMap(); // satu peta graft per dokumen sumber
        const n = src.pdf.countPages();
        const daftar = (s.srcIndices && s.srcIndices.length ? s.srcIndices : [...Array(n).keys()]).filter(i => i >= 0 && i < n);
        for (const i of daftar) { graftHalaman(map, baru, k, src.pdf, i); k++; }
      } finally { if (src.sementara) try { src.doc.destroy(); } catch {} }
    }
    if (k === 0) { baru.destroy(); throw new Error("Tidak ada halaman untuk digabung"); }
    const id = daftarkan(baru, "");
    return ringkas(docs.get(id), id);
  },
  // teks di halaman: items per halaman dihitung oleh pemanggil lewat fungsi template
  stempel({ id, perHalaman }) {
    // perHalaman: [{ page, items:[...] }]
    const d = ambil(id); const pdf = pdfDari(d);
    for (const ph of perHalaman) stempelTeks(pdf, ph.page, ph.items);
    return ringkas(d, id);
  },
  // ---------- anotasi (komentar, markup, bentuk, stempel) ----------
  anotasiBaca({ id, page }) {
    const d = ambil(id); if (!d.pdf) return { daftar: [] };
    pastikanAnotIndirect(d.pdf, d.pdf.findPage(page));
    const p = d.pdf.loadPage(page);
    try { return { daftar: p.getAnnotations().filter(a => a.getType() !== "Ink" && a.getType() !== "Popup" && a.getType() !== "Link" && a.getType() !== "Widget").map(a => infoAnot(a, page)) }; }
    finally { p.destroy(); }
  },
  anotasiSemua({ id }) {
    const d = ambil(id); if (!d.pdf) return { daftar: [] };
    const daftar = [];
    for (let i = 0; i < d.pdf.countPages(); i++) {
      pastikanAnotIndirect(d.pdf, d.pdf.findPage(i));
      const p = d.pdf.loadPage(i);
      try { for (const a of p.getAnnotations()) { const t = a.getType(); if (t !== "Ink" && t !== "Popup" && t !== "Link" && t !== "Widget") daftar.push(infoAnot(a, i)); } }
      finally { p.destroy(); }
    }
    return { daftar };
  },
  anotasiBuat({ id, page, jenis, rect, teks, size, color, interior, borderWidth, opacity, quads, line, panah, icon, png, penulis, font }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const p = pdf.loadPage(page);
    try {
      const a = p.createAnnotation(jenis);
      if (jenis === "FreeText") {
        a.setRect(rect);
        a.setDefaultAppearance(font || "Helv", size || 12, color || [0, 0, 0]);
        a.setContents(teks || "");
        a.setBorderWidth(0);
      } else if (jenis === "Text") {
        a.setRect(rect); a.setIcon(icon || "Comment"); a.setContents(teks || ""); a.setIsOpen(false);
        if (color) a.setColor(color);
      } else if (jenis === "Highlight" || jenis === "Underline" || jenis === "StrikeOut" || jenis === "Squiggly") {
        a.setQuadPoints(quads); if (color) a.setColor(color); if (teks) a.setContents(teks);
      } else if (jenis === "Square" || jenis === "Circle") {
        a.setRect(rect); if (color) a.setColor(color); if (interior) a.setInteriorColor(interior); a.setBorderWidth(borderWidth == null ? 2 : borderWidth);
      } else if (jenis === "Line") {
        a.setLine(line[0], line[1]); if (color) a.setColor(color); a.setBorderWidth(borderWidth == null ? 2 : borderWidth);
        if (panah) a.setLineEndingStyles("None", "OpenArrow");
      } else if (jenis === "Stamp") {
        a.setRect(rect);
        if (png) a.setStampImage(new mupdf.Image(new Uint8Array(png)));
        a.setRect(rect);
        if (teks) a.setContents(teks);
      } else throw new Error("Jenis anotasi tidak didukung: " + jenis);
      if (opacity != null && opacity < 1) a.setOpacity(opacity);
      try { if (penulis) a.setAuthor(penulis); } catch {}
      try { a.setCreationDate(new Date()); a.setModificationDate(new Date()); } catch {}
      a.update();
      return { anot: infoAnot(a, page) };
    } finally { p.destroy(); }
  },
  anotasiUbah({ id, page, ref, ubah }) {
    const d = ambil(id); const pdf = pdfDari(d);
    pastikanAnotIndirect(pdf, pdf.findPage(page));
    const p = pdf.loadPage(page);
    try {
      const a = p.getAnnotations().find(x => x.getObject().asIndirect() === ref);
      if (!a) throw new Error("Anotasi tidak ditemukan");
      if (ubah.rect) a.setRect(ubah.rect);
      if (ubah.line) a.setLine(ubah.line[0], ubah.line[1]);
      if (ubah.teks != null) a.setContents(ubah.teks);
      const tw = a.getType() === "FreeText";
      if (ubah.color && !tw) a.setColor(ubah.color);
      if (ubah.interior) a.setInteriorColor(ubah.interior); else if ("interior" in ubah && ubah.interior === null) { try { a.setInteriorColor([]); } catch {} }
      if (ubah.opacity != null) a.setOpacity(ubah.opacity);
      if (ubah.borderWidth != null) a.setBorderWidth(ubah.borderWidth);
      if (tw && (ubah.size != null || ubah.color)) { const da = a.getDefaultAppearance(); a.setDefaultAppearance(da.font || "Helv", ubah.size != null ? ubah.size : da.size, ubah.color || da.color || [0, 0, 0]); }
      if (ubah.isOpen != null) try { a.setIsOpen(ubah.isOpen); } catch {}
      try { a.setModificationDate(new Date()); } catch {}
      a.update();
      return { anot: infoAnot(a, page) };
    } finally { p.destroy(); }
  },
  anotasiHapus({ id, page, ref }) {
    const d = ambil(id); const pdf = pdfDari(d);
    pastikanAnotIndirect(pdf, pdf.findPage(page));
    const p = pdf.loadPage(page);
    try {
      const a = p.getAnnotations().find(x => x.getObject().asIndirect() === ref);
      if (a) p.deleteAnnotation(a);
      return { ok: !!a };
    } finally { p.destroy(); }
  },
  // seleksi teks antara dua titik (ruang halaman) -> quad & teks
  pilihTeks({ id, page, a, b }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page);
    try {
      const st = p.toStructuredText("preserve-whitespace");
      const quads = st.highlight(a, b, 1000);
      const teks = quads.length ? st.copy(a, b) : "";
      st.destroy();
      return { quads, teks };
    } finally { p.destroy(); }
  },
  // ---------- edit teks ----------
  // blok teks halaman: [{bbox, lines:[{bbox, teks, origin, size, font, color, potongan:[{teks, font, size, color}]}]}]
  // font = {nama, bold, italic, serif, mono, css (keluarga font Windows yang sama, untuk editor), ganti (base-14 serupa)};
  // potongan = bagian baris bergaya sama (mis. kata tebal di tengah kalimat); font/size/color baris = potongan pertama
  // Blok = paragraf satu kolom (disusun ulang sendiri dari baris-baris MuPDF, karena MuPDF sering menggabung sel tabel
  // yang bersebelahan jadi satu blok sehingga Enter dulu menaruh baris baru di atas baris kolom lain).
  // Tiap blok: kolom [x0,x1], leading (jarak antarbaris, pt), rata (kiri|tengah|penuh|null = tak terdeteksi).
  teksBlok({ id, page }) {
    const d = ambil(id);
    const lines = bacaBaris(d.doc, page);
    for (const l of lines) delete l.huruf;
    return { blocks: susunParagraf(lines) };
  },
  // baris + kata (untuk memindah satu kata/kalimat di mode Edit gambar): kata = {teks, bbox, x, potongan}
  teksKata({ id, page }) {
    const d = ambil(id);
    const lines = bacaBaris(d.doc, page);
    for (const l of lines) { l.kata = kataDari(l.huruf); delete l.huruf; }
    return { lines };
  },
  // ganti teks: hapus teks asli di kotak `hapus` (redaksi; hanya baris yang berubah), lalu tulis baris baru.
  // Font: (1) font Windows yang sama dengan font PDF, (2) font yang tertanam di PDF bila memuat semua huruf,
  // (3) pengganti base-14 serupa (dilaporkan di `pengganti`). fontPaksa (helvetica/times/courier) melewati semua itu.
  teksGanti({ id, page, bbox, hapus, baris, fontPaksa }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const rects = hapus || (bbox ? [bbox] : []);
    const p = pdf.loadPage(page);
    let tertanam;
    try {
      tertanam = fontTertanamHalaman(p.getObject());
      for (const kotak of rects) { const r = p.createAnnotation("Redact"); r.setRect(kotak); r.update(); }
      if (rects.length) p.applyRedactions(false, mupdf.PDFPage.REDACT_IMAGE_NONE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_REMOVE);
    } finally { p.destroy(); }
    const pengganti = new Set();
    const items = [];
    // satu potongan bergaya sama -> bagian-bagian [{it, w}] (posisi x diisi kemudian)
    const siapkan = (teks, font, size, color, y) => {
      const dasar = { size, y, align: "kiri", color: color || [0, 0, 0], font: fontSerupa(font, fontPaksa) };
      const lebar = (f, t) => lebarTeks(f || fontUntuk(FONT_NAMA[dasar.font] || "Helvetica"), t, size);
      if (fontPaksa && fontPaksa !== "otomatis") return [{ it: { ...dasar, teks }, w: lebar(null, teks) }];
      const nama = font && font.nama;
      const fTan = nama ? tertanam(nama) : null;
      const sis = nama ? aman(() => cariFont(nama, font), null) : null;
      const fSis = sis ? fontSistem(sis) : null;
      // urutan: (1) font yang tertanam di PDF (persis aslinya, kecil karena subset), (2) font Windows yang sama
      // untuk huruf yang tak ada di subset itu (berkas membesar ±0,3–1 MB), (3) Segoe UI Symbol untuk simbol (✓ dll.)
      const pilihan = [fTan && { kunci: "T" + nama, font: fTan.font, ref: fTan.ref }, fSis && { kunci: sis.ps || sis.keluarga, font: fSis }].filter(Boolean);
      if (!pilihan.length) { if (nama) pengganti.add(nama.replace(/^[A-Z]{6}\+/, "")); return [{ it: { ...dasar, teks }, w: lebar(null, teks) }]; }
      const hasil = [];
      for (const [bagian, ada] of potongPilihan(pilihan, teks)) {
        let fa = ada;
        if (!fa) { const sim = fontCadanganSimbol(bagian); fa = sim ? { kunci: "SegoeUISymbol", font: sim } : null; }
        if (!fa) pengganti.add(nama.replace(/^[A-Z]{6}\+/, ""));
        const it = { ...dasar, teks: bagian };
        if (fa) it.fontAsli = fa;
        hasil.push({ it, w: lebar(fa && fa.font, bagian) });
      }
      return hasil;
    };
    const spasi = t => (t.match(/ /g) || []).length;
    for (const b of baris.filter(b => b.teks && b.teks.trim())) {
      // b.potongan: gaya campuran dalam satu baris (dari editor); tanpa itu satu gaya untuk seluruh baris
      const potongan = b.potongan && b.potongan.length ? b.potongan : [{ teks: b.teks, font: b.font, size: b.size, color: b.color }];
      const bagian = potongan.filter(pt => pt.teks).flatMap(pt => siapkan(pt.teks, pt.font || b.font, pt.size || b.size, pt.color || b.color, b.y));
      const lebar = bagian.reduce((s, x) => s + x.w, 0);
      // perataan dalam kolom [x0,x1]: kiri, tengah, atau penuh (spasi diregangkan, kecuali baris akhir paragraf)
      let x = b.x, tambah = 0;
      if (b.kolom && b.rata) {
        const [k0, k1] = b.kolom;
        if (b.rata === "tengah") x = (k0 + k1) / 2 - lebar / 2;
        else x = k0;
        const n = spasi(b.teks.trim());
        if (b.rata === "penuh" && b.penuh && n > 0 && k1 - k0 > lebar) tambah = Math.min((k1 - k0 - lebar) / n, (b.size || 10) * 3);
      }
      for (const s of bagian) {
        s.it.x = x; if (tambah) s.it.jarakSpasi = tambah;
        items.push(s.it); x += s.w + tambah * spasi(s.it.teks);
      }
    }
    if (items.length) stempelTeks(pdf, page, items.filter(it => it.teks.trim()));
    return { ok: true, pengganti: [...pengganti] };
  },

  // ---------- objek gambar ----------
  gambarDaftar({ id, page }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page);
    try { return { daftar: daftarGambar(p, false) }; }
    finally { p.destroy(); }
  },
  // pindah/ubah ukuran (rectBaru) atau hapus (rectBaru null) gambar ke-idx. Lapisannya tetap, kecuali diminta ke: "depan"|"belakang".
  // Redaksi gambar menghapus semua gambar yang tersentuh kotaknya, jadi gambar lain yang bertumpuk disimpan dulu lalu dipasang lagi.
  gambarUbah({ id, page, idx, rectBaru, ke, potong, nada }) {
    const d = ambil(id); const pdf = pdfDari(d);
    let sasaran = null, korban = [], belakang = false;
    let p = pdf.loadPage(page);
    try {
      const semua = daftarGambar(p, true);
      sasaran = semua[idx];
      if (!sasaran) throw new Error("Gambar tidak ditemukan");
      if (potong) {
        if (!sasaran.tegak || sasaran.topeng) throw new Error("Gambar ini diputar atau dibalik di dalam PDF, jadi belum bisa dipotong.");
        const [l, t, r, b] = potong, bb = sasaran.bbox, W = bb[2] - bb[0], H = bb[3] - bb[1];
        if (!(l >= 0 && t >= 0 && r <= 1 && b <= 1 && r > l && b > t)) throw new Error("Area potongan tidak valid");
        rectBaru = [bb[0] + l * W, bb[1] + t * H, bb[0] + r * W, bb[1] + b * H];
        sasaran.img = potongGambar(sasaran.img, potong);
      }
      if (nada) {
        if (!sasaran.tegak || sasaran.topeng) throw new Error("Gambar ini diputar atau dibalik di dalam PDF, jadi belum bisa diatur terang dan kontrasnya.");
        rectBaru = sasaran.bbox;
        sasaran.img = nadaGambar(sasaran.img, nada);
      } else if (rectBaru) rectBaru = jagaDalamHalaman(rectBaru, p.getBounds());
      belakang = ke ? ke === "belakang" : !sasaran.depan;
      const tujuan = rectBaru || sasaran.bbox;
      if (belakang && rectBaru) {
        const { bidang } = bacaLukisan(p);
        const tertutup = bidang.some(k => k[0] <= tujuan[0] + 1 && k[1] <= tujuan[1] + 1 && k[2] >= tujuan[2] - 1 && k[3] >= tujuan[3] - 1);
        if (tertutup) { if (ke === "belakang") throw new Error("Halaman ini punya latar berwarna penuh, jadi gambar akan tertutup bila dikirim ke belakang."); belakang = false; }
      }
      korban = semua.filter(g => g !== sasaran && bertumpuk(g.bbox, sasaran.bbox));
      const r = p.createAnnotation("Redact");
      const bb = sasaran.bbox;
      r.setRect([bb[0] + 0.5, bb[1] + 0.5, bb[2] - 0.5, bb[3] - 0.5]); r.update();
      p.applyRedactions(false, mupdf.PDFPage.REDACT_IMAGE_REMOVE, mupdf.PDFPage.REDACT_LINE_ART_NONE, mupdf.PDFPage.REDACT_TEXT_NONE);
      const sisa = daftarGambar(p, false);
      korban = korban.filter(g => !sisa.some(s => jarakKotak(s.bbox, g.bbox) < 2));
    } finally { p.destroy(); }
    for (const g of [...korban].reverse()) if (!g.depan) sisipGambar(pdf, page, g.bbox, g.img, true);
    for (const g of korban) if (g.depan) sisipGambar(pdf, page, g.bbox, g.img, false);
    if (rectBaru) sisipGambar(pdf, page, rectBaru, sasaran.img, belakang);
    return { ok: true, bbox: rectBaru };
  },
  // crop: potong = [kiri, atas, kanan, bawah] dalam pecahan 0..1 dari kotak gambar
  gambarPotong({ id, page, idx, potong }) {
    perintah.gambarUbah({ id, page, idx, potong });
    return { ok: true };
  },
  // pratinjau terang & kontras: salinan gambar, sisi terpanjang paling besar `maks` piksel
  gambarAmbil({ id, page, idx, maks = 1000 }) {
    const d = ambil(id), p = d.doc.loadPage(page); let pix = null, kecil = null;
    try {
      const g = daftarGambar(p, true)[idx]; if (!g) throw new Error("Gambar tidak ditemukan");
      pix = g.img.toPixmap();
      if (!pix.getColorSpace() || !pix.getColorSpace().isRGB()) pix = pix.convertToColorSpace(mupdf.ColorSpace.DeviceRGB, false);
      const sisi = Math.max(pix.getWidth(), pix.getHeight());
      if (sisi > maks) {
        const s = maks / sisi, lb = Math.max(1, Math.round(pix.getWidth() * s)), tg = Math.max(1, Math.round(pix.getHeight() * s));
        kecil = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, lb, tg], false); kecil.clear(255);
        const dev = new mupdf.DrawDevice(mupdf.Matrix.identity, kecil);
        try { dev.fillImage(new mupdf.Image(pix), [lb, 0, 0, tg, 0, 0], 1); dev.close(); } finally { dev.destroy(); }
      }
      return { bytes: (kecil || pix).asPNG().slice(), w: g.w, h: g.h, tegak: g.tegak, topeng: g.topeng };
    } finally { p.destroy(); }
  },
  // cakupan: "ini" = gambar ke-idx, "halaman" = semua gambar di halaman page, "semua" = semua gambar di dokumen
  gambarNada({ id, page, idx, terang, kontras, hitam, cakupan = "ini" }) {
    const d = ambil(id), nada = { terang, kontras, hitam };
    if (!terang && !kontras && !hitam) throw new Error("Belum ada yang diubah");
    if (cakupan === "ini") { perintah.gambarUbah({ id, page, idx, nada }); return { ok: true, halaman: [page], diubah: 1, dilewati: 0 }; }
    const halaman = cakupan === "semua" ? [...Array(d.doc.countPages()).keys()] : [page], kena = [];
    let diubah = 0, dilewati = 0;
    for (const h of halaman) {
      const sudah = []; let awal = true;
      for (;;) { // nomor urut gambar bergeser setelah tiap gambar dipasang lagi, jadi dicari ulang
        const p = pdfDari(d).loadPage(h); let g;
        try { const semua = daftarGambar(p, false); if (awal) { dilewati += semua.filter(x => !x.tegak || x.topeng).length; awal = false; } g = semua.find(x => x.tegak && !x.topeng && !sudah.some(b => jarakKotak(b, x.bbox) < 2)); }
        finally { p.destroy(); }
        if (!g) break;
        perintah.gambarUbah({ id, page: h, idx: g.idx, nada }); sudah.push(g.bbox); diubah++;
      }
      if (sudah.length) kena.push(h);
    }
    if (!diubah) throw new Error("Tidak ada gambar yang bisa diatur");
    return { ok: true, halaman: kena, diubah, dilewati };
  },
  // lapisan gambar: ke "depan" (di atas teks & gambar lain) atau "belakang" (di bawah teks & gambar lain)
  gambarLapis({ id, page, idx, ke }) {
    const d = ambil(id);
    const p = d.doc.loadPage(page); let bbox;
    try { const g = daftarGambar(p, false)[idx]; if (!g) throw new Error("Gambar tidak ditemukan"); bbox = g.bbox; }
    finally { p.destroy(); }
    perintah.gambarUbah({ id, page, idx, rectBaru: bbox, ke });
    return { ok: true, bbox };
  },
  // ---------- blok area (garis, teks, gambar sekaligus) ----------
  // pilih: rect = area di koordinat tampilan, atau blok = true untuk kelompok hasil pindah terakhir
  // titik + tol = klik satu garis (garis tabel dsb.)
  areaPilih({ id, page, rect, titik, tol, blok }) {
    const pdf = pdfDari(ambil(id)), p = pdf.loadPage(page);
    try { const m = bacaHalaman(p); return kotakPilihan(m, pilihUnit(m, { rect, titik, tol, blok })); }
    finally { p.destroy(); }
  },
  // pindah/ubah ukuran (dari -> ke, kotak tampilan) atau hapus (hapus = true) benda terpilih; hasil = pilihan di tempat barunya
  areaUbah({ id, page, rect, titik, tol, blok, dari, ke, hapus }) {
    const pdf = pdfDari(ambil(id));
    let p = pdf.loadPage(page);
    try {
      const m = bacaHalaman(p);
      const A = hapus ? null : matriksKotak(dari, ke);
      if (blok) ubahBlokAkhir(pdf, p, m, A);
      else {
        const unit = pilihUnit(m, { rect, titik, tol });
        if (!unit.length) throw new Error("Tidak ada garis, teks, atau gambar di area ini");
        ubahPilihan(pdf, p, m, unit, A);
      }
    } finally { p.destroy(); }
    if (hapus) return { ok: true };
    p = pdf.loadPage(page);
    try { const m = bacaHalaman(p); return kotakPilihan(m, pilihBlokAkhir(m)); }
    finally { p.destroy(); }
  },
  gambarTambah({ id, page, rect, bytes }) {
    const d = ambil(id); const pdf = pdfDari(d);
    sisipGambar(pdf, page, rect, new Uint8Array(bytes));
    return { ok: true };
  },

  // ---------- formulir ----------
  formulirBaca({ id, page }) {
    const d = ambil(id); if (!d.pdf) return { daftar: [] };
    pastikanAnotIndirect(d.pdf, d.pdf.findPage(page));
    const p = d.pdf.loadPage(page);
    try {
      const daftar = [];
      for (const w of p.getWidgets()) {
        const g = (fn, b) => { try { const v = fn(); return v == null ? b : v; } catch { return b; } };
        const type = g(() => w.getFieldType(), "");
        const nilai = g(() => w.getValue(), "");
        daftar.push({
          ref: w.getObject().asIndirect(), rect: g(() => w.getRect(), [0, 0, 0, 0]), type, nama: g(() => w.getName(), ""), label: g(() => w.getLabel(), ""),
          nilai, aktif: (type === "checkbox" || type === "radiobutton") ? widgetAktif(w) : undefined,
          opsi: g(() => w.isChoice() ? w.getOptions(false) : [], []), readOnly: g(() => w.isReadOnly(), false), multiline: g(() => w.isMultiline(), false),
          password: g(() => w.isPassword(), false), maxLen: g(() => w.getMaxLen(), 0), combo: g(() => w.isComboBox(), false),
        });
      }
      return { daftar };
    } finally { p.destroy(); }
  },
  formulirIsi({ id, page, ref, nilai }) {
    const d = ambil(id); const pdf = pdfDari(d);
    pastikanAnotIndirect(pdf, pdf.findPage(page));
    const p = pdf.loadPage(page);
    try {
      const w = p.getWidgets().find(x => x.getObject().asIndirect() === ref);
      if (!w) throw new Error("Kolom formulir tidak ditemukan");
      if (w.isReadOnly()) throw new Error("Kolom ini hanya-baca, tidak bisa diisi");
      if (w.isCheckbox() || w.isRadioButton()) {
        if (widgetAktif(w) !== !!nilai) w.toggle();
      } else if (w.isChoice()) w.setChoiceValue(String(nilai));
      else w.setTextValue(String(nilai));
      w.update();
      return { nilai: w.getValue() };
    } finally { p.destroy(); }
  },
  formulirAda({ id }) {
    const d = ambil(id); if (!d.pdf) return { jumlah: 0 };
    let jumlah = 0;
    for (let i = 0; i < d.pdf.countPages(); i++) { const p = d.pdf.loadPage(i); try { jumlah += p.getWidgets().length; } finally { p.destroy(); } }
    return { jumlah };
  },
  // ratakan: formulir (widget) dan/atau semua anotasi menjadi isi halaman permanen
  ratakan({ id, anotasi, formulir }) {
    const d = ambil(id); const pdf = pdfDari(d);
    pdf.bake(!!anotasi, formulir !== false);
    return ringkas(d, id);
  },
  ukuranHalamanPdf({ id, page }) {
    const d = ambil(id); const pdf = pdfDari(d);
    const obj = pdf.findPage(page);
    const box = kotakHalaman(obj); const rot = rotasiHalaman(obj);
    return { W: (rot % 180) ? box.y1 - box.y0 : box.x1 - box.x0, H: (rot % 180) ? box.x1 - box.x0 : box.y1 - box.y0, rot };
  },
};

// bungkus operasi pengubah: potret dulu (bila args._catat), token dikembalikan sebagai `riwayat`.
// Bila operasi gagal di tengah jalan, dokumen dikembalikan ke potret sehingga tidak setengah berubah.
for (const nama of OP_UBAH) {
  const asli = perintah[nama];
  perintah[nama] = (args = {}) => {
    const d = args._catat ? docs.get(args.id) : null;
    const token = d && d.pdf ? catatPotret(d) : null;
    try {
      const h = asli(args);
      if (token && h && typeof h === "object") h.riwayat = token;
      return h;
    } catch (e) {
      if (token) { const k = d.undo.findIndex(u => u.token === token); if (k >= 0) { aman(() => pulihkan(d, d.undo[k].bytes)); d.undo.splice(k, 1); } }
      throw e;
    }
  };
}