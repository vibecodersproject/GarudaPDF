// Uji hasil cetak: jalur cetak yang sama dikeluarkan sebagai PDF (printToPDF) lalu diperiksa dengan MuPDF:
// ukuran & arah kertas, isi di dalam tepi kertas, bentuk isi tidak gepeng, jumlah lembar, hitam putih, kualitas (resolusi).
// Dokumen uji: "bingkai foto" 4R (gambar tepi berwarna sampai pinggir halaman) + halaman A4 lanskap. Jalankan: node uji/uji-cetak-hasil.mjs
import { keLuarLayar } from "./jendela-cdp.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as mupdf from "mupdf";
import { perintah as P } from "../src/main/engine-ops.mjs";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9481;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (n, k, i = "") => { console.log((k ? "OK    " : "GAGAL ") + n, i === "" ? "" : typeof i === "string" ? i : JSON.stringify(i)); if (k) lulus++; else { gagal++; process.exitCode = 1; } };
const dekat = (a, b, t) => Math.abs(a - b) <= t;

// ---- dokumen uji: hal.1 = bingkai foto 4R (288×432 pt): bingkai merah 20 pt sampai tepi, isi biru; hal.2 = A4 lanskap bingkai hijau
const data = mkdtempSync(join(tmpdir(), "garudapdf-cetakhasil-"));
function pngBingkai(w, h, tebal, luar, dalam) {
  const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, w, h], false), d = pix.getPixels(), st = pix.getStride();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * st + x * 3, tepi = x < tebal || y < tebal || x >= w - tebal || y >= h - tebal, c = tepi ? luar : dalam; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
  return pix.asPNG();
}
const doc = P.dokumenBaru({ w: 288, h: 432 });
P.gambarTambah({ id: doc.id, page: 0, rect: [0, 0, 288, 432], bytes: pngBingkai(576, 864, 40, [220, 30, 30], [40, 90, 220]) });
P.halamanKosong({ id: doc.id, at: 1, w: 842, h: 595 });
P.gambarTambah({ id: doc.id, page: 1, rect: [0, 0, 842, 595], bytes: pngBingkai(842, 595, 20, [30, 160, 60], [250, 250, 250]) });
const fUji = join(data, "bingkai.pdf");
writeFileSync(fUji, Buffer.from(P.simpan({ id: doc.id }).bytes));
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", panel: "" }));

// periksa satu halaman PDF hasil: ukuran (mm), kotak isi berwarna (mm dari tepi), warna di tengah
function periksa(bytes, hal = 0) {
  const d = mupdf.Document.openDocument(new Uint8Array(bytes), "application/pdf"), p = d.loadPage(hal), b = p.getBounds();
  const s = 2, pix = p.toPixmap(mupdf.Matrix.scale(s, s), mupdf.ColorSpace.DeviceRGB, false, true), w = pix.getWidth(), h = pix.getHeight(), px = pix.getPixels(), st = pix.getStride();
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * st + x * 3; if (Math.min(px[i], px[i + 1], px[i + 2]) < 235) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  const mm = v => v / s * 25.4 / 72, tengah = (() => { const i = Math.floor(h / 2) * st + Math.floor(w / 2) * 3; return [px[i], px[i + 1], px[i + 2]]; })();
  const n = d.countPages(); p.destroy(); d.destroy();
  return { lebar: (b[2] - b[0]) * 25.4 / 72, tinggi: (b[3] - b[1]) * 25.4 / 72, kiri: mm(x0), atas: mm(y0), kanan: mm(w - 1 - x1), bawah: mm(h - 1 - y1), isiW: mm(x1 - x0 + 1), isiH: mm(y1 - y0 + 1), tengah, halaman: n };
}

const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"], { stdio: "ignore", env: { ...process.env, GARUDAPDF_UJI_CETAK: "1" } });
let ws;
try {
  let hal; for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
  ws = new WebSocket(hal.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const t = new Map(); ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && t.has(m.id)) { t.get(m.id)(m); t.delete(m.id); } });
  const kirim = (method, params = {}) => new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async ex => { const r = await kirim("Runtime.evaluate", { expression: ex, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(ex.slice(0, 80) + " :: " + r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  // jendela uji digeser ke luar layar (sambungan CDP browser): mouse asli pemakai yang lewat tidak ikut terbaca
  if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");
  for (let k = 0; k < 40 && !(await js(`!!(window.PK && PK.app && PK.info && PK.info.versi)`)); k++) await sleep(250);
  await js(`PK.app.bukaBerkas(${JSON.stringify(fUji)})`); await sleep(1500);
  const cetak = async (opsi, indices = [0]) => { const r = await js(`(async () => { const t = PK.tab, h = await window.pdfku.cetak.ujiPdf({ id: t.id, pages: t.pages, indices: ${JSON.stringify(indices)}, opsi: ${JSON.stringify({ perLembar: 1, komentar: true, coretan: true, ...opsi })} }); return { pdf: Array.from(new Uint8Array(h.pdf)), lembar: h.lembar }; })()`); return { ...r, pdf: new Uint8Array(r.pdf) }; };

  // 1. bingkai 4R di kertas 4R, tanpa tepi: memenuhi kertas, bingkai merah sampai pinggir
  let h = periksa((await cetak({ kertas: "4R", orientasi: "otomatis", skala: "muat", tepi: "tanpa" })).pdf);
  ok("4R tanpa tepi: kertas 101,6×152,4 mm", dekat(h.lebar, 101.6, 1) && dekat(h.tinggi, 152.4, 1), h);
  ok("4R tanpa tepi: isi sampai pinggir kertas", h.kiri < 1 && h.atas < 1 && h.kanan < 1 && h.bawah < 1, h);
  // 2. bingkai 4R di 4R dengan tepi normal: bingkai utuh (tidak terpotong printer), di tengah, tidak gepeng
  h = periksa((await cetak({ kertas: "4R", orientasi: "otomatis", skala: "muat", tepi: "normal" })).pdf);
  ok("4R tepi normal: isi berada ≥5 mm dari tepi", h.kiri >= 5 && h.atas >= 5 && h.kanan >= 5 && h.bawah >= 5, h);
  ok("4R tepi normal: perbandingan isi = 2:3 (tidak gepeng)", dekat(h.isiW / h.isiH, 288 / 432, 0.01), h);
  ok("4R tepi normal: isi di tengah", dekat(h.kiri, h.kanan, 1) && dekat(h.atas, h.bawah, 1.5), h);
  // 3. bingkai 4R di A4 (muat ke kertas): tegak, di tengah, rasio terjaga
  h = periksa((await cetak({ kertas: "A4", orientasi: "otomatis", skala: "muat", tepi: "normal" })).pdf);
  ok("4R di A4: kertas A4 tegak", dekat(h.lebar, 210, 1) && dekat(h.tinggi, 297, 1), h);
  ok("4R di A4: rasio isi terjaga & di tengah", dekat(h.isiW / h.isiH, 288 / 432, 0.01) && dekat(h.kiri, h.kanan, 1.5), h);
  // 4. ukuran asli 100% di A4: 101,6×152,4 mm persis
  h = periksa((await cetak({ kertas: "A4", orientasi: "otomatis", skala: "asli", tepi: "normal" })).pdf);
  ok("ukuran asli: isi 101,6×152,4 mm", dekat(h.isiW, 101.6, 1) && dekat(h.isiH, 152.4, 1), h);
  // 5. sesuai ukuran halaman PDF
  h = periksa((await cetak({ kertas: "halaman", orientasi: "otomatis", skala: "muat", tepi: "tanpa" })).pdf);
  ok("sesuai halaman PDF: kertas = halaman (101,6×152,4)", dekat(h.lebar, 101.6, 1) && dekat(h.tinggi, 152.4, 1), h);
  // 6. halaman lanskap: kertas otomatis mendatar
  h = periksa((await cetak({ kertas: "A4", orientasi: "otomatis", skala: "muat", tepi: "normal" }, [1])).pdf);
  ok("halaman lanskap: kertas A4 mendatar", dekat(h.lebar, 297, 1) && dekat(h.tinggi, 210, 1), h);
  ok("halaman lanskap: bingkai hijau utuh di dalam tepi", h.kiri >= 5 && h.kanan >= 5 && h.atas >= 5 && h.bawah >= 5, h);
  // 7. foto ke F4 (ukuran bebas, dikirim dalam mikron)
  h = periksa((await cetak({ kertas: "F4", orientasi: "otomatis", skala: "muat", tepi: "normal" })).pdf);
  ok("F4: kertas 215×330", dekat(h.lebar, 215, 1) && dekat(h.tinggi, 330, 1), h);
  // 8. hitam putih
  h = periksa((await cetak({ kertas: "4R", orientasi: "otomatis", skala: "muat", tepi: "normal", warna: "abu" })).pdf);
  ok("hitam putih: isi biru jadi abu", Math.max(...h.tengah) - Math.min(...h.tengah) < 8, h.tengah);
  // 9. dua halaman per lembar → 1 lembar, 2 halaman
  const r9 = await cetak({ kertas: "A4", orientasi: "otomatis", skala: "muat", tepi: "normal", perLembar: 2 }, [0, 1]);
  ok("2 per lembar: 1 lembar", r9.lembar === 1 && periksa(r9.pdf).halaman === 1, r9.lembar);
  // 9b. ukuran asli: halaman A4 lanskap di kertas A4 lanskap tidak terpotong tepi
  h = periksa((await cetak({ kertas: "A4", orientasi: "otomatis", skala: "asli", tepi: "normal" }, [1])).pdf);
  ok("ukuran asli: halaman seukuran kertas tidak terpotong (bingkai hijau utuh)", h.kiri < 1.5 && h.kanan < 1.5 && h.atas < 1.5 && h.bawah < 1.5 && dekat(h.isiW, 297, 1.5), h);
  // 10. kualitas: Foto (600 dpi) menghasilkan gambar lebih tajam dari Standar
  const resolusi = async kualitas => { const r = await cetak({ kertas: "4R", orientasi: "otomatis", skala: "muat", tepi: "tanpa", kualitas }); const d = mupdf.Document.openDocument(r.pdf, "application/pdf"); let px = 0; d.loadPage(0).toStructuredText("preserve-images").walk({ onImageBlock(bb, tr, img) { px = Math.max(px, img.getWidth()); } }); return px; };
  const rStd = await resolusi("standar"), rFoto = await resolusi("foto");
  ok("kualitas Foto lebih tajam dari Standar", rFoto > rStd * 2, { standar: rStd, foto: rFoto });
} catch (e) { ok("uji berjalan sampai selesai", false, e.message); }
finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(800); try { rmSync(data, { recursive: true, force: true }); } catch {} console.log(`\nLulus ${lulus}, gagal ${gagal}`); process.exit(gagal ? 1 : 0); }
