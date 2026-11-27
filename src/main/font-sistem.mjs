// Cari font Windows yang sama dengan font di PDF (mis. "MUFUZY+Arial-BoldMT" -> C:\Windows\Fonts\arialbd.ttf),
// agar teks yang diedit ditulis ulang dengan font aslinya, bukan pengganti Helvetica/Times.
// Indeks dibangun sekali per proses dengan membaca tabel "name" tiap berkas font (hanya beberapa KB per berkas).
import { openSync, readSync, closeSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const norm = s => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

function baca(fd, pos, n) { const b = Buffer.alloc(n); const k = readSync(fd, b, 0, n, pos); return b.subarray(0, k); }

// tabel name satu font (offset = awal tabel font di berkas; 0 untuk ttf/otf, offset dari header untuk ttc)
function bacaNama(fd, offset) {
  const kepala = baca(fd, offset, 12); if (kepala.length < 12) return null;
  const n = kepala.readUInt16BE(4);
  const tabel = baca(fd, offset + 12, n * 16);
  let nameOff = -1, nameLen = 0, os2Off = -1;
  for (let k = 0; k < n; k++) {
    const tag = tabel.toString("latin1", k * 16, k * 16 + 4);
    if (tag === "name") { nameOff = tabel.readUInt32BE(k * 16 + 8); nameLen = tabel.readUInt32BE(k * 16 + 12); }
    if (tag === "OS/2") os2Off = tabel.readUInt32BE(k * 16 + 8);
  }
  if (nameOff < 0) return null;
  const t = baca(fd, nameOff, Math.min(nameLen, 65536));
  const jml = t.readUInt16BE(2), strOff = t.readUInt16BE(4);
  const hasil = {}; // nameID -> teks (utamakan Windows Inggris)
  for (let k = 0; k < jml; k++) {
    const p = 6 + k * 12; if (p + 12 > t.length) break;
    const plat = t.readUInt16BE(p), lang = t.readUInt16BE(p + 4), id = t.readUInt16BE(p + 6), len = t.readUInt16BE(p + 8), off = t.readUInt16BE(p + 10);
    if (![1, 2, 4, 6, 16, 17].includes(id)) continue;
    const s = strOff + off; if (s + len > t.length) continue;
    let teks;
    if (plat === 3 || plat === 0) { const b = Buffer.from(t.subarray(s, s + len)); b.swap16(); teks = b.toString("utf16le"); }
    else if (plat === 1) teks = t.toString("latin1", s, s + len);
    else continue;
    const skor = plat === 3 && lang === 0x409 ? 3 : plat === 3 ? 2 : 1;
    if (!hasil[id] || hasil[id].skor < skor) hasil[id] = { teks, skor };
  }
  let tebal = 400, miring = false;
  if (os2Off >= 0) { const o = baca(fd, os2Off, 64); if (o.length >= 64) { tebal = o.readUInt16BE(4); miring = !!(o.readUInt16BE(62) & 1); } }
  const g = id => hasil[id] ? hasil[id].teks : "";
  const gaya = (g(17) || g(2)).toLowerCase();
  return {
    ps: g(6), keluarga: g(16) || g(1), keluargaLama: g(1), gaya,
    bold: tebal >= 600 || /\bbold|black|heavy/.test(gaya) && !/semibold|demibold/.test(gaya), italic: miring || /italic|oblique/.test(gaya),
  };
}

let indeks = null;
export function indeksFont() {
  if (indeks) return indeks;
  indeks = [];
  const folder = [join(process.env.WINDIR || "C:\\Windows", "Fonts")];
  if (process.env.LOCALAPPDATA) folder.push(join(process.env.LOCALAPPDATA, "Microsoft", "Windows", "Fonts"));
  for (const dir of folder) {
    if (!existsSync(dir)) continue;
    let nama = []; try { nama = readdirSync(dir); } catch { continue; }
    for (const f of nama) {
      if (!/\.(ttf|otf|ttc)$/i.test(f)) continue;
      const file = join(dir, f);
      let fd; try { fd = openSync(file, "r"); } catch { continue; }
      try {
        const kepala = baca(fd, 0, 16);
        if (kepala.toString("latin1", 0, 4) === "ttcf") {
          const jml = Math.min(kepala.readUInt32BE(8), 32);
          const offs = baca(fd, 12, jml * 4);
          for (let k = 0; k < jml; k++) { const info = bacaNama(fd, offs.readUInt32BE(k * 4)); if (info) indeks.push({ file, sub: k, ...info }); }
        } else { const info = bacaNama(fd, 0); if (info) indeks.push({ file, sub: 0, ...info }); }
      } catch { /* berkas font rusak: lewati */ } finally { closeSync(fd); }
    }
  }
  return indeks;
}

// nama font PDF -> { dasar, bold, italic } ("ABCDEF+Arial-BoldMT" -> "Arial", bold)
export function uraiNamaFont(nama) {
  const bersih = (nama || "").replace(/^[A-Z]{6}\+/, "");
  const [dasar0, gaya0 = ""] = bersih.split(/[-,]/, 2);
  const dasar = dasar0.replace(/(PSMT|PS|MT)$/, "");
  const g = gaya0.toLowerCase();
  return { bersih, dasar, bold: /bold|black|heavy/.test(g) && !/semibold|demibold/.test(g), italic: /italic|oblique|it$/.test(g) };
}

// cari berkas font sistem; null bila tidak terpasang. info.bold/italic dari PDF dipakai bila nama tidak menyebut gaya.
export function cariFont(nama, info = {}) {
  if (!nama) return null;
  const daftar = indeksFont();
  const u = uraiNamaFont(nama);
  const ps = norm(u.bersih);
  const persis = daftar.find(f => norm(f.ps) === ps);
  if (persis) return persis;
  const bold = u.bold || !!info.bold, italic = u.italic || !!info.italic;
  const kel = norm(u.dasar);
  const calon = daftar.filter(f => norm(f.keluarga) === kel || norm(f.keluargaLama) === kel || norm(f.ps).replace(/(psmt|ps|mt)$/, "") === kel);
  if (!calon.length) return null;
  return calon.find(f => f.bold === bold && f.italic === italic && !/light|thin|narrow|condensed|semibold|black/.test(f.gaya))
    || calon.find(f => f.bold === bold && f.italic === italic) || null;
}
