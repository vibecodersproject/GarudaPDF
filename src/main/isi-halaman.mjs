// Penyunting isi halaman (content stream) untuk "blok area" di alat Edit gambar: semua benda di dalam area yang diblok
// (garis/kotak/tabel, teks, gambar) bisa dipindah, diubah ukurannya, atau dihapus sekaligus.
//
// MuPDF.js tidak punya alat sunting per benda, jadi isi halaman dibaca sendiri:
//  - garis & bidang: per segmen (subpath) — garis tabel yang digambar sebagai satu path panjang tetap bisa dipilih per sisi;
//  - teks: per huruf (lebar dari /Widths atau /W font, seperti pembaca PDF) — area yang memotong baris hanya mengambil
//    huruf di dalamnya, sisa baris tetap di tempat;
//  - gambar & Form XObject: per pemanggilan.
// Benda terpilih dihapus dari tempat aslinya (huruf diganti geseran TJ seukuran agar huruf sesudahnya tidak bergeser),
// lalu salinannya ditulis di akhir halaman dalam satu kelompok bertanda `/GarudaPilih BMC q <matriks> cm … Q EMC`,
// sehingga memindah lagi cukup mengganti matriks kelompok itu. Semua tetap vektor: teks tetap bisa dicari & disalin.
import * as mupdf from "mupdf";

const TANDA = "GarudaPilih";

// ---------- latin1 <-> bytes ----------
function keString(u8) { let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; }
function keBytes(s) { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }
const fm = v => { const r = Math.round(v * 1e6) / 1e6; return Object.is(r, -0) || r === 0 ? "0" : String(r); };
const hexKode = k => "<" + [...k].map(c => c.charCodeAt(0).toString(16).padStart(2, "0")).join("") + ">";

// ---------- matriks (konvensi PDF: titik baris × matriks) ----------
const I = [1, 0, 0, 1, 0, 0];
const kali = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const titik = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
function balik(m) {
  const d = m[0] * m[3] - m[1] * m[2]; if (Math.abs(d) < 1e-12) return null;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
}
function kotakTitik(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return [x0, y0, x1, y1];
}
const kotakMatriks = (m, b) => kotakTitik([titik(m, b[0], b[1]), titik(m, b[2], b[1]), titik(m, b[0], b[3]), titik(m, b[2], b[3])]);
const gabung = (a, b) => a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b.slice();

// ---------- pengurai isi halaman ----------
const isWs = c => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
const isDelim = c => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
// ops: [{op, args:[token], start, end}] — start..end = teks mentah operan + operator
function urai(s) {
  const n = s.length, ops = [];
  let i = 0;
  const lewati = () => {
    while (i < n) {
      const c = s.charCodeAt(i);
      if (isWs(c)) i++;
      else if (c === 37) { while (i < n && s.charCodeAt(i) !== 10 && s.charCodeAt(i) !== 13) i++; }
      else break;
    }
  };
  const nilai = () => {
    const c = s[i];
    if (c === "(") {
      let d = 1, j = i + 1, v = "";
      while (j < n) {
        const ch = s[j];
        if (ch === "\\") {
          const e = s[j + 1]; j += 2;
          if (e === "n") v += "\n"; else if (e === "r") v += "\r"; else if (e === "t") v += "\t"; else if (e === "b") v += "\b"; else if (e === "f") v += "\f";
          else if (e >= "0" && e <= "7") { let o = e; while (o.length < 3 && s[j] >= "0" && s[j] <= "7") o += s[j++]; v += String.fromCharCode(parseInt(o, 8) & 255); }
          else if (e === "\r") { if (s[j] === "\n") j++; }
          else if (e !== "\n" && e !== undefined) v += e;
          continue;
        }
        if (ch === "(") d++;
        else if (ch === ")") { d--; if (!d) break; }
        v += ch; j++;
      }
      i = Math.min(n, j + 1);
      return { t: "str", v };
    }
    if (c === "<" && s[i + 1] === "<") {
      let d = 0;
      while (i < n) {
        if (s[i] === "<" && s[i + 1] === "<") { d++; i += 2; continue; }
        if (s[i] === ">" && s[i + 1] === ">") { d--; i += 2; if (!d) break; continue; }
        if (s[i] === "(") { nilai(); continue; }
        i++;
      }
      return { t: "dict" };
    }
    if (c === "<") {
      let j = s.indexOf(">", i); if (j < 0) j = n;
      let h = s.slice(i + 1, j).replace(/[^0-9a-fA-F]/g, ""); if (h.length % 2) h += "0";
      let v = ""; for (let k = 0; k < h.length; k += 2) v += String.fromCharCode(parseInt(h.substr(k, 2), 16));
      i = Math.min(n, j + 1);
      return { t: "str", v };
    }
    if (c === "[") {
      i++; const items = [];
      for (;;) { lewati(); if (i >= n) break; if (s[i] === "]") { i++; break; } const v = nilai(); if (v) items.push(v); }
      return { t: "arr", items };
    }
    if (c === "/") {
      let j = i + 1; while (j < n && !isWs(s.charCodeAt(j)) && !isDelim(s.charCodeAt(j))) j++;
      const v = s.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
      i = j; return { t: "name", v };
    }
    let j = i; while (j < n && !isWs(s.charCodeAt(j)) && !isDelim(s.charCodeAt(j))) j++;
    if (j === i) { i++; return null; } // pembatas nyasar
    const w = s.slice(i, j); i = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) return { t: "num", v: parseFloat(w) };
    if (w === "true" || w === "false" || w === "null") return { t: "lit", v: w };
    return { t: "kw", v: w };
  };
  let args = [], mulai = -1;
  for (;;) {
    lewati(); if (i >= n) break;
    const st = i, tok = nilai();
    if (!tok) continue;
    if (tok.t !== "kw") { if (mulai < 0) mulai = st; args.push(tok); continue; }
    const op = { op: tok.v, args, start: mulai < 0 ? st : mulai, end: i };
    if (tok.v === "BI") {
      // gambar sebaris: kamus sampai ID, lalu data biner sampai EI yang diapit spasi
      const ID = /\sID[\s]/g; ID.lastIndex = i - 1; const m = ID.exec(s);
      const data = m ? m.index + 4 : n, EI = /[\s]EI(?=[\s]|$)/g; EI.lastIndex = data;
      const e = EI.exec(s); i = e ? e.index + 3 : n; op.end = i;
    }
    ops.push(op); args = []; mulai = -1;
  }
  return ops;
}

// ---------- font: lebar huruf seperti pembaca PDF ----------
const nm = o => { try { return o && !o.isNull() && o.isName() ? o.asName() : ""; } catch { return ""; } };
const nu = (o, d = 0) => { try { return o && !o.isNull() && o.isNumber() ? o.asNumber() : d; } catch { return d; } };
const BASE14 = { Arial: "Helvetica", "Arial,Bold": "Helvetica-Bold", "Arial,Italic": "Helvetica-Oblique", "Arial,BoldItalic": "Helvetica-BoldOblique", TimesNewRoman: "Times-Roman", "TimesNewRoman,Bold": "Times-Bold", "TimesNewRoman,Italic": "Times-Italic", "TimesNewRoman,BoldItalic": "Times-BoldItalic", CourierNew: "Courier", "CourierNew,Bold": "Courier-Bold" };
const fontBawaan = new Map();
function fontStandar(nama) {
  const n = BASE14[nama] || nama;
  if (!fontBawaan.has(n)) { let f = null; try { f = new mupdf.Font(/^(Helvetica|Times|Courier|Symbol|ZapfDingbats)/.test(n) ? n : "Helvetica"); } catch {} fontBawaan.set(n, f); }
  return fontBawaan.get(n);
}
function ruangKode(teksCmap) {
  const daftar = [];
  for (const m of teksCmap.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) {
    for (const p of m[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const len = p[1].length / 2, lo = [], hi = [];
      for (let k = 0; k < len; k++) { lo.push(parseInt(p[1].substr(k * 2, 2), 16)); hi.push(parseInt(p[2].substr(k * 2, 2), 16)); }
      daftar.push({ len, lo, hi });
    }
  }
  return daftar.length ? daftar.sort((a, b) => a.len - b.len) : null;
}
function infoFont(fo) {
  const info = { cid: false, asc: 0.8, desc: -0.2, lebar: () => 0.5, pecah: null };
  if (!fo || fo.isNull()) return info;
  const sub = nm(fo.get("Subtype"));
  const pakaiDeskriptor = d => {
    if (!d || d.isNull()) return;
    const a = nu(d.get("Ascent")), b = nu(d.get("Descent"));
    if (a > 0) info.asc = Math.min(1.2, a / 1000); if (b < 0) info.desc = Math.max(-0.6, b / 1000);
  };
  if (sub === "Type0") {
    info.cid = true;
    const enc = fo.get("Encoding");
    let ruang = null; try { if (enc && enc.isStream()) ruang = ruangKode(keString(enc.readStream().asUint8Array())); } catch {}
    info.pecah = ruang;
    const df = fo.get("DescendantFonts"), d0 = df && !df.isNull() ? df.get(0) : null;
    let DW = 1000; const W = new Map();
    if (d0 && !d0.isNull()) {
      DW = nu(d0.get("DW"), 1000);
      const w = d0.get("W");
      if (w && !w.isNull() && w.isArray()) {
        for (let k = 0; k < w.length;) {
          const a = nu(w.get(k)), b = w.get(k + 1);
          if (b && !b.isNull() && b.isArray()) { for (let m = 0; m < b.length; m++) W.set(a + m, nu(b.get(m))); k += 2; }
          else { const z = nu(b), lw = nu(w.get(k + 2)); for (let c = a; c <= z && c - a < 65536; c++) W.set(c, lw); k += 3; }
        }
      }
      pakaiDeskriptor(d0.get("FontDescriptor"));
    }
    info.lebar = kode => { let c = 0; for (let k = 0; k < kode.length; k++) c = c * 256 + kode.charCodeAt(k); return (W.has(c) ? W.get(c) : DW) / 1000; };
    return info;
  }
  const fc = nu(fo.get("FirstChar")), wd = fo.get("Widths"), desk = fo.get("FontDescriptor");
  pakaiDeskriptor(desk);
  const hilang = desk && !desk.isNull() ? nu(desk.get("MissingWidth")) : 0;
  let skala = 1 / 1000;
  if (sub === "Type3") {
    const m = fo.get("FontMatrix"); skala = m && !m.isNull() ? nu(m.get(0), 0.001) : 0.001;
    const bb = fo.get("FontBBox"), sy = m && !m.isNull() ? nu(m.get(3), 0.001) : 0.001;
    if (bb && !bb.isNull()) { const t = nu(bb.get(3)) * sy, b = nu(bb.get(1)) * sy; if (t > 0) info.asc = Math.min(1.5, t); if (b < 0) info.desc = Math.max(-0.8, b); }
  }
  if (wd && !wd.isNull() && wd.isArray()) {
    const lebar = []; for (let k = 0; k < wd.length; k++) lebar.push(nu(wd.get(k)));
    info.lebar = kode => { const c = kode.charCodeAt(0) - fc; return (c >= 0 && c < lebar.length ? lebar[c] : hilang) * skala; };
  } else {
    // font standar tanpa /Widths: metrik bawaan (sama dengan pembaca PDF lain)
    const f = fontStandar(nm(fo.get("BaseFont")).replace(/^[A-Z]{6}\+/, ""));
    if (f) info.lebar = kode => { const g = f.encodeCharacter(kode.charCodeAt(0)); return g ? f.advanceGlyph(g, 0) : 0.5; };
  }
  return info;
}
// pecah string menjadi kode huruf (font sederhana 1 byte, Type0 menurut codespace; tanpa codespace 2 byte)
function pecahKode(info, v) {
  if (!info.cid) return [...v];
  const hasil = [], r = info.pecah;
  for (let p = 0; p < v.length;) {
    let len = 0;
    if (r) for (const x of r) {
      if (p + x.len > v.length) continue;
      let cocok = true; for (let k = 0; k < x.len; k++) { const b = v.charCodeAt(p + k); if (b < x.lo[k] || b > x.hi[k]) { cocok = false; break; } }
      if (cocok) { len = x.len; break; }
    }
    if (!len) len = Math.min(2, v.length - p);
    hasil.push(v.substr(p, len)); p += len;
  }
  return hasil;
}

// ---------- pembaca halaman ----------
const OP_WARNA = new Set(["cs", "CS", "sc", "scn", "SC", "SCN", "g", "G", "rg", "RG", "k", "K"]);
const OP_STATUS = new Set(["cm", "w", "J", "j", "M", "d", "ri", "i", "gs", "Tc", "Tw", "Tz", "TL", "Tf", "Tr", "Ts", ...OP_WARNA]);
const OP_JALUR = new Set(["m", "l", "c", "v", "y", "h", "re"]);
const OP_LUKIS = new Set(["S", "s", "f", "F", "f*", "B", "B*", "b", "b*", "n"]);
const OP_TEKS = new Set(["Tj", "TJ", "'", '"']);
const statusAwal = () => ({ ctm: I.slice(), fillCS: null, fill: null, strokeCS: null, stroke: null, w: null, lw: 1, J: null, j: null, M: null, d: null, ri: null, i: null, gs: [], Tf: null, font: null, size: 0, Tc: 0, Tw: 0, Tz: 100, TL: 0, Ts: 0, Tr: 0 });
const salinStatus = g => ({ ...g, ctm: g.ctm.slice(), gs: g.gs.slice() });

// model halaman: { s, ops, unit, blok, kotor, T, Tinv }
// unit = { jenis: garis|teks|gambar, bbox (koordinat tampilan MuPDF), urut (posisi di isi), blok (indeks kelompok GarudaPilih terdalam atau -1), ... }
export function bacaHalaman(page) {
  const obj = page.getObject();
  const c = obj.get("Contents");
  let s = "";
  if (c && !c.isNull()) {
    if (c.isArray()) { const bag = []; for (let k = 0; k < c.length; k++) { const x = c.get(k); if (x && !x.isNull() && x.isStream()) bag.push(keString(x.readStream().asUint8Array())); } s = bag.join("\n"); }
    else if (c.isStream()) s = keString(c.readStream().asUint8Array());
  }
  const res = obj.getInheritable("Resources");
  const kamus = nama => { try { return res && !res.isNull() ? res.get(nama) : null; } catch { return null; } };
  const fonts = kamus("Font"), xobj = kamus("XObject");
  const cacheFont = new Map();
  const ambilFont = n => { if (!cacheFont.has(n)) cacheFont.set(n, infoFont(fonts && !fonts.isNull() ? fonts.get(n) : null)); return cacheFont.get(n); };
  const T = page.getTransform(), Tinv = balik(T) || I.slice();
  const keTampil = b => kotakMatriks(T, b);

  const ops = urai(s);
  const unit = [], jalur = [], teksOp = [], blok = [];
  let g = statusAwal(); const tumpuk = [];
  let kotor = false, BT = false, Tm = I.slice(), Tlm = I.slice();
  let sub = [], klip = false; const mc = []; // tumpukan marked content: { blok (indeks kelompok GarudaPilih | -1), bdc (indeks op BDC | -1) }
  const blokSekarang = () => { for (let k = mc.length - 1; k >= 0; k--) if (mc[k].blok >= 0) return mc[k].blok; return -1; };
  const bdcSekarang = () => { for (let k = mc.length - 1; k >= 0; k--) if (mc[k].bdc >= 0) return mc[k].bdc; return -1; };
  const raw = o => s.slice(o.start, o.end);
  const num = (o, k) => o.args[k] && o.args[k].t === "num" ? o.args[k].v : 0;
  for (let oi = 0; oi < ops.length; oi++) {
    const o = ops[oi], op = o.op;
    if (OP_STATUS.has(op) && !tumpuk.length) kotor = true;
    switch (op) {
      case "q": tumpuk.push(salinStatus(g)); break;
      case "Q": if (tumpuk.length) g = tumpuk.pop(); break;
      case "cm": if (o.args.length >= 6) g.ctm = kali(o.args.slice(0, 6).map(a => a.v || 0), g.ctm); break;
      case "w": g.w = raw(o); g.lw = num(o, 0); break;
      case "J": case "j": case "M": case "d": case "ri": case "i": g[op] = raw(o); break;
      case "gs": g.gs.push(raw(o)); break;
      case "cs": g.fillCS = raw(o); g.fill = null; break;
      case "CS": g.strokeCS = raw(o); g.stroke = null; break;
      case "sc": case "scn": g.fill = raw(o); break;
      case "SC": case "SCN": g.stroke = raw(o); break;
      case "g": case "rg": case "k": g.fillCS = null; g.fill = raw(o); break;
      case "G": case "RG": case "K": g.strokeCS = null; g.stroke = raw(o); break;
      case "Tc": g.Tc = num(o, 0); break;
      case "Tw": g.Tw = num(o, 0); break;
      case "Tz": g.Tz = num(o, 0); break;
      case "TL": g.TL = num(o, 0); break;
      case "Ts": g.Ts = num(o, 0); break;
      case "Tr": g.Tr = num(o, 0); break;
      case "Tf": g.Tf = o.args[0] && o.args[0].t === "name" ? `/${o.args[0].v}` : null; g.font = o.args[0] ? o.args[0].v : null; g.size = num(o, 1); break;
      case "BT": BT = true; Tm = I.slice(); Tlm = I.slice(); break;
      case "ET": BT = false; break;
      case "Td": Tlm = kali([1, 0, 0, 1, num(o, 0), num(o, 1)], Tlm); Tm = Tlm.slice(); break;
      case "TD": g.TL = -num(o, 1); Tlm = kali([1, 0, 0, 1, num(o, 0), num(o, 1)], Tlm); Tm = Tlm.slice(); break;
      case "Tm": if (o.args.length >= 6) { Tlm = o.args.slice(0, 6).map(a => a.v || 0); Tm = Tlm.slice(); } break;
      case "T*": Tlm = kali([1, 0, 0, 1, 0, -g.TL], Tlm); Tm = Tlm.slice(); break;
      case "BMC": case "BDC": {
        const nama = o.args[0] && o.args[0].t === "name" ? o.args[0].v : "";
        if (op === "BMC" && nama === TANDA) { blok.push({ bmc: oi, emc: -1, induk: blokSekarang() }); mc.push({ blok: blok.length - 1, bdc: -1 }); }
        else mc.push({ blok: -1, bdc: op === "BDC" ? oi : -1 });
        break;
      }
      case "EMC": { const b = mc.pop(); if (b && b.blok >= 0) blok[b.blok].emc = oi; break; }
      case "W": case "W*": klip = true; break;
      default: break;
    }
    if (OP_JALUR.has(op)) {
      if (op === "m" || op === "re" || !sub.length) sub.push({ start: o.start, end: o.end, pts: [], ops: [] });
      const sp = sub[sub.length - 1]; sp.end = o.end; sp.ops.push(op);
      const a = o.args.map(x => x.v || 0);
      if (op === "re") sp.pts.push([a[0], a[1]], [a[0] + a[2], a[1]], [a[0], a[1] + a[3]], [a[0] + a[2], a[1] + a[3]]);
      else for (let k = 0; k + 1 < a.length; k += 2) sp.pts.push([a[k], a[k + 1]]);
      continue;
    }
    if (OP_LUKIS.has(op)) {
      if (sub.length && op !== "n" && !klip) {
        const stroke = /^[SsBb]/.test(op), fill = op !== "S" && op !== "s";
        const sk = Math.sqrt(Math.abs(g.ctm[0] * g.ctm[3] - g.ctm[1] * g.ctm[2])) || 1, pad = stroke ? Math.max(0.5, g.lw * sk) / 2 : 0;
        const kotakSub = sub.map(sp => { const b = kotakTitik(sp.pts.map(p => titik(g.ctm, p[0], p[1]))); return [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad]; });
        const j = { opIdx: oi, cat: op, sub, g: salinStatus(g), blok: blokSekarang() };
        jalur.push(j);
        // bidang terisi yang segmen-segmennya bertumpuk (lubang huruf, cincin) = satu benda
        let satu = false;
        if (fill && sub.length > 1) for (let a = 0; a < kotakSub.length && !satu; a++) for (let b = a + 1; b < kotakSub.length; b++) { const p = kotakSub[a], q = kotakSub[b]; if (Math.min(p[2], q[2]) > Math.max(p[0], q[0]) + 0.01 && Math.min(p[3], q[3]) > Math.max(p[1], q[1]) + 0.01) { satu = true; break; } }
        const kelompok = satu ? [[...sub.keys()]] : sub.map((_, k) => [k]);
        for (const kk of kelompok) {
          let b = null; for (const k of kk) b = gabung(b, kotakSub[k]);
          unit.push({ jenis: "garis", jalur: j, subIdx: kk, bbox: keTampil(b), urut: sub[kk[0]].start, blok: j.blok });
        }
      }
      sub = []; klip = false;
      continue;
    }
    if (OP_TEKS.has(op) && BT) {
      if (op === "'" || op === '"') {
        if (op === '"') { g.Tw = num(o, 0); g.Tc = num(o, 1); }
        Tlm = kali([1, 0, 0, 1, 0, -g.TL], Tlm); Tm = Tlm.slice();
      }
      const info = ambilFont(g.font), Tfs = g.size, Th = g.Tz / 100;
      const arg = op === "TJ" ? (o.args[0] && o.args[0].t === "arr" ? o.args[0].items : []) : [o.args[op === '"' ? 2 : 0]].filter(Boolean);
      const t = { opIdx: oi, cat: op, Tm0: Tm.slice(), g: salinStatus(g), el: [], blok: blokSekarang(), bdc: bdcSekarang(), aw: op === '"' ? num(o, 0) : 0, ac: op === '"' ? num(o, 1) : 0 };
      const tampak = g.Tr !== 3 && g.Tr !== 7 && Tfs !== 0 && Th !== 0;
      const Trm0 = [Tfs * Th, 0, 0, Tfs, 0, g.Ts];
      for (const a of arg) {
        if (a.t === "num") { const tx = -a.v / 1000 * Tfs * Th; t.el.push({ n: a.v, tx }); Tm = kali([1, 0, 0, 1, tx, 0], Tm); continue; }
        if (a.t !== "str") continue;
        for (const kode of pecahKode(info, a.v)) {
          const w0 = info.lebar(kode), spasi = kode.length === 1 && kode === " ";
          const tx = (w0 * Tfs + g.Tc + (spasi ? g.Tw : 0)) * Th;
          const e = { kode, tx };
          if (tampak) {
            const m = kali(kali(Trm0, Tm), g.ctm);
            const b = kotakMatriks(m, [0, info.desc, Math.max(w0, 0.05), info.asc]);
            e.u = unit.length;
            unit.push({ jenis: "teks", t: teksOp.length, el: t.el.length, bbox: keTampil(b), urut: o.start, blok: t.blok });
          }
          t.el.push(e);
          Tm = kali([1, 0, 0, 1, tx, 0], Tm);
        }
      }
      teksOp.push(t);
      continue;
    }
    if (op === "Do" || op === "BI") {
      let bb = [0, 0, 1, 1], jenis = "gambar";
      if (op === "Do") {
        const n = o.args[0] && o.args[0].v; const x = xobj && !xobj.isNull() && n ? xobj.get(n) : null;
        if (!x || x.isNull()) continue;
        if (nm(x.get("Subtype")) === "Form") {
          jenis = "bentuk";
          const b = x.get("BBox"); if (b && !b.isNull()) bb = [0, 1, 2, 3].map(k => nu(b.get(k)));
          const mx = x.get("Matrix"); const M = mx && !mx.isNull() ? [0, 1, 2, 3, 4, 5].map(k => nu(mx.get(k))) : I;
          bb = kotakMatriks(M, [Math.min(bb[0], bb[2]), Math.min(bb[1], bb[3]), Math.max(bb[0], bb[2]), Math.max(bb[1], bb[3])]);
        }
      }
      unit.push({ jenis, opIdx: oi, g: salinStatus(g), bbox: keTampil(kotakMatriks(g.ctm, bb)), urut: o.start, blok: blokSekarang() });
    }
  }
  if (tumpuk.length || BT) kotor = true;
  return { s, ops, unit, jalur, teksOp, blok, kotor, T, Tinv };
}

// ---------- pilih ----------
const luas = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const TIPIS = 4;    // pt: garis = bidang/garis yang salah satu sisinya setipis ini
const SAMBUNG = 6;  // pt: potongan garis menempel ke garis tegak lurus terdekat sejauh ini (tidak menyisakan ujung kecil)
// garis tipis yang bisa dipotong: satu `re` terisi, atau satu segmen m-l yang di-stroke, tegak/mendatar di layar
function bentukPotong(model, u) {
  if (u.jenis !== "garis" || u.subIdx.length !== 1) return null;
  const j = u.jalur, sp = j.sub[u.subIdx[0]], M = kali(j.g.ctm, model.T);
  const lurus = (Math.abs(M[1]) < 1e-9 && Math.abs(M[2]) < 1e-9) || (Math.abs(M[0]) < 1e-9 && Math.abs(M[3]) < 1e-9);
  if (!lurus) return null;
  const b = u.bbox; if (Math.min(b[2] - b[0], b[3] - b[1]) > TIPIS) return null;
  const isi = j.cat !== "S" && j.cat !== "s", gores = /^[SsBb]/.test(j.cat);
  if (sp.ops.length === 1 && sp.ops[0] === "re" && isi && !gores) return { jenis: "re", M, r: kotakTitik(sp.pts.map(p => titik(M, p[0], p[1]))) };
  if (sp.ops.length === 2 && sp.ops[0] === "m" && sp.ops[1] === "l" && (j.cat === "S") && sp.pts.length === 2) {
    const a = titik(M, ...sp.pts[0]), c = titik(M, ...sp.pts[1]);
    if (Math.abs(a[0] - c[0]) < 0.01 || Math.abs(a[1] - c[1]) < 0.01) return { jenis: "seg", M, a, c, r: b };
  }
  return null;
}
function garisTipis(model) {
  if (!model._tipis) {
    const v = [], h = [];
    for (const u of model.unit) if (u.jenis === "garis") { const b = u.bbox, w = b[2] - b[0], t = b[3] - b[1]; if (Math.min(w, t) <= TIPIS) (t > w ? v : h).push(b); }
    model._tipis = { v, h };
  }
  return model._tipis;
}
// batas potong untuk benda dengan rentang tegak lurus [p0,p1]: tepi area menempel ke garis tegak lurus terdekat;
// garis di luar area tetap utuh (dipotong di sisi luarnya), garis di dalam area ikut terpotong
function tepiPotong(nilai, kiri, daftar, sb, p0, p1) {
  let terbaik = null;
  for (const b of daftar) {
    const c = sb === "x" ? (b[0] + b[2]) / 2 : (b[1] + b[3]) / 2, q0 = sb === "x" ? b[1] : b[0], q1 = sb === "x" ? b[3] : b[2];
    if (q1 < p0 - 1 || q0 > p1 + 1) continue;
    const d = Math.abs(c - nilai); if (d > SAMBUNG || (terbaik && d >= terbaik.d)) continue;
    const lo = sb === "x" ? b[0] : b[1], hi = sb === "x" ? b[2] : b[3];
    terbaik = { d, b, v: kiri ? (c < nilai ? hi : lo) : (c > nilai ? lo : hi) };
  }
  return terbaik || { v: nilai, b: null };
}
function potongBentuk(model, u, r) {
  const f = bentukPotong(model, u); if (!f) return null;
  const { v, h } = garisTipis(model), R = f.r;
  const mendatar = (R[2] - R[0]) >= (R[3] - R[1]);
  // garis mendatar dipotong di tepi kiri/kanan area (menempel ke garis tegak); garis tegak di tepi atas/bawah
  const t0 = mendatar ? tepiPotong(r[0], true, v, "x", R[1], R[3]) : tepiPotong(r[1], true, h, "y", R[0], R[2]);
  const t1 = mendatar ? tepiPotong(r[2], false, v, "x", R[1], R[3]) : tepiPotong(r[3], false, h, "y", R[0], R[2]);
  // kedua tepi menempel ke garis tegak lurus yang sama = area hanya membungkus garis itu: garis yang melintasinya tidak ikut
  // terpotong (menghapus pembatas kolom tidak boleh meninggalkan celah kecil di garis-garis mendatar)
  if (t0.b && t0.b === t1.b) return null;
  const C = mendatar ? [t0.v, r[1], t1.v, r[3]] : [r[0], t0.v, r[2], t1.v];
  // garis dianggap di dalam area bila garis tengahnya di dalam rentang tegak lurus area
  const tengah = mendatar ? (R[1] + R[3]) / 2 : (R[0] + R[2]) / 2;
  if (mendatar ? (tengah < C[1] || tengah > C[3]) : (tengah < C[0] || tengah > C[2])) return null;
  const a0 = mendatar ? R[0] : R[1], a1 = mendatar ? R[2] : R[3], c0 = Math.max(a0, mendatar ? C[0] : C[1]), c1 = Math.min(a1, mendatar ? C[2] : C[3]);
  if (c1 - c0 < 1) return null; // potongan lebih pendek dari 1 pt (sambungan garis) bukan yang dimaksud
  const potong = (s0, s1) => mendatar ? [s0, R[1], s1, R[3]] : [R[0], s0, R[2], s1];
  const sisa = [];
  if (c0 - a0 > 0.05) sisa.push(potong(a0, c0));
  if (a1 - c1 > 0.05) sisa.push(potong(c1, a1));
  return { f, mendatar, sisa, dalam: potong(c0, c1), utuh: !sisa.length };
}
// spec: { rect } = area; { titik, tol } = klik satu garis; { blok } = kelompok hasil pindah terakhir.
// Area: teks per huruf (tengah huruf di dalam area); garis tipis tegak/mendatar DIPOTONG tepat di batas area (bagian di luar
// tetap di tempat, mis. garis tabel yang memanjang melewati sel lebih); bidang, gambar & garis lain bila separuhnya di dalam.
export function pilihUnit(model, spec) {
  if (spec.blok) return pilihBlokAkhir(model);
  if (spec.titik) {
    const [x, y] = spec.titik, tol = Math.max(1, spec.tol || 3);
    let terbaik = null;
    for (const u of model.unit) {
      if (u.jenis !== "garis") continue;
      const b = u.bbox; if (Math.min(b[2] - b[0], b[3] - b[1]) > TIPIS) continue;
      if (x < b[0] - tol || x > b[2] + tol || y < b[1] - tol || y > b[3] + tol) continue;
      const d = Math.abs(x - (b[0] + b[2]) / 2) * (b[2] - b[0] < b[3] - b[1] ? 1 : 0) + Math.abs(y - (b[1] + b[3]) / 2) * (b[2] - b[0] < b[3] - b[1] ? 0 : 1);
      if (!terbaik || d < terbaik.d) terbaik = { d, u };
    }
    return terbaik ? [terbaik.u] : [];
  }
  const rect = spec.rect;
  const r = [Math.min(rect[0], rect[2]), Math.min(rect[1], rect[3]), Math.max(rect[0], rect[2]), Math.max(rect[1], rect[3])];
  const hasil = [];
  for (const u of model.unit) {
    const b = u.bbox;
    if (u.jenis === "teks") { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) hasil.push(u); continue; }
    if (bentukPotong(model, u)) {
      const p = potongBentuk(model, u, r);
      if (p) hasil.push(p.utuh ? u : { ...u, bbox: p.dalam, potong: p });
      continue;
    }
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const bb = [Math.min(b[0], cx - 0.5), Math.min(b[1], cy - 0.5), Math.max(b[2], cx + 0.5), Math.max(b[3], cy + 0.5)];
    const ir = [Math.max(bb[0], r[0]), Math.max(bb[1], r[1]), Math.min(bb[2], r[2]), Math.min(bb[3], r[3])];
    if (luas(ir) >= 0.5 * luas(bb)) hasil.push(u);
  }
  return hasil;
}
export const pilihArea = (model, rect) => pilihUnit(model, { rect });
// benda di kelompok GarudaPilih terakhir (hasil pindah terakhir)
export function pilihBlokAkhir(model) {
  const b = model.blok.length - 1; if (b < 0) return [];
  const dalam = k => { for (let x = k; x >= 0; x = model.blok[x].induk) if (x === b) return true; return false; };
  return model.unit.filter(u => u.blok >= 0 && dalam(u.blok));
}
// kotak tampilan untuk pilihan: huruf berurutan dalam satu operator digabung jadi satu kotak
export function kotakPilihan(model, unit) {
  const kotak = [], jumlah = { teks: 0, garis: 0, gambar: 0 };
  let bbox = null, run = null;
  for (const u of unit) {
    bbox = gabung(bbox, u.bbox);
    if (u.jenis === "teks") {
      if (run && run.t === u.t && run.el + 1 >= u.el - 2) { run.b = gabung(run.b, u.bbox); run.el = u.el; continue; }
      if (run) kotak.push(run.b);
      run = { t: u.t, el: u.el, b: u.bbox.slice() }; jumlah.teks++;
      continue;
    }
    if (run) { kotak.push(run.b); run = null; }
    kotak.push(u.bbox.slice()); jumlah[u.jenis === "garis" ? "garis" : "gambar"]++;
  }
  if (run) kotak.push(run.b);
  return { kotak, bbox, jumlah, n: unit.length };
}

// ---------- tulis ----------
function teksStatus(g, teks) {
  let o = g.gs.join(" ");
  o += ` ${g.fillCS ? g.fillCS + " " : ""}${g.fill || (g.fillCS ? "" : "0 g")} ${g.strokeCS ? g.strokeCS + " " : ""}${g.stroke || (g.strokeCS ? "" : "0 G")}`;
  o += ` ${g.w || "1 w"} ${g.J || "0 J"} ${g.j || "0 j"} ${g.M || "10 M"} ${g.d || "[] 0 d"}${g.ri ? " " + g.ri : ""}${g.i ? " " + g.i : ""}`;
  if (teks) o += ` ${g.Tf} ${fm(g.size)} Tf ${fm(g.Tc)} Tc ${fm(g.Tw)} Tw ${fm(g.Tz)} Tz ${fm(g.Ts)} Ts ${fm(g.Tr)} Tr`;
  return o.replace(/\s+/g, " ").trim();
}
const cmTeks = m => m.map(fm).join(" ");
function terapkanSunting(s, sunting) {
  sunting.sort((a, b) => a.start - b.start);
  let hasil = "", pos = 0;
  for (const e of sunting) { if (e.start < pos) continue; hasil += s.slice(pos, e.start) + e.teks; pos = e.end; }
  return hasil + s.slice(pos);
}
function tulisIsi(pdf, page, s) {
  page.getObject().put("Contents", pdf.addStream(keBytes(s), null));
}
// A = matriks di koordinat tampilan (null = hapus). unit = hasil pilihArea dari model yang sama.
export function ubahPilihan(pdf, page, model, unit, A) {
  const { s, ops } = model, sunting = [], salinan = [];
  // garis per path
  const perJalur = new Map();
  for (const u of unit) if (u.jenis === "garis") { if (!perJalur.has(u.jalur)) perJalur.set(u.jalur, new Map()); for (const k of u.subIdx) perJalur.get(u.jalur).set(k, u.potong || null); }
  // potongan garis (koordinat tampilan) -> operator jalur di koordinat isi halaman
  const keJalur = (p, kotak) => {
    const Mi = balik(p.f.M); if (!Mi) return "";
    if (p.f.jenis === "re") { const b = kotakMatriks(Mi, kotak); return `${fm(b[0])} ${fm(b[1])} ${fm(b[2] - b[0])} ${fm(b[3] - b[1])} re`; }
    const y = (kotak[1] + kotak[3]) / 2, x = (kotak[0] + kotak[2]) / 2;
    const [a, c] = p.mendatar ? [[kotak[0], y], [kotak[2], y]] : [[x, kotak[1]], [x, kotak[3]]];
    const A0 = titik(Mi, a[0], a[1]), C0 = titik(Mi, c[0], c[1]);
    return `${fm(A0[0])} ${fm(A0[1])} m ${fm(C0[0])} ${fm(C0[1])} l`;
  };
  for (const [j, peta] of perJalur) {
    const op = ops[j.opIdx];
    const semuaUtuh = peta.size === j.sub.length && [...peta.values()].every(p => !p);
    if (semuaUtuh) sunting.push({ start: j.sub[0].start, end: op.end, teks: " " });
    else for (const [k, p] of peta) sunting.push({ start: j.sub[k].start, end: j.sub[k].end, teks: p ? " " + p.sisa.map(x => keJalur(p, x)).join(" ") + " " : " " });
    if (A) {
      const isi = [...peta.keys()].sort((a, b) => a - b).map(k => peta.get(k) ? keJalur(peta.get(k), peta.get(k).dalam) : s.slice(j.sub[k].start, j.sub[k].end)).join("\n");
      salinan.push({ urut: j.sub[0].start, teks: `q ${cmTeks(j.g.ctm)} cm ${teksStatus(j.g, false)}\n${isi}\n${j.cat} Q` });
    }
  }
  // teks per operator
  const perTeks = new Map(), bdcLepas = new Set();
  for (const u of unit) if (u.jenis === "teks") { if (!perTeks.has(u.t)) perTeks.set(u.t, new Set()); perTeks.get(u.t).add(u.el); }
  for (const [ti, set] of perTeks) {
    const t = model.teksOp[ti], op = ops[t.opIdx], g = t.g, Tfs = g.size, Th = g.Tz / 100;
    // sisa operator: huruf terpilih diganti geseran seukuran (huruf sesudahnya tetap di tempat)
    const bagian = []; let str = "";
    const tutup = () => { if (str) { bagian.push(hexKode(str)); str = ""; } };
    for (const [k, e] of t.el.entries()) {
      if (e.n != null) { tutup(); bagian.push(fm(e.n)); continue; }
      if (set.has(k)) { tutup(); bagian.push(fm(-e.tx * 1000 / (Tfs * Th))); }
      else str += e.kode;
    }
    tutup();
    const awalan = t.cat === '"' ? `${fm(t.aw)} Tw ${fm(t.ac)} Tc T* ` : t.cat === "'" ? "T* " : "";
    sunting.push({ start: op.start, end: op.end, teks: `${awalan}[${bagian.join(" ")}] TJ` });
    // penanda struktur (MCID/ActualText) di sekitar teks yang dicabut dilepas: tanpa itu pembaca PDF memunculkan lagi
    // teks lengkapnya dari pohon struktur, sebagai huruf hantu di tempat lama (mis. PDF hasil PowerPoint/Word bertag)
    if (t.bdc >= 0 && !bdcLepas.has(t.bdc)) {
      bdcLepas.add(t.bdc);
      const b = ops[t.bdc], tag = b.args[0] && b.args[0].t === "name" ? b.args[0].v : "Span";
      sunting.push({ start: b.start, end: b.end, teks: `/${tag.replace(/[^A-Za-z0-9_.-]/g, "")} BMC` });
    }
    if (!A) continue;
    // salinan: tiap deretan huruf terpilih yang berurutan (geseran TJ di antaranya ikut)
    const idx = [...set].sort((a, b) => a - b);
    let x = 0, k = 0;
    const offset = []; for (const e of t.el) { offset.push(x); x += e.tx; }
    while (k < idx.length) {
      let akhir = k; while (akhir + 1 < idx.length && t.el.slice(idx[akhir] + 1, idx[akhir + 1]).every(e => e.n != null)) akhir++;
      const a = idx[k], b = idx[akhir];
      const isi = []; let st = "";
      for (let m = a; m <= b; m++) { const e = t.el[m]; if (e.n != null) { if (st) { isi.push(hexKode(st)); st = ""; } isi.push(fm(e.n)); } else st += e.kode; }
      if (st) isi.push(hexKode(st));
      const TmRun = kali([1, 0, 0, 1, offset[a], 0], t.Tm0);
      if (g.Tf) salinan.push({ urut: op.start + a / 1e6, teks: `q ${cmTeks(g.ctm)} cm ${teksStatus(g, true)} BT ${cmTeks(TmRun)} Tm [${isi.join(" ")}] TJ ET Q` });
      k = akhir + 1;
    }
  }
  // gambar & Form XObject
  for (const u of unit) if (u.jenis === "gambar" || u.jenis === "bentuk") {
    const op = ops[u.opIdx];
    sunting.push({ start: op.start, end: op.end, teks: " " });
    if (A) salinan.push({ urut: op.start, teks: `q ${cmTeks(u.g.ctm)} cm ${teksStatus(u.g, false)}\n${s.slice(op.start, op.end)}\nQ` });
  }
  let baru = terapkanSunting(s, sunting);
  if (A) {
    if (model.kotor) baru = "q\n" + baru + "\nQ";
    const U = kali(kali(model.T, A), model.Tinv);
    salinan.sort((a, b) => a.urut - b.urut);
    baru += `\n/${TANDA} BMC q ${cmTeks(U)} cm\n${salinan.map(x => x.teks).join("\n")}\nQ EMC\n`;
  }
  tulisIsi(pdf, page, baru);
}
// pindah/ubah ukuran kelompok terakhir (cukup ganti matriksnya) atau hapus seluruh kelompok
export function ubahBlokAkhir(pdf, page, model, A) {
  const b = model.blok[model.blok.length - 1];
  if (!b || b.emc < 0) throw new Error("Pilihan sudah tidak ada");
  const { s, ops } = model, bmc = ops[b.bmc], emc = ops[b.emc];
  if (!A) { tulisIsi(pdf, page, s.slice(0, bmc.start) + s.slice(emc.end)); return; }
  const cm = ops[b.bmc + 2];
  if (!ops[b.bmc + 1] || ops[b.bmc + 1].op !== "q" || !cm || cm.op !== "cm" || cm.args.length < 6) throw new Error("Pilihan sudah tidak ada");
  const lama = cm.args.slice(0, 6).map(a => a.v || 0);
  const U = kali(lama, kali(kali(model.T, A), model.Tinv));
  tulisIsi(pdf, page, s.slice(0, cm.start) + `${cmTeks(U)} cm` + s.slice(cm.end));
}
// matriks tampilan yang membawa kotak `dari` ke kotak `ke`
export function matriksKotak(dari, ke) {
  const w0 = dari[2] - dari[0], h0 = dari[3] - dari[1], w1 = ke[2] - ke[0], h1 = ke[3] - ke[1];
  const sx = w0 > 0.01 ? w1 / w0 : 1, sy = h0 > 0.01 ? h1 / h0 : 1;
  return [sx, 0, 0, sy, ke[0] - dari[0] * sx, ke[1] - dari[1] * sy];
}
