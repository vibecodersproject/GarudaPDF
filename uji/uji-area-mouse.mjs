// Uji mouse & keyboard sungguhan (CDP): alat Edit gambar → blok area (garis tabel + teks + gambar), seret, panah,
// ubah ukuran, Shift+seret di atas teks, Delete, Ctrl+Z, Esc. Jalankan: node uji/uji-area-mouse.mjs  (UJI_EXE=... untuk aplikasi terpasang)
import { keLuarLayar } from "./jendela-cdp.mjs";
import * as mupdf from "mupdf";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9493;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (n, k, i = "") => { console.log((k ? "OK    " : "GAGAL ") + n, i === "" ? "" : typeof i === "string" ? i : JSON.stringify(i)); if (k) lulus++; else { gagal++; process.exitCode = 1; } };

// PDF uji: sama dengan uji-area.mjs (sel tabel `re S`, grid satu path, baris TJ "AWAL tengah AKHIR", gambar)
const dok = new mupdf.PDFDocument();
const font = dok.addSimpleFont(new mupdf.Font("Helvetica"), "Latin");
const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 6, 4], false); pix.clear(40);
const isi = ["0 0 0 RG 1 w", "72 702 100 40 re S", "172 702 100 40 re S", "BT /F1 12 Tf 80 717 Td (SEL KIRI) Tj ET", "BT /F1 12 Tf 180 717 Td (SEL KANAN) Tj ET",
  "0.5 w 72 642 m 520 642 l 72 602 m 520 602 l 100 642 m 100 602 l 400 642 m 400 602 l S", "BT /F1 12 Tf 72 542 Td [(AWAL) -250 (tengah) -250 (AKHIR)] TJ ET", "q 60 0 0 40 300 402 cm /Im1 Do Q",
  // tabel gaya Excel (garis = bidang tipis): garis atas & bawah judul kebablasan sampai x 460, kolom terakhir berakhir di x 400
  "49.7 240 0.6 -60 re f", "299.7 240 0.6 -60 re f", "399.7 240 0.6 -60 re f", "50 239.7 410 0.6 re f", "50 219.7 410 0.6 re f", "50 199.7 350 0.6 re f", "50 179.7 350 0.6 re f"].join("\n");
dok.insertPage(-1, dok.addPage([0, 0, 595, 842], 0, dok.addObject({ Font: { F1: font }, XObject: { Im1: dok.addImage(new mupdf.Image(pix)) } }), isi));
const data = mkdtempSync(join(tmpdir(), "garudapdf-areamouse-")), berkas = join(data, "tabel uji.pdf");
writeFileSync(berkas, dok.saveToBuffer("").asUint8Array());
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", mode: "satu", zoom: "halaman", panel: "" })); // seluruh halaman terlihat: titik seret tidak jatuh di luar layar
const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"], { stdio: "ignore" });
let ws;
try {
  let hal; for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
  ws = new WebSocket(hal.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const t = new Map(), galat = []; ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && t.has(m.id)) { t.get(m.id)(m); t.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") galat.push(m.params.exceptionDetails.exception?.description); });
  const kirim = (method, params = {}) => new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async ex => { const r = await kirim("Runtime.evaluate", { expression: ex, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(ex.slice(0, 80) + " :: " + r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await kirim("Runtime.enable"); await kirim("Emulation.setFocusEmulationEnabled", { enabled: true });
  for (let k = 0; k < 40 && !(await js(`!!(window.PK && PK.app && PK.info && PK.info.versi)`)); k++) await sleep(250);
  if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");
  await kirim("Emulation.setDeviceMetricsOverride", { width: 1275, height: 900, deviceScaleFactor: 1, mobile: false });
  const mouse = (type, x, y, e = {}) => kirim("Input.dispatchMouseEvent", { type, x, y, ...e });
  const seret = async (x0, y0, x1, y1, mod = 0) => { await mouse("mouseMoved", x0, y0, { modifiers: mod }); await mouse("mousePressed", x0, y0, { button: "left", buttons: 1, clickCount: 1, modifiers: mod }); for (let k = 1; k <= 10; k++) { await mouse("mouseMoved", x0 + (x1 - x0) * k / 10, y0 + (y1 - y0) * k / 10, { buttons: 1, modifiers: mod }); await sleep(25); } await mouse("mouseReleased", x1, y1, { button: "left", clickCount: 1, modifiers: mod }); await sleep(900); };
  const klik = async (x, y) => { await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: 1 }); await sleep(30); await mouse("mouseReleased", x, y, { button: "left", clickCount: 1 }); await sleep(500); };
  const tombol = async (key, code, vk, mod = 0) => { await kirim("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code, windowsVirtualKeyCode: vk, modifiers: mod }); await kirim("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers: mod }); await sleep(120); };
  const layar = (x, y) => js(`(() => { const t = PK.tab, el = t.el[0], r = el.getBoundingClientRect(); const [a, b] = PK.viewer.halamanKeTampil(t, 0, ${x}, ${y}); return [r.left + a * t.zoom, r.top + b * t.zoom]; })()`);
  const pusatEl = sel => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; })()`);
  const area = () => js(`PK.tab.areaTerpilih ? { n: PK.tab.areaTerpilih.n, jumlah: PK.tab.areaTerpilih.jumlah, blok: PK.tab.areaTerpilih.blok, bbox: PK.tab.areaTerpilih.bbox.map(v => +v.toFixed(1)) } : null`);
  const posisi = kata => js(`window.pdfku.doc.cari({ id: PK.tab.id, needle: ${JSON.stringify(kata)} }).then(h => h.hasil.length ? h.hasil[0].kotak[0].map(v => +v.toFixed(1)) : null)`);
  const tunggu = async (cek, ms = 4000) => { for (let k = 0; k < ms / 100; k++) { if (await js(cek)) return true; await sleep(100); } return false; };

  await js(`PK.app.bukaBerkas(${JSON.stringify(berkas)})`); await sleep(1500);
  await js(`PK.viewer.setAlat("edit-objek")`); await sleep(800);
  const zoom = await js(`PK.tab.zoom`);

  // 1) blok sel kiri dari bagian kosong
  const a0 = await layar(62, 92), a1 = await layar(178, 148);
  await seret(a0[0], a0[1], a1[0], a1[1]);
  let ar = await area();
  ok("seret dari bagian kosong: sel tabel + teksnya terpilih", ar && ar.jumlah.garis === 1 && ar.jumlah.teks === 1, ar);
  ok("kotak pilihan & garis benda tampil", await js(`!!document.querySelector(".area-pilih") && document.querySelectorAll(".area-benda").length === 2 && !document.querySelector(".area-tarik")`));
  // 2) seret pilihan 100 px ke kanan
  const kiri0 = await posisi("SEL KIRI");
  let p = await pusatEl(".area-pilih");
  await seret(p[0], p[1], p[0] + 100, p[1]);
  const kiri1 = await posisi("SEL KIRI");
  ok("seret pilihan: teks sel ikut pindah", kiri1 && Math.abs((kiri1[0] - kiri0[0]) - 100 / zoom) < 1.5, { kiri0, kiri1, harap: 100 / zoom });
  ar = await area();
  ok("sesudah dipindah tetap terpilih (kelompok, 8 huruf + 1 garis)", ar && ar.blok && ar.n === 9, ar);
  // 3) panah kanan 3x (1 pt), disimpan otomatis sesudah jeda
  for (let k = 0; k < 3; k++) await tombol("ArrowRight", "ArrowRight", 39);
  await sleep(1500);
  const kiri2 = await posisi("SEL KIRI");
  ok("panah kanan 3x = geser 3 pt", Math.abs(kiri2[0] - kiri1[0] - 3) < 0.3, { kiri1, kiri2 });
  // 4) ubah ukuran: pegangan kanan (e) diseret 60 px
  p = await pusatEl(".area-pilih .pegangan.e");
  const lebar0 = kiri2[2] - kiri2[0];
  await seret(p[0], p[1], p[0] + 60, p[1]);
  const kiri3 = await posisi("SEL KIRI");
  ok("pegangan kanan: teks melebar", kiri3 && (kiri3[2] - kiri3[0]) > lebar0 * 1.2 && Math.abs((kiri3[3] - kiri3[1]) - (kiri2[3] - kiri2[1])) < 0.3, { lebar0, lebar1: kiri3 && kiri3[2] - kiri3[0] });
  // 5) Esc melepas pilihan
  await tombol("Escape", "Escape", 27);
  ok("Esc melepas pilihan area", (await area()) === null && !(await js(`!!document.querySelector(".area-pilih")`)));
  // 6) Shift + seret di atas teks: hanya kata "tengah"
  const t0 = await posisi("tengah");
  const s0 = await layar(t0[0] - 1, t0[1] - 2), s1 = await layar(t0[2] + 1, t0[3] + 2);
  await seret(s0[0], s0[1], s1[0], s1[1], 8);
  ar = await area();
  ok("Shift + seret di atas teks: 6 huruf 'tengah'", ar && ar.n === 6 && ar.jumlah.teks === 1, ar);
  // 7) Delete
  await tombol("Delete", "Delete", 46); await sleep(900);
  ok("Delete: kata terpilih terhapus, kata lain di baris tetap", !(await posisi("tengah")) && !!(await posisi("AWAL")) && !!(await posisi("AKHIR")) && (await area()) === null);
  // 8) Ctrl+Z
  await tombol("z", "KeyZ", 90, 2); await sleep(1200);
  const t1 = await posisi("tengah");
  ok("Ctrl+Z: kata kembali di tempatnya", t1 && Math.abs(t1[0] - t0[0]) < 0.1 && Math.abs(t1[1] - t0[1]) < 0.1, { t0, t1 });
  // 9) blok grid + gambar, klik di bagian kosong melepas pilihan
  const b0 = await layar(60, 190), b1 = await layar(380, 460);
  await seret(b0[0], b0[1], b1[0], b1[1]);
  ar = await area();
  ok("blok besar: garis grid, teks, gambar terpilih bersama", ar && ar.jumlah.garis >= 2 && ar.jumlah.gambar === 1 && ar.jumlah.teks >= 1, ar);
  const foto = await kirim("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, "_layar-area.png"), Buffer.from(foto.result.data, "base64"));
  const kosong = await layar(540, 780); await klik(kosong[0], kosong[1]);
  ok("klik bagian kosong melepas pilihan", (await area()) === null);
  // 10) klik gambar biasa tetap memilih gambar (fitur lama tidak rusak)
  const g0 = await layar(330, 420); await klik(g0[0], g0[1]);
  ok("klik gambar tetap memilih gambar", await js(`!!PK.tab.objekTerpilih && !PK.tab.areaTerpilih`));
  // 11) klik satu garis tabel (y tampilan 642 = garis baris ke-3)
  await tombol("Escape", "Escape", 27);
  const kg = await layar(200, 642); await klik(kg[0], kg[1]);
  ar = await area();
  ok("klik garis tabel: garis itu terpilih", ar && ar.n === 1 && ar.jumlah.garis === 1 && Math.abs(ar.bbox[0] - 50) < 0.2 && Math.abs(ar.bbox[2] - 400) < 0.2, ar);
  await tombol("Escape", "Escape", 27);
  // 12) blok sel lebih di kanan (mulai di kanan garis tegak x 400) lalu Delete: garis berhenti tepat di kolom terakhir
  const c0 = await layar(403, 597), c1 = await layar(470, 627);
  await seret(c0[0], c0[1], c1[0], c1[1]);
  ar = await area();
  ok("blok sel lebih: 2 potongan garis terpilih", ar && ar.jumlah.garis === 2 && ar.jumlah.teks === 0, ar);
  await tombol("Delete", "Delete", 46); await sleep(1000);
  const sisaGaris = await js(`PK.op("areaPilih", { id: PK.tab.id, page: 0, rect: [0, 590, 595, 680] }).then(h => h.kotak.map(b => b.map(v => +v.toFixed(1))))`);
  ok("sel lebih terhapus: tidak ada garis melewati kolom terakhir", sisaGaris.length === 7 && sisaGaris.every(b => b[2] <= 400.31), sisaGaris);
  ok("tidak ada galat JavaScript", galat.length === 0, galat.slice(0, 3).join(" | "));
} catch (e) { ok("uji berjalan sampai selesai", false, e.stack); }
finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(800); try { rmSync(data, { recursive: true, force: true }); } catch {} console.log(`\nLulus ${lulus}, gagal ${gagal}`); process.exit(gagal ? 1 : 0); }
