import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
const ok = (n, c, i = "") => { console.log((c ? "OK  " : "GAGAL ") + n, i); if (!c) process.exitCode = 1; };
const MM = 72 / 25.4;
for (const [nama, a, b] of [["A4", 210, 297], ["F4", 215, 330], ["Letter", 215.9, 279.4], ["Legal", 215.9, 355.6], ["A5", 148, 210], ["A3", 297, 420]]) for (const lanskap of [false, true]) {
  const w = (lanskap ? b : a) * MM, h = (lanskap ? a : b) * MM;
  const r = P.dokumenBaru({ w, h });
  ok(`${nama} ${lanskap ? "lanskap" : "portrait"}`, r.pages.length === 1 && Math.abs(r.pages[0].w - w) < .5 && Math.abs(r.pages[0].h - h) < .5);
  const bytes = P.simpan({ id: r.id }).bytes;
  const d = mupdf.Document.openDocument(bytes, "application/pdf"); const bb = d.loadPage(0).getBounds();
  ok("  simpan & buka ulang", d.countPages() === 1 && Math.abs(bb[2] - bb[0] - w) < .5 && Math.abs(bb[3] - bb[1] - h) < .5);
  P.tutup({ id: r.id });
}
const r = P.dokumenBaru({ w: 595, h: 842 });
P.gambarTambah({ id: r.id, page: 0, rect: [50, 50, 200, 200], bytes: new Uint8Array(mupdf.Image ? (await import("node:fs")).readFileSync("build/icon.png") : []) });
ok("bisa diisi gambar", P.gambarDaftar({ id: r.id, page: 0 }).daftar.length === 1);
P.anotasiBuat({ id: r.id, page: 0, jenis: "FreeText", rect: [50, 300, 300, 340], teks: "Halo", size: 12 });
ok("bisa diisi typewriter", P.anotasiBaca({ id: r.id, page: 0 }).daftar.length === 1);
P.halamanKosong({ id: r.id, at: 1, w: 595, h: 842 });
ok("bisa ditambah halaman", P.info({ id: r.id }).pages.length === 2);
let gagal = false; try { P.dokumenBaru({ w: 0, h: 10 }); } catch { gagal = true; } ok("ukuran tidak valid ditolak", gagal);
