// Uji dengan MOUSE & KEYBOARD SUNGGUHAN (Chrome DevTools Protocol), bukan .click() dari skrip:
// .click() melewati pointerdown, jadi bug seperti "tombol Terapkan tak bisa diklik" tidak akan tertangkap.
// Aplikasi dibuka dengan folder data sementara, dokumen uji dibuat sendiri. Jalankan: node uji/uji-mouse.mjs
import { keLuarLayar } from "./jendela-cdp.mjs";
import { perintah as P } from "../src/main/engine-ops.mjs";
import * as mupdf from "mupdf";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9455;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK    " : "GAGAL ") + nama, info === "" ? "" : typeof info === "string" ? info : JSON.stringify(info)); if (kondisi) lulus++; else { gagal++; process.exitCode = 1; } };
const dekat = (a, b, t = 2) => Math.abs(a - b) <= t;

// ---- dokumen uji: 2 halaman, gambar 300x200 pt di halaman 1
const data = mkdtempSync(join(tmpdir(), "garudapdf-mouse-"));
const pix = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 300, 200], false);
{ const px = pix.getPixels(), st = pix.getStride(); for (let y = 0; y < 200; y++) for (let x = 0; x < 300; x++) { const i = y * st + x * 3; px[i] = x < 150 ? 220 : 40; px[i + 1] = y < 100 ? 120 : 200; px[i + 2] = 90; } }
const PGAMBAR = [150, 150, 450, 350];
const fGambar = join(data, "gambar.pdf");
{ const d = P.dokumenBaru({ w: 595, h: 842 }); P.gambarTambah({ id: d.id, page: 0, rect: PGAMBAR, bytes: pix.asPNG() }); writeFileSync(fGambar, Buffer.from(P.simpan({ id: d.id }).bytes)); P.tutup({ id: d.id }); }
const fTeks = join(data, "teks.pdf"), fForm = join(data, "formulir.pdf"), fJudul = join(data, "judul.pdf");
copyFileSync(fGambar, fJudul);
copyFileSync(join(here, "contoh.pdf"), fTeks); copyFileSync(join(here, "formulir.pdf"), fForm);
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", mode: "satu", zoom: "halaman", panel: "", penulis: "Uji" }));
writeFileSync(join(data, "terbaru.json"), JSON.stringify({ daftar: [] }));

// UJI_EXE = jalankan pada aplikasi terpasang, bukan kode sumber
const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"], { stdio: "ignore" });
let ws;
try {
  let hal;
  for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
  if (!hal) throw new Error("aplikasi tidak bisa dihubungi");
  ws = new WebSocket(hal.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const tunggu = new Map(), galatHalaman = [];
  ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && tunggu.has(m.id)) { tunggu.get(m.id)(m); tunggu.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") { const d = m.params.exceptionDetails; galatHalaman.push((d.exception && d.exception.description) || d.text); } });
  const kirim = (method, params = {}) => new Promise(r => { const i = ++id; tunggu.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async ex => { const r = await kirim("Runtime.evaluate", { expression: ex, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error("js: " + ex.slice(0, 90) + " :: " + (r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description)); return r.result.result.value; };
  await kirim("Runtime.enable"); await kirim("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela uji di luar layar tidak punya fokus keyboard await kirim("Page.enable");
  await kirim("Emulation.setDeviceMetricsOverride", { width: 1366, height: 820, deviceScaleFactor: 1, mobile: false });
  await sleep(1500);
  // jendela uji digeser ke luar layar (sambungan CDP browser): mouse asli pemakai yang lewat tidak ikut terbaca
  if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");

  // ---- mouse sungguhan
  let mx = 700, my = 500;
  const mouse = (type, tambah = {}) => kirim("Input.dispatchMouseEvent", { type, x: mx, y: my, ...tambah });
  const ke = async (x, y, shift = false, tahan = false) => { mx = x; my = y; await mouse("mouseMoved", { modifiers: shift ? 8 : 0, ...(tahan ? { button: "left", buttons: 1 } : {}) }); };
  const klikXY = async (x, y, n = 1) => { await ke(x, y); await mouse("mousePressed", { button: "left", buttons: 1, clickCount: n }); await sleep(30); await mouse("mouseReleased", { button: "left", clickCount: n }); await sleep(200); };
  const seretXY = async (x0, y0, x1, y1, shift = false) => {
    const m = shift ? 8 : 0;
    await ke(x0, y0); await mouse("mousePressed", { button: "left", buttons: 1, clickCount: 1, modifiers: m });
    for (let k = 1; k <= 6; k++) { await ke(x0 + (x1 - x0) * k / 6, y0 + (y1 - y0) * k / 6, shift, true); await sleep(15); }
    await mouse("mouseReleased", { button: "left", clickCount: 1, modifiers: m }); await sleep(150);
  };
  const pusat = sel => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.getClientRects().length && getComputedStyle(x).visibility !== "hidden"); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const klik = async sel => { const p = await pusat(sel); if (!p) throw new Error("tidak tampak: " + sel); await klikXY(p[0], p[1]); };
  const tombol = async (key, code, vk, mod = 0, text) => { await kirim("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, modifiers: mod, ...(text ? { text } : {}) }); await kirim("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers: mod }); await sleep(80); };
  const ketik = async s => { await kirim("Input.insertText", { text: s }); await sleep(100); };
  const kena = sel => js(`(async () => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.getClientRects().length); if (!e) return "tak ada"; const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return t === e || e.contains(t) ? "ya" : (t ? t.tagName + "." + t.className : "kosong"); })()`);
  const pita = n => klik(`.rtab[data-rtab="${n}"]`);
  const alat = async (rp, a) => { await pita(rp); await klik(`[data-rpanel="${rp}"] [data-alat="${a}"]`); await sleep(500); };
  const buka = async f => { await js(`PK.app.bukaBerkas(${JSON.stringify(f)})`); await sleep(1500); };
  const tutupTab = async () => { await js(`(() => { const t = PK.tab; PK.setKotor(t, false); const b = document.querySelector(".dtab.aktif .tutup"); b && b.click(); })()`); await sleep(500); };

  const bbox = () => js(`(async () => { const t = PK.tab, d = (await window.pdfku.doc.op("gambarDaftar", { id: t.id, page: 0 })).daftar; return d.length ? d[0].bbox : null; })()`);
  const terpilih = () => js(`!!PK.tab.objekTerpilih`);
  const langkah = () => js(`PK.tab.undo.length`);
  const urungkan = async () => { await tombol("z", "KeyZ", 90, 2); await sleep(900); };
  const pegangan = async p => pusat(`.objek-kotak.pilih .pegangan.${p}`);
  const skala = () => js(`PK.tab.zoom`);
  const selesaiGanti = () => sleep(900);
  const segarkan = async () => { await js(`PK.viewer.segarkanHalaman(PK.tab, 0)`); await sleep(500); };

  const foto = async n => { const r = await kirim("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, `_layar-${n}.png`), Buffer.from(r.result.data, "base64")); };
  // ========== 0. bilah judul: tombol akses cepat ==========
  {
    ok("bilah judul: tombol cepat mati sebelum ada dokumen", await js(`[...document.querySelectorAll(".qat-btn")].every(b => b.disabled)`));
    await buka(fJudul);
    for (const a of ["simpan", "undo", "redo", "cetak"]) ok(`bilah judul: tombol ${a} bisa kena mouse`, (await kena(`.qat-btn[data-aksi="${a}"]`)) === "ya");
    ok("bilah judul: nama berkas tampil", (await js(`document.querySelector("#judul-teks").textContent`)).includes("judul.pdf"), await js(`document.querySelector("#judul-teks").textContent`));
    ok("bilah judul: bisa dipakai menggeser jendela, tombol tidak", await js(`getComputedStyle(document.querySelector(".judul-jendela")).webkitAppRegion === "drag" && getComputedStyle(document.querySelector(".qat")).webkitAppRegion === "no-drag"`));
    await pita("atur"); await klik('[data-aksi="atur-putar-kanan"]'); await sleep(1200);
    const n1 = await js(`PK.tab.undo.length`);
    await klik('.qat-btn[data-aksi="undo"]'); await sleep(1200);
    ok("bilah judul: Urungkan bekerja", (await js(`PK.tab.undo.length`)) === n1 - 1 && (await js(`PK.tab.redo.length`)) === 1);
    await klik('.qat-btn[data-aksi="redo"]'); await sleep(1200);
    ok("bilah judul: Ulangi bekerja", (await js(`PK.tab.redo.length`)) === 0 && (await js(`PK.tab.undo.length`)) === n1);
    ok("bilah judul: tanda belum tersimpan di nama berkas", (await js(`document.querySelector("#judul-teks").textContent`)).startsWith("•"));
    await js(`PK.tab.timpaDisetujui = true`);
    await klik('.qat-btn[data-aksi="simpan"]'); await sleep(1500);
    ok("bilah judul: Simpan bekerja", !(await js(`PK.tab.kotor`)) && !(await js(`document.querySelector("#judul-teks").textContent`)).startsWith("•"));
    await klik('.qat-btn[data-aksi="cetak"]'); for (let k = 0; k < 20 && !(await js(`!!document.querySelector("#cp-gambar img")`)); k++) await sleep(500);
    ok("bilah judul: Pratinjau cetak membuka dialog cetak dengan pratinjau", await js(`(() => { const d = document.querySelector("dialog[open]"); return !!d && !!d.querySelector("#cp-gambar img, #cp-gambar canvas"); })()`), await js(`(() => { const d = document.querySelector("dialog[open]"); return d ? d.id + " " + (d.querySelector("#cp-gambar") || {}).innerHTML.slice(0, 80) : "tidak ada dialog"; })()`));
    await foto("pratinjau-cetak");
    await tombol("Escape", "Escape", 27); await sleep(500);
    ok("bilah judul: Esc menutup dialog cetak", !(await js(`!!document.querySelector("dialog[open]")`)));
    await js(`PK.simpanPengaturan({ tema: "gelap" }); PK.terapkanTema()`); await sleep(300);
    ok("bilah judul: ikut tema gelap", await js(`getComputedStyle(document.querySelector(".judul-jendela")).backgroundColor !== "rgb(255, 255, 255)"`));
    await foto("bilah-judul-gelap");
    await js(`PK.simpanPengaturan({ tema: "terang" }); PK.terapkanTema()`); await sleep(300);
    await pita("berkas"); await sleep(400);
    ok("halaman Berkas tidak menutupi bilah judul", await js(`document.querySelector(".backstage").getBoundingClientRect().top >= document.querySelector(".ribbon").getBoundingClientRect().top + 30`));
    await pita("berkas"); await sleep(300);
    await tutupTab();
  }

  // ========== A. gambar: pegangan tepi & sudut ==========
  await buka(fGambar);
  await alat("edit", "edit-objek");
  const pGambar = await pusat(".objek-kotak"); const bb00 = await bbox();
  await klikXY(pGambar[0], pGambar[1]); await sleep(600);
  ok("klik gambar tidak menggesernya", JSON.stringify(await bbox()) === JSON.stringify(bb00), { sebelum: bb00, sesudah: await bbox(), klikDi: pGambar, undo: await langkah() });
  ok("klik gambar = terpilih", await terpilih());
  const z = await skala();
  const jmlPeg = await js(`[...document.querySelectorAll(".objek-kotak.pilih .pegangan")].map(x => x.dataset.p).sort().join(",")`);
  ok("ada 8 pegangan (4 sudut + 4 tepi)", jmlPeg === "e,n,ne,nw,s,se,sw,w", jmlPeg);
  for (const p of ["n", "e", "s", "w", "nw", "ne", "sw", "se"]) ok(`pegangan ${p} bisa kena mouse`, (await kena(`.objek-kotak.pilih .pegangan.${p}`)) === "ya");
  const kursor = await js(`["n","s","e","w"].map(p => getComputedStyle(document.querySelector(".objek-kotak.pilih .pegangan." + p)).cursor).join(",")`);
  ok("kursor tepi = panah vertikal/horizontal", kursor === "ns-resize,ns-resize,ew-resize,ew-resize", kursor);

  await foto("pegangan-gambar");
  const D = 60; // piksel layar
  const uji = [
    ["e", D, 0, b => dekat(b[0], 150) && dekat(b[1], 150) && dekat(b[3], 350) && dekat(b[2], 450 + D / z)],
    ["w", D, 0, null], ["s", 0, D, null], ["n", 0, D, null],
  ];
  for (const [p, dx, dy, cek] of uji) {
    const b0 = await bbox(), h = await pegangan(p), u0 = await langkah();
    await seretXY(h[0], h[1], h[0] + dx, h[1] + dy); await selesaiGanti();
    const b1 = await bbox();
    const benar = cek ? cek(b1) : p === "w" ? dekat(b1[0], b0[0] + dx / z) && dekat(b1[2], b0[2]) && dekat(b1[1], b0[1]) && dekat(b1[3], b0[3])
      : p === "s" ? dekat(b1[3], b0[3] + dy / z) && dekat(b1[1], b0[1]) && dekat(b1[0], b0[0]) && dekat(b1[2], b0[2])
      : dekat(b1[1], b0[1] + dy / z) && dekat(b1[3], b0[3]) && dekat(b1[0], b0[0]) && dekat(b1[2], b0[2]);
    ok(`tarik tepi ${p}: hanya satu sisi berubah`, benar, { sebelum: b0.map(Math.round), sesudah: b1.map(Math.round) });
    ok(`tarik tepi ${p}: tetap terpilih + 1 langkah urung`, (await terpilih()) && (await langkah()) === u0 + 1);
  }
  { const b0 = await bbox(), h = await pegangan("se"), r0 = (b0[2] - b0[0]) / (b0[3] - b0[1]);
    await seretXY(h[0], h[1], h[0] + 50, h[1] + 10); await selesaiGanti();
    const b1 = await bbox(); ok("tarik sudut: rasio terjaga", Math.abs((b1[2] - b1[0]) / (b1[3] - b1[1]) - r0) < .03, { r0, sesudah: b1.map(Math.round) }); }
  { const b0 = await bbox(), h = await pegangan("se"), r0 = (b0[2] - b0[0]) / (b0[3] - b0[1]);
    await seretXY(h[0], h[1], h[0] + 50, h[1] - 30, true); await selesaiGanti();
    const b1 = await bbox(); ok("Shift + sudut: bebas (rasio berubah)", Math.abs((b1[2] - b1[0]) / (b1[3] - b1[1]) - r0) > .1, b1.map(Math.round)); }
  { const b0 = await bbox(), h = await pegangan("e"), kiri = await pusat(".objek-kotak.pilih .pegangan.w");
    await seretXY(h[0], h[1], kiri[0] - 80, h[1]); await selesaiGanti();
    const b1 = await bbox(); ok("tepi kanan ditarik melewati kiri: tepi kiri diam, lebar terkecil", dekat(b1[0], b0[0]) && b1[2] - b1[0] >= 7 && b1[2] - b1[0] < 12, b1.map(Math.round)); await urungkan(); }
  { if (!await terpilih()) { const c = await pusat(".objek-kotak"); await klikXY(c[0], c[1]); }
    const b0 = await bbox(), bawah = await pusat(".objek-kotak.pilih .pegangan.s");
    const h2 = await pegangan("n"); await seretXY(h2[0], h2[1], h2[0], bawah[1] + 80); await selesaiGanti();
    const b1 = await bbox(); ok("tepi atas ditarik melewati bawah: tepi bawah diam", dekat(b1[3], b0[3]) && b1[3] - b1[1] < 12, b1.map(Math.round)); await urungkan(); }
  { const b0 = await bbox(); await urungkan(); const b1 = await bbox(); ok("Ctrl+Z membatalkan tarikan terakhir", JSON.stringify(b0) !== JSON.stringify(b1), { b0: b0.map(Math.round), b1: b1.map(Math.round) }); }
  // halaman diputar: tepi kanan layar tetap melebarkan ke kanan layar
  { const c = await pusat(".objek-kotak"); await klikXY(c[0], c[1]); await js(`(() => { const b = document.querySelector('[data-aksi="putar-kanan"]'); b.click(); })()`); await sleep(1500);
    if (!await terpilih()) { const c2 = await pusat(".objek-kotak"); await klikXY(c2[0], c2[1]); }
    const r0 = await js(`(() => { const r = document.querySelector(".objek-kotak.pilih").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`), h = await pegangan("e");
    await seretXY(h[0], h[1], h[0] + 40, h[1]); await selesaiGanti();
    const r1 = await js(`(() => { const e = document.querySelector(".objek-kotak.pilih") || document.querySelector(".objek-kotak"); const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`);
    ok("tampilan diputar: tepi kanan melebar ke kanan layar saja", dekat(r1[2], r0[2] + 40, 4) && dekat(r1[0], r0[0], 4) && dekat(r1[1], r0[1], 4) && dekat(r1[3], r0[3], 4), { r0: r0.map(Math.round), r1: r1.map(Math.round) });
    await js(`(() => { const b = document.querySelector('[data-aksi="putar-kanan"]'); for (let i = 0; i < 3; i++) b.click(); })()`); await sleep(1500); }

  // ========== B. potong: tombol diklik mouse ==========
  await tutupTab(); await buka(fGambar); await alat("edit", "edit-objek");
  const pilih = async () => { if (!await terpilih()) { const c = await pusat(".objek-kotak"); await klikXY(c[0], c[1]); } };
  const mulaiPotong = async () => { await pilih(); await pita("edit"); await klik('[data-aksi="gambar-potong"]'); await sleep(200); };
  const adaPotong = () => js(`!!document.querySelector(".potong-wadah")`);
  const seretPotong = async (p, dx, dy) => { const h = await pusat(`.potong-pegangan.${p}`); await seretXY(h[0], h[1], h[0] + dx, h[1] + dy); };

  await mulaiPotong();
  ok("Potong: kotak tampil", await adaPotong());
  await foto("potong-tombol");
  ok("tombol Batal bisa kena mouse", (await kena('[data-potong="batal"]')) === "ya");
  ok("tombol Terapkan bisa kena mouse", (await kena('[data-potong="ok"]')) === "ya");
  await seretPotong("e", -80, 0);
  const b0 = await bbox();
  await klik('[data-potong="batal"]'); await sleep(400);
  ok("klik BATAL: mode potong selesai", !await adaPotong());
  ok("klik BATAL: gambar tidak berubah", JSON.stringify(await bbox()) === JSON.stringify(b0));
  await mulaiPotong(); await seretPotong("e", -80, 0); await seretPotong("s", 0, -60);
  await klik('[data-potong="ok"]'); await selesaiGanti();
  const b1 = await bbox();
  ok("klik TERAPKAN: mode potong selesai", !await adaPotong());
  ok("klik TERAPKAN: gambar terpotong", b1[2] < b0[2] - 40 && b1[3] < b0[3] - 30 && dekat(b1[0], b0[0]) && dekat(b1[1], b0[1]), { b0: b0.map(Math.round), b1: b1.map(Math.round) });
  ok("sesudah potong gambar tetap terpilih", await terpilih());
  // halaman selesai digambar saat kotak potong terbuka: kotak & tombol harus tetap elemen yang sama
  await mulaiPotong(); await js(`window.__w = document.querySelector(".potong-wadah")`); await segarkan();
  ok("halaman digambar ulang saat memotong: kotak tetap", await js(`document.querySelector(".potong-wadah") === window.__w`));
  await klik('[data-potong="ok"]'); await sleep(300);
  ok("Terapkan tanpa perubahan: selesai tanpa ubah apa pun", !await adaPotong() && JSON.stringify(await bbox()) === JSON.stringify(b1));
  await mulaiPotong(); await seretPotong("w", 40, 0);
  await klikXY(30 + (await pusat("#penampil"))[0] * 0 + (await js(`document.querySelector(".halaman").getBoundingClientRect().left`)) + 30, (await js(`document.querySelector(".halaman").getBoundingClientRect().bottom`)) - 30); await selesaiGanti();
  const b2 = await bbox(); ok("klik di luar kotak = terapkan", !await adaPotong() && b2[0] > b1[0] + 10, b2.map(Math.round));
  await urungkan();

  // saat memotong: perintah lain tidak boleh membuat keadaan kacau
  const bAcuan = await bbox();
  await mulaiPotong(); await seretPotong("e", -50, 0); await tombol("Delete", "Delete", 46);
  ok("Delete saat memotong tidak menghapus gambar", (await adaPotong()) && !!(await bbox()));
  await klik('[data-potong="batal"]'); await sleep(300);
  await mulaiPotong(); await seretPotong("e", -50, 0); await urungkan();
  ok("Ctrl+Z saat memotong: mode potong tertutup, tidak tertinggal", !await adaPotong(), { bbox: (await bbox() || []).map(Math.round) });
  await tombol("y", "KeyY", 89, 2); await sleep(900); // kembalikan bila Ctrl+Z tadi mengurungkan langkah
  await mulaiPotong(); await klik('[data-aksi="edit-hapus-objek"]'); await sleep(1000);
  ok("Hapus gambar saat memotong: tidak tertinggal", !await adaPotong());
  if (!await bbox()) await urungkan();
  await mulaiPotong(); await klik('[data-aksi="gambar-belakang"]'); await sleep(1100);
  ok("Ke belakang saat memotong: tidak tertinggal", !await adaPotong());
  await mulaiPotong();
  const lebarPot = () => js(`document.querySelector(".potong-kotak").getBoundingClientRect().width / PK.tab.zoom`), lp0 = await lebarPot();
  await klik('[data-aksi="zoom-tambah"]'); await sleep(900);
  ok("zoom saat memotong: kotak tetap pas di gambar", (await adaPotong()) && dekat(await lebarPot(), lp0, 2));
  ok("zoom saat memotong: tombol Batal tetap bisa diklik", (await kena('[data-potong="batal"]')) === "ya"); await klik('[data-potong="batal"]'); await sleep(300);
  ok("zoom saat memotong: Batal menutup", !await adaPotong());
  await js(`PK.viewer.setZoomMode("halaman")`); await sleep(800);
  await mulaiPotong(); await klik('[data-rpanel="edit"] [data-alat="tangan"]'); await sleep(500);
  ok("ganti alat saat memotong: tertutup", !await adaPotong());
  await alat("edit", "edit-objek");
  void bAcuan;
  await tutupTab();

  // ========== C. audit: alat lain yang diklik di atas halaman ==========
  await buka(fTeks);
  const ukurHal = () => js(`(() => { const r = document.querySelector(".halaman").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`);
  const [hx, hy, hw, hh] = await ukurHal();
  const jmlAnot = () => js(`(async () => { const t = PK.tab; return (await window.pdfku.doc.op("anotasiDaftar", { id: t.id, page: 0 })).daftar.length; })()`).catch(() => -1);
  const anotLokal = () => js(`(PK.tab.anot[0] || []).length`);

  // typewriter: klik, ketik, klik di dalam editor tetap mengetik, klik di luar menyimpan
  await alat("komentar", "typewriter");
  await klikXY(hx + hw * .3, hy + hh * .75); await sleep(250);
  ok("typewriter: editor terbuka", (await kena(".anot-editor")) === "ya");
  ok("typewriter: langsung siap diketik", await js(`document.activeElement.classList.contains("anot-editor")`));
  await ketik("halo"); const pe = await pusat(".anot-editor"); await klikXY(pe[0], pe[1]); await sleep(100);
  await segarkan(); ok("typewriter: halaman digambar ulang, fokus tetap", await js(`document.activeElement.classList.contains("anot-editor") && document.activeElement.value === "halo"`));
  ok("typewriter: klik di dalam editor tidak menutupnya", (await kena(".anot-editor")) === "ya");
  await ketik(" dunia");
  await klikXY(hx + hw * .6, hy + hh * .9); await sleep(900);
  ok("typewriter: klik di luar menyimpan isinya", await js(`(PK.tab.anot[0] || []).some(a => a.type === "FreeText" && a.teks === "halo dunia")`), await js(`(PK.tab.anot[0] || []).map(a => a.type + ":" + (a.teks || "")).join("|")`));
  await alat("komentar", "pilih"); await sleep(500);
  ok("typewriter: ganti alat tidak menyisakan kotak ketik/komentar kosong", await js(`!document.querySelector(".anot-editor") && !(PK.tab.anot[0] || []).some(a => a.type === "FreeText" && !a.teks)`), await js(`(PK.tab.anot[0] || []).map(a => a.type + ":" + (a.teks || "")).join("|")`));


  // ---- audit Typewriter
  const tw = () => js(`(PK.tab.anot[0] || []).filter(a => a.type === "FreeText").map(a => ({ ref: a.ref, teks: a.teks, size: a.size, color: a.color, rect: a.rect }))`);
  const pusatTw = async teks => { const r = await js(`(() => { const t = PK.tab, a = (t.anot[0] || []).find(x => x.type === "FreeText" && x.teks === ${JSON.stringify(teks)}); if (!a) return null; const e = t.el[0].querySelector('.anot-kotak[data-ref="' + a.ref + '"]').getBoundingClientRect(); return [e.left + 30, e.top + e.height / 2]; })()`); if (!r) throw new Error("teks tidak ada: " + teks); return r; };
  const nilaiEditor = () => js(`(() => { const e = document.querySelector(".anot-editor"); return e ? e.value : null; })()`);
  const fokusEditor = () => js(`document.activeElement.classList.contains("anot-editor")`);
  const luar = [hx + hw * .85, hy + hh * .95];
  await alat("komentar", "typewriter");
  { const u0 = await langkah(), n0 = (await tw()).length;
    await klikXY(hx + hw * .1, hy + hh * .92); await sleep(150); await klikXY(luar[0], luar[1]); await sleep(500);
    ok("TW klik lalu klik di luar tanpa isi: tidak ada komentar kosong, tidak ada langkah urung", (await tw()).length === n0 && (await langkah()) === u0, { n: (await tw()).length, undo: await langkah() }); }
  { const n0 = (await tw()).length, u0 = await langkah();
    await klikXY(hx + hw * .1, hy + hh * .92); await sleep(150); await ketik("tes satu"); await klikXY(luar[0], luar[1]); await sleep(800);
    ok("TW klik di luar hanya menyelesaikan, tidak membuka kotak baru", (await nilaiEditor()) === null && (await tw()).length === n0 + 1);
    ok("TW satu tulisan = satu langkah urung", (await langkah()) === u0 + 1);
    ok("TW selesai: tulisan terpilih dengan pegangan", await js(`!!document.querySelector(".anot-kotak.jenis-FreeText.pilih .pegangan")`)); }
  // alat Typewriter: klik teks = ubah
  { await klikXY(luar[0], luar[1]); await sleep(150); const nb = await nilaiEditor(); if (nb !== null) { await js(`document.activeElement.blur()`); await sleep(300); }
    const c = await pusatTw("tes satu"); await klikXY(c[0], c[1]); await sleep(300);
    ok("TW alat Typewriter: klik teks membuka kotak ketik berisi teksnya", (await nilaiEditor()) === "tes satu" && await fokusEditor(), await nilaiEditor());
    await js(`(() => { const e = document.activeElement; e.selectionStart = e.selectionEnd = e.value.length; })()`); await ketik(" dua"); await klikXY(luar[0], luar[1]); await sleep(800);
    ok("TW ubah tersimpan", (await tw()).some(a => a.teks === "tes satu dua"), (await tw()).map(a => a.teks)); }
  // alat Pilih: klik pertama memilih, klik kedua mengubah
  await alat("komentar", "pilih");
  { const lepas = () => klikXY(luar[0], luar[1]); await lepas(); await sleep(200);
    const c = await pusatTw("tes satu dua"); await klikXY(c[0], c[1]); await sleep(700);
    ok("TW alat Pilih: klik pertama memilih saja", (await nilaiEditor()) === null && await js(`!!PK.tab.anotTerpilih`));
    await klikXY(c[0], c[1]); await sleep(300);
    ok("TW alat Pilih: klik kedua mengubah", (await nilaiEditor()) === "tes satu dua");
    const u0 = await langkah(); await tombol("Escape", "Escape", 27); await sleep(500);
    ok("TW tanpa perubahan: bukan langkah urung, tetap terpilih", (await langkah()) === u0 && (await nilaiEditor()) === null && await js(`!!PK.tab.anotTerpilih`));
    await lepas(); await sleep(200);
    await klikXY(c[0], c[1]); await klikXY(c[0], c[1]); await sleep(300);
    ok("TW alat Pilih: klik ganda mengubah", (await nilaiEditor()) === "tes satu dua");
    await tombol("Escape", "Escape", 27); await sleep(400); await lepas(); await sleep(200); }
  // alat Tangan: klik ganda mengubah, klik sekali & seret tidak
  await alat("komentar", "tangan");
  { const c = await pusatTw("tes satu dua"); await klikXY(c[0], c[1]); await sleep(700);
    ok("TW alat Tangan: klik sekali tidak mengubah", (await nilaiEditor()) === null);
    await klikXY(c[0], c[1]); await sleep(60); await klikXY(c[0], c[1]); await sleep(300);
    ok("TW alat Tangan: klik ganda mengubah", (await nilaiEditor()) === "tes satu dua", await js(`PK.viewer.alatSekarang()`));
    await tombol("Escape", "Escape", 27); await sleep(500); }
  // warna & ukuran (pemilih warna Windows tidak bisa dikendalikan dari uji, nilainya diisi lalu event change dikirim)
  await alat("komentar", "pilih");
  { const c0 = await pusatTw("tes satu dua"); await klikXY(luar[0], luar[1]); await sleep(150); await klikXY(c0[0], c0[1]); await sleep(300);
    const lihat = async () => (await tw()).find(a => a.teks === "tes satu dua"), a0 = await lihat();
    ok("TW pita menampilkan warna & ukuran tulisan terpilih", (await js(`document.querySelector("#komen-ukuran").value`)) === String(a0.size), { pita: await js(`document.querySelector("#komen-warna").value`), tulisan: a0.color });
    const u0 = await langkah();
    await js(`(() => { const e = document.querySelector("#komen-warna"); e.value = "#1133cc"; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(900);
    const a1 = await lihat();
    ok("TW ganti warna: tulisan berubah", Math.round(a1.color[2] * 255) === 204 && Math.round(a1.color[0] * 255) === 17, a1.color);
    ok("TW ganti warna: satu langkah urung", (await langkah()) === u0 + 1);
    await js(`(() => { const e = document.querySelector("#komen-ukuran"); e.value = "36"; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(900);
    const a2 = await lihat();
    ok("TW ganti ukuran: berubah, warna tetap, kotak ikut tinggi", a2.size === 36 && Math.round(a2.color[2] * 255) === 204 && a2.rect[3] - a2.rect[1] >= 36 * 1.4 - .5, a2);
    const c = await pusatTw("tes satu dua"); await klikXY(c[0], c[1]); await sleep(300);
    ok("TW kotak ketik memakai warna & ukuran tulisan", await js(`(() => { const s = getComputedStyle(document.querySelector(".anot-editor")); return s.color === "rgb(17, 51, 204)" && Math.abs(parseFloat(s.fontSize) - 36 * PK.tab.zoom) < 1; })()`));
    await tombol("Escape", "Escape", 27); await sleep(400);
    // seret memindah, pegangan mengubah lebar
    const r0 = (await lihat()).rect, c2 = await pusatTw("tes satu dua"); await seretXY(c2[0], c2[1], c2[0] - 20, c2[1] - 50); await sleep(800);
    const r1 = (await lihat()).rect; ok("TW seret memindah, tidak membuka kotak ketik", r1[1] < r0[1] - 20 && (await nilaiEditor()) === null, { r0, r1 });
    const pe = await pusat(".anot-kotak.jenis-FreeText.pilih .pegangan.se"); await seretXY(pe[0], pe[1], pe[0] + 30, pe[1] + 20); await sleep(800);
    const r2 = (await lihat()).rect; ok("TW pegangan mengubah ukuran kotak, isi utuh", r2[2] - r2[0] > r1[2] - r1[0] + 10 && (await lihat()).size === 36, r2);
    // ribbon: ganti alat saat mengetik menyimpan
    await alat("komentar", "typewriter"); await klikXY(hx + hw * .72, hy + hh * .5); await sleep(150); await ketik("saat ganti alat");
    await klik('[data-rpanel="komentar"] [data-alat="pilih"]'); await sleep(700);
    ok("TW klik tombol pita saat mengetik: tersimpan", (await tw()).some(a => a.teks === "saat ganti alat") && (await nilaiEditor()) === null);
    // urungkan di pita saat mengetik
    await alat("komentar", "typewriter"); await klikXY(hx + hw * .1, hy + hh * .45); await sleep(150); ok("TW kotak baru terbuka", (await nilaiEditor()) === ""); await ketik("akan diurungkan");
    await klik('[data-rpanel="komentar"] [data-aksi="undo"]'); await sleep(900);
    ok("TW Urungkan di pita saat mengetik: tulisan itu yang dibatalkan", !(await tw()).some(a => a.teks === "akan diurungkan") && (await tw()).some(a => a.teks === "saat ganti alat") && (await nilaiEditor()) === null, (await tw()).map(a => a.teks));
    ok("TW sesudah Urungkan: daftar komentar sama dengan isi dokumen", JSON.stringify((await tw()).map(a => a.teks).sort()) === JSON.stringify((await js(`(async () => (await window.pdfku.doc.op("anotasiBaca", { id: PK.tab.id, page: 0 })).daftar.map(a => a.teks))()`)).sort()));
    // kosongkan isi = terhapus; Urungkan mengembalikan
    await alat("komentar", "pilih"); const c3 = await pusatTw("saat ganti alat"); await klikXY(luar[0], luar[1]); await sleep(150); await klikXY(c3[0], c3[1]); await sleep(300); await klikXY(c3[0], c3[1]); await sleep(300);
    await js(`(() => { const e = document.activeElement; e.value = ""; })()`); await klikXY(luar[0], luar[1]); await sleep(800);
    ok("TW isi dikosongkan: komentar terhapus", !(await tw()).some(a => a.teks === "saat ganti alat"));
    await urungkan(); await sleep(300); ok("TW Ctrl+Z: komentar kembali", (await tw()).some(a => a.teks === "saat ganti alat"));
    // tombol Delete pada tulisan terpilih
    const c4 = await pusatTw("saat ganti alat"); await klikXY(c4[0], c4[1]); await sleep(300); await tombol("Delete", "Delete", 46); await sleep(800);
    ok("TW Delete menghapus tulisan terpilih", !(await tw()).some(a => a.teks === "saat ganti alat"));
    await js(`(() => { const e = document.querySelector("#komen-warna"); e.value = "#e11d48"; })()`);
    await klikXY(luar[0], luar[1]); await sleep(200);
    await foto("typewriter");
    // alat Tangan: bingkai & pegangan tulisan terpilih hilang, kembali di alat Pilih; gaya & Delete tidak menyentuh yang tersembunyi
    const cT = await pusatTw("tes satu dua"); await alat("komentar", "pilih"); await klikXY(luar[0], luar[1]); await sleep(150); await klikXY(cT[0], cT[1]); await sleep(400);
    const bingkai = () => js(`(() => { const k = document.querySelector(".anot-kotak.pilih"); if (!k) return "tidak terpilih"; const s = getComputedStyle(k), p = k.querySelector(".pegangan"); return s.borderTopColor + "|" + (p ? getComputedStyle(p).display : "-"); })()`);
    const b0 = await bingkai();
    await klik('[data-rpanel="komentar"] [data-alat="tangan"]'); await sleep(300);
    const b1 = await bingkai();
    ok("alat Tangan: bingkai & pegangan hilang", b1.includes("rgba(0, 0, 0, 0)") && b1.endsWith("|none"), { pilih: b0, tangan: b1 });
    const n0 = (await tw()).length; await tombol("Delete", "Delete", 46); await sleep(500);
    ok("alat Tangan: Delete tidak menghapus komentar yang bingkainya tersembunyi", (await tw()).length === n0);
    const w0 = JSON.stringify((await tw()).map(a => a.color));
    await js(`(() => { const e = document.querySelector("#komen-warna"); e.value = "#00aa00"; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(700);
    ok("alat Tangan: ganti warna di pita tidak mengubah komentar tersembunyi", JSON.stringify((await tw()).map(a => a.color)) === w0);
    await js(`(() => { const e = document.querySelector("#komen-warna"); e.value = "#e11d48"; e.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await foto("tangan-tanpa-bingkai");
    await klik('[data-rpanel="komentar"] [data-alat="pilih"]'); await sleep(300);
    ok("alat Pilih: bingkai & pegangan muncul lagi", (await bingkai()) === b0, { pilih: b0, lagi: await bingkai() });
    await klik('[data-rpanel="komentar"] [data-alat="typewriter"]'); await sleep(300);
    ok("alat Typewriter: bingkai & pegangan tampil", (await bingkai()) === b0);
    await klikXY(luar[0], luar[1]); await sleep(300); await js(`document.activeElement.blur()`); await sleep(300);
  }
  // tulis, simpan, tutup, buka lagi: isi, ukuran, warna, dan lokasi tetap bisa diubah
  {
    await alat("komentar", "typewriter"); await klikXY(hx + hw * .72, hy + hh * .4); await sleep(150); await ketik("sudah disimpan");
    await klikXY(luar[0], luar[1]); await sleep(800);
    await js(`PK.tab.timpaDisetujui = true`); // pertanyaan "Timpa berkas asli?" dialog Windows, tidak bisa dijawab dari uji
    await tombol("s", "KeyS", 83, 2); await sleep(1500);
    ok("simpan: tidak ada tanda belum tersimpan", !await js(`PK.tab.kotor`));
    await tutupTab(); await buka(fTeks);
    await alat("komentar", "pilih"); await sleep(500);
    const lihat = async () => (await tw()).find(a => a.teks.startsWith("sudah disimpan"));
    const a0 = await lihat();
    ok("buka lagi: tulisan masih ada sebagai komentar", !!a0, await tw());
    const c = await pusatTw("sudah disimpan"); await klikXY(c[0], c[1]); await sleep(700);
    ok("buka lagi: klik memilih tulisan, pita menampilkan ukurannya", (await js(`!!PK.tab.anotTerpilih`)) && (await js(`document.querySelector("#komen-ukuran").value`)) === String(a0.size));
    await klikXY(c[0], c[1]); await sleep(300);
    ok("buka lagi: klik kedua membuka kotak ketik berisi tulisannya", (await nilaiEditor()) === "sudah disimpan", await nilaiEditor());
    await js(`(() => { const e = document.activeElement; e.selectionStart = e.selectionEnd = e.value.length; })()`); await ketik(" lalu diubah"); await klikXY(luar[0], luar[1]); await sleep(900);
    ok("buka lagi: isi berubah", (await lihat()).teks === "sudah disimpan lalu diubah", (await lihat()).teks);
    const c2 = await pusatTw("sudah disimpan lalu diubah"); await klikXY(luar[0], luar[1]); await sleep(200); await klikXY(c2[0], c2[1]); await sleep(400);
    await js(`(() => { const e = document.querySelector("#komen-warna"); e.value = "#118833"; e.dispatchEvent(new Event("change", { bubbles: true })); const u = document.querySelector("#komen-ukuran"); u.value = "20"; u.dispatchEvent(new Event("change", { bubbles: true })); })()`); await sleep(1100);
    const a1 = await lihat();
    ok("buka lagi: warna & ukuran berubah", Math.round(a1.color[1] * 255) === 136 && a1.size === 20, a1);
    const c3 = await pusatTw("sudah disimpan lalu diubah"), r0 = a1.rect; await seretXY(c3[0], c3[1], c3[0] - 60, c3[1] + 40); await sleep(900);
    const a2 = await lihat();
    ok("buka lagi: lokasi berubah", a2.rect[0] < r0[0] - 20 && a2.rect[1] > r0[1] + 20, { r0, r1: a2.rect });
    await js(`PK.tab.timpaDisetujui = true`); await tombol("s", "KeyS", 83, 2); await sleep(1500); await tutupTab(); await buka(fTeks); await alat("komentar", "pilih"); await sleep(500);
    const a3 = await lihat();
    ok("disimpan dan dibuka lagi: semua perubahan utuh", a3 && a3.teks === a2.teks && a3.size === 20 && Math.round(a3.color[1] * 255) === 136 && dekat(a3.rect[0], a2.rect[0], 1) && dekat(a3.rect[1], a2.rect[1], 1), a3);
  }

  // catatan: popup dan semua tombolnya diklik mouse
  await alat("komentar", "catatan");
  await klikXY(hx + hw * .5, hy + hh * .6); await sleep(500);
  ok("catatan: popup terbuka", (await kena("#komen-popup")) === "ya");
  for (const t of ["#kp-simpan", "#kp-hapus", "#kp-tutup", "#kp-teks"]) ok(`popup: ${t} bisa kena mouse`, (await kena(t)) === "ya");
  await klik("#kp-teks"); await ketik("catatan uji"); const a1 = await anotLokal(); await klik("#kp-simpan"); await sleep(800);
  ok("catatan: klik Simpan menutup popup", await js(`document.querySelector("#komen-popup").hidden`));
  ok("catatan: isi tersimpan", await js(`(PK.tab.anot[0] || []).some(a => (a.teks || "").includes("catatan uji"))`), { sebelum: a1, sesudah: await anotLokal() });
  // klik ikon catatan dengan alat Tangan, lalu tombol Hapus & Tutup popup
  await alat("komentar", "tangan");
  const ikon = await pusat(".anot-kotak.jenis-Text"); await klikXY(ikon[0], ikon[1]); await sleep(400);
  ok("Tangan: klik ikon catatan membuka detail", !await js(`document.querySelector("#komen-popup").hidden`));
  await klik("#kp-tutup"); await sleep(300);
  ok("popup: klik Tutup menutup", await js(`document.querySelector("#komen-popup").hidden`));
  await klikXY(ikon[0], ikon[1]); await sleep(400); const a2 = await anotLokal(); await klik("#kp-hapus"); await sleep(800);
  ok("popup: klik Hapus menghapus catatan", (await anotLokal()) === a2 - 1);

  // kotak: gambar dengan seret, pilih, tarik pegangan
  await alat("komentar", "kotak");
  await seretXY(hx + hw * .2, hy + hh * .5, hx + hw * .5, hy + hh * .65); await sleep(800);
  ok("kotak: tergambar lewat seret", await js(`(PK.tab.anot[0] || []).some(a => a.type === "Square")`));
  await alat("komentar", "pilih");
  const kq = await pusat(".anot-kotak.jenis-Square"); await klikXY(kq[0], kq[1]); await sleep(300);
  const pq = await pusat(".anot-kotak.jenis-Square .pegangan.se");
  ok("kotak: pegangan tampil", !!pq);
  const rq0 = await js(`(PK.tab.anot[0].find(a => a.type === "Square")).rect`);
  await seretXY(pq[0], pq[1], pq[0] + 40, pq[1] + 30); await sleep(800);
  const rq1 = await js(`(PK.tab.anot[0].find(a => a.type === "Square")).rect`);
  ok("kotak: tarik pegangan mengubah ukuran", Math.abs((rq1[2] - rq1[0]) - (rq0[2] - rq0[0])) > 10, { rq0: rq0.map(Math.round), rq1: rq1.map(Math.round) });

  // pena: coret dengan mouse, lalu tombol Urungkan di pita diklik
  await alat("pena", "pena");
  const n0 = await js(`(PK.tab.ink[0] || []).length`);
  await seretXY(hx + hw * .2, hy + hh * .2, hx + hw * .6, hy + hh * .25); await sleep(300);
  ok("pena: coretan masuk", (await js(`(PK.tab.ink[0] || []).length`)) === n0 + 1);
  await alat("pena", "tangan");

  // edit teks: buka, ketik, tombol Rata di pita diklik mouse, klik di luar = selesai
  await alat("edit", "edit-teks");
  await sleep(500);
  const bt = await pusat(".blok-teks");
  await klikXY(bt[0], bt[1]); await sleep(500);
  ok("edit teks: editor terbuka lewat klik", !!(await pusat(".editor-baris")));
  ok("edit teks: tombol Rata bisa kena mouse", (await kena('[data-rata="tengah"]')) === "ya", await kena('[data-rata="tengah"]'));
  await klik('[data-rata="tengah"]'); await sleep(250);
  ok("edit teks: klik Rata tidak menutup editor", !!(await pusat(".editor-baris")));
  { const c = await pusat(".editor-baris"); await klikXY(c[0], c[1]); await sleep(100); await segarkan(); ok("edit teks: halaman digambar ulang, fokus tetap", await js(`!!(document.activeElement.closest && document.activeElement.closest(".editor-teks"))`)); }
  await tombol("Escape", "Escape", 27); await sleep(500);
  ok("edit teks: Esc menutup", !(await pusat(".editor-baris")));
  await alat("edit", "tangan");
  await tutupTab();

  // formulir: kolom teks, kotak centang, pilihan diklik mouse
  await buka(fForm);
  await sleep(700);
  const jenis = await js(`[...document.querySelectorAll(".form-lapisan input, .form-lapisan select, .form-lapisan textarea, .halaman input, .halaman select, .halaman textarea")].map(e => e.tagName + ":" + (e.type || "")).join(",")`);
  ok("formulir: kolom tampil", jenis.length > 0, jenis);
  const uk = await pusat('.halaman input[type="text"], .halaman textarea');
  if (uk) {
    await klikXY(uk[0], uk[1]); await ketik("isi uji"); ok("formulir: klik kolom teks lalu ketik", await js(`document.activeElement && document.activeElement.value && document.activeElement.value.includes("isi uji")`));
    // pindah kolom lalu langsung mengetik: kolom pertama tersimpan & halaman digambar ulang saat kolom kedua sedang diketik
    await tombol("Tab", "Tab", 9); await sleep(20); await ketik("dua"); await sleep(900);
    ok("formulir: kolom kedua tidak kehilangan ketikan saat halaman digambar ulang", await js(`document.activeElement.classList.contains("form-isian") && document.activeElement.value === "dua"`), await js(`document.activeElement.tagName + ":" + (document.activeElement.value || "")`));
    ok("formulir: isi kolom pertama tetap", await js(`[...document.querySelectorAll(".form-isian")].some(e => e.value === "isi uji")`));
    await segarkan(); ok("formulir: digambar ulang lagi, fokus tetap", await js(`document.activeElement.classList.contains("form-isian") && document.activeElement.value === "dua"`));
    await js(`document.activeElement.blur()`); await sleep(500);
    const nilai = await js(`(async () => (await PK.op("formulirBaca", { id: PK.tab.id, page: 0 })).daftar.map(w => w.nilai))()`);
    ok("formulir: kedua isi masuk ke dokumen", nilai.includes("isi uji") && nilai.includes("dua"), nilai);
  }
  const SC = `document.querySelector('.halaman input[type="checkbox"]')`;
  const cek = await pusat('.halaman input[type="checkbox"]');
  if (cek) {
    let v0 = await js(`${SC}.checked`); await klikXY(cek[0], cek[1]); await sleep(700);
    ok("formulir: klik kotak centang langsung sesudah mengetik di kolom lain", (await js(`${SC}.checked`)) !== v0, { sebelum: v0, sesudah: await js(`${SC}.checked`) });
    v0 = await js(`${SC}.checked`); await klikXY(cek[0], cek[1]); await sleep(700);
    ok("formulir: klik kotak centang lagi", (await js(`${SC}.checked`)) !== v0, { sebelum: v0, sesudah: await js(`${SC}.checked`) });
    const rad = await pusat('.halaman input[type="radio"]'); await klikXY(rad[0], rad[1]); await sleep(900);
    ok("formulir: klik pilihan radio", await js(`document.querySelector('.halaman input[type="radio"]').checked`));
  }
  const pil = await pusat(".halaman select");
  if (pil) { await klikXY(pil[0], pil[1]); await sleep(250); ok("formulir: klik pilihan mendapat fokus", await js(`document.activeElement && document.activeElement.tagName === "SELECT"`)); await tombol("Escape", "Escape", 27); }
  await tutupTab();

  // gambar melewati tepi halaman: tidak boleh gepeng, tidak boleh hilang
  await buka(fGambar); await alat("edit", "edit-objek");
  {
    const c = await pusat(".objek-kotak"); await klikXY(c[0], c[1]);
    const b0 = await bbox(), kanan = await js(`document.querySelector(".halaman").getBoundingClientRect().right`);
    await seretXY(c[0], c[1], kanan - 20, c[1]); await selesaiGanti();
    const b1 = await bbox();
    ok("gambar digeser sebagian keluar halaman: ukuran utuh", dekat(b1[2] - b1[0], b0[2] - b0[0]) && dekat(b1[3] - b1[1], b0[3] - b0[1]) && b1[2] > 595, b1.map(Math.round));
    ok("gambar sebagian keluar halaman: tetap terpilih", await terpilih());
    const c2 = await pusat(".objek-kotak.pilih"); await seretXY(c2[0], c2[1], c2[0] - 200, c2[1]); await selesaiGanti();
    const b2 = await bbox();
    ok("digeser kembali ke halaman: tidak gepeng", dekat(b2[2] - b2[0], b0[2] - b0[0]) && dekat(b2[3] - b2[1], b0[3] - b0[1]), b2.map(Math.round));
    await klikXY(hx + 5, hy + 5); await sleep(150);
    const c3 = await pusat(".objek-kotak"); await klikXY(c3[0], c3[1]); await sleep(150);
    await seretXY(c3[0], c3[1], 1350, c3[1]); await selesaiGanti();
    const b3 = await bbox();
    ok("diseret jauh ke luar: sebagian tetap di halaman & bisa dipilih", b3[0] < 595 && await terpilih(), b3.map(Math.round));
  }
  await tutupTab();


  // terang & kontras gambar
  await buka(fGambar);
  { const warnaTitik = () => js(`(async () => { const t = PK.tab, b = (await window.pdfku.doc.op("gambarDaftar", { id: t.id, page: 0 })).daftar[0].bbox, r = await window.pdfku.doc.render({ id: t.id, page: 0, scale: 1, rotate: 0, tanpaTinta: true }), bmp = await createImageBitmap(new Blob([r.png], { type: "image/png" })), c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height; const x = c.getContext("2d"); x.drawImage(bmp, 0, 0); return [...x.getImageData(b[0] + 20, b[1] + 20, 1, 1).data].slice(0, 3); })()`);
    await pita("edit"); await klik('[data-aksi="gambar-nada"]'); await sleep(900);
    ok("Terang & kontras: satu gambar di halaman langsung terbuka tanpa dipilih", await js(`!!document.querySelector("dialog[open] #nada-kanvas")`));
    await foto("terang-kontras");
    const px0 = await js(`(() => { const c = document.querySelector("#nada-kanvas"); return [...c.getContext("2d").getImageData(10, 10, 1, 1).data]; })()`), w0 = await warnaTitik();
    await klik('dialog[open] [data-nada="terang"]'); await sleep(300);
    const px1 = await js(`(() => { const c = document.querySelector("#nada-kanvas"); return [...c.getContext("2d").getImageData(10, 10, 1, 1).data]; })()`);
    ok("Terang & kontras: tombol Lebih terang langsung terlihat di pratinjau", px1[1] > px0[1] + 30, { px0, px1 });
    const b0 = await bbox(); const uN = await langkah();
    await klik('dialog[open] button[value="ok"]'); await sleep(1300);
    const w1 = await warnaTitik();
    ok("Terang & kontras: hasil di halaman sama dengan pratinjau", Math.abs(w1[1] - px1[1]) <= 3 && w1[1] > w0[1] + 30, { w0, w1, pratinjau: px1 });
    ok("Terang & kontras: posisi tetap, satu langkah urung", JSON.stringify((await bbox()).map(Math.round)) === JSON.stringify(b0.map(Math.round)) && (await langkah()) === uN + 1);
    await urungkan(); ok("Terang & kontras: Ctrl+Z mengembalikan", Math.abs((await warnaTitik())[1] - w0[1]) <= 3);
    await klik('[data-aksi="gambar-nada"]'); await sleep(900); await klik('dialog[open] #f-batal'); await sleep(300);
    ok("Terang & kontras: Batal tidak mengubah apa pun", !(await js(`!!document.querySelector("dialog[open]")`)) && Math.abs((await warnaTitik())[1] - w0[1]) <= 3);
  }
  await tutupTab();

  // watermark: pratinjau langsung sama dengan hasil
  await buka(fTeks);
  { await pita("edit"); await klik('[data-aksi="atur-watermark"]'); await sleep(900);
    const pixelWarna = js1 => js(`(async () => { const c = ${js1}; const x = c.getContext("2d"), d = x.getImageData(0, 0, c.width, c.height).data; let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) { const p = (y * c.width + i) * 4; if (d[p] > 150 && d[p + 1] < 90 && d[p + 2] < 110) { n++; if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; } } return { n, kotak: [x0 / c.width, y0 / c.height, x1 / c.width, y1 / c.height] }; })()`);
    const kanvas = 'document.querySelector("#wm-kanvas")';
    const isiKolom = (nama, nilai) => js(`(() => { const e = document.querySelector('dialog[open] [name="${nama}"]'); e.value = ${JSON.stringify(nilai)}; e.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    ok("watermark: pratinjau ada tepat sesudah Posisi", await js(`!!document.querySelector('dialog[open] .f-baris[data-nama="posisi"] + .wm-baris #wm-kanvas')`));
    await isiKolom("opasitas", 100); await isiKolom("teks", "CONFIDENTIAL"); await isiKolom("size", 60); await sleep(350);
    const p0 = await pixelWarna(kanvas); ok("watermark: tulisan tampil di pratinjau", p0.n > 200, p0);
    await foto("watermark");
    await isiKolom("sudut", 0); await sleep(300); const p1 = await pixelWarna(kanvas);
    ok("watermark: ubah sudut langsung terlihat", p1.kotak[3] - p1.kotak[1] < p0.kotak[3] - p0.kotak[1], { p0: p0.kotak, p1: p1.kotak });
    const tb = await pusat('dialog[open] .f-posisi button[data-p="tengah-atas"]'); await klikXY(tb[0], tb[1]); await sleep(300); const p2 = await pixelWarna(kanvas);
    ok("watermark: klik Posisi langsung terlihat", p2.kotak[1] < p1.kotak[1] - .2, { p1: p1.kotak, p2: p2.kotak });
    const tb2 = await pusat('dialog[open] .f-posisi button[data-p="tengah"]'); await klikXY(tb2[0], tb2[1]); await sleep(150); await isiKolom("sudut", 30); await sleep(300);
    const pr = await pixelWarna(kanvas);
    await foto("watermark2");
    const muat = () => js(`(() => { const d = document.querySelector("dialog[open]"), b = d.querySelector('button[value="ok"]'), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return d.scrollHeight <= d.clientHeight + 1 && (t === b || b.contains(t)); })()`);
    ok("watermark: tombol Terapkan terlihat tanpa menggulir", await muat());
    await kirim("Emulation.setDeviceMetricsOverride", { width: 1275, height: 720, deviceScaleFactor: 1, mobile: false }); await sleep(400);
    ok("watermark: tetap muat pada jendela 1275×720", await muat());
    await foto("watermark720");
    await kirim("Emulation.setDeviceMetricsOverride", { width: 1366, height: 820, deviceScaleFactor: 1, mobile: false }); await sleep(400);
    await klik('dialog[open] button[value="ok"]'); await sleep(1500);
    const hasil = await js(`(async () => { const t = PK.tab, h = await window.pdfku.doc.render({ id: t.id, page: t.current, scale: 1, rotate: 0, tanpaTinta: true }), b = await createImageBitmap(new Blob([h.png], { type: "image/png" })), c = document.createElement("canvas"); c.width = b.width; c.height = b.height; c.getContext("2d").drawImage(b, 0, 0); window.__c = c; return 1; })()`);
    void hasil; const ph = await pixelWarna("window.__c");
    ok("watermark: hasil di PDF sama dengan pratinjau (selisih < 2%)", pr.kotak.every((v, k) => Math.abs(v - ph.kotak[k]) < .02), { pratinjau: pr.kotak, hasil: ph.kotak });
    await klik('[data-rpanel="edit"] [data-aksi="undo"]'); await sleep(900);
    await klik('[data-aksi="atur-watermark"]'); await sleep(700); await klik('dialog[open] #f-batal'); await sleep(300);
    ok("watermark: Batal tidak mengubah dokumen", !(await js(`!!document.querySelector("dialog[open]")`)));
  }
  await tutupTab();

  // alat lain di atas halaman
  await buka(fTeks);
  await alat("komentar", "highlight");
  { const bh = await js(`(async () => { const t = PK.tab, r = t.el[0].getBoundingClientRect(), l = (await window.pdfku.doc.op("teksKata", { id: t.id, page: 0 })).lines[0], b = l.bbox; return [r.left + b[0] * t.zoom + 2, r.top + (b[1] + b[3]) / 2 * t.zoom, r.left + b[2] * t.zoom - 2]; })()`);
    await seretXY(bh[0], bh[1], bh[2], bh[1]); await sleep(800);
    ok("highlight: seret di atas teks", await js(`(PK.tab.anot[0] || []).some(a => a.type === "Highlight")`)); }
  await pita("isi"); await klik("#btn-stempel"); await sleep(250);
  ok("stempel: daftar terbuka", !await js(`document.querySelector("#pop-stempel").hidden`));
  { const it = await js(`(() => { const e = document.querySelector("#pop-stempel .galeri-item"); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (it) { await klikXY(it[0], it[1]); await sleep(300); await klikXY(hx + hw * .7, hy + hh * .35); await sleep(1800); ok("stempel: pilih lalu klik halaman menempel", await js(`(PK.tab.anot[0] || []).some(a => a.type === "Stamp")`), await js(`JSON.stringify({ alat: PK.viewer.alatSekarang(), anot: (PK.tab.anot[0] || []).map(a => a.type), hal: PK.tab.current, toast: [...document.querySelectorAll(".toast")].map(t => t.textContent) })`)); }
    else ok("stempel: butir daftar ditemukan", false); }
  await alat("pena", "pena");
  await seretXY(hx + hw * .2, hy + hh * .85, hx + hw * .7, hy + hh * .85); await sleep(250);
  const tinta0 = await js(`(PK.tab.ink[0] || []).length`);
  await alat("pena", "penghapus");
  await seretXY(hx + hw * .45, hy + hh * .83, hx + hw * .45, hy + hh * .87); await sleep(300);
  ok("penghapus: menghapus sebagian coretan", (await js(`JSON.stringify(PK.tab.ink[0] || [])`)).length > 0 && (await js(`(PK.tab.ink[0] || []).length`)) !== tinta0, { sebelum: tinta0, sesudah: await js(`(PK.tab.ink[0] || []).length`) });
  await pita("pena"); await klik('[data-rpanel="pena"] [data-aksi="undo"], [data-aksi="undo"]'); await sleep(400);
  ok("tombol Urungkan diklik mouse: coretan kembali", (await js(`(PK.tab.ink[0] || []).length`)) === tinta0);
  await alat("pena", "tangan");

  // edit gambar di dokumen teks: kalimat digeser mouse & panah, Esc, Urungkan
  await alat("edit", "edit-objek"); await sleep(500);
  {
    const asal = await js(`(() => { const t = PK.tab, e = document.querySelector(".teks-geser"); const r = e.getBoundingClientRect(); return { l: +e.dataset.l, y: t.kata[0][+e.dataset.l].bbox[1], teks: t.kata[0][+e.dataset.l].teks, x: r.left + r.width / 2, yy: r.top + r.height / 2 }; })()`);
    const posisi = () => js(`(async () => { const t = PK.tab, ls = (await window.pdfku.doc.op("teksKata", { id: t.id, page: 0 })).lines, l = ls.find(x => x.teks === ${JSON.stringify(asal.teks)}); return l ? l.bbox[1] : null; })()`);
    const u0 = await langkah();
    await seretXY(asal.x, asal.yy, asal.x, asal.yy + 40); await sleep(900);
    const y1 = await posisi();
    ok("kalimat diseret mouse: pindah ke bawah", y1 != null && y1 > asal.y + 20, { dari: asal.y, ke: y1 });
    ok("kalimat diseret: 1 langkah urung", (await langkah()) === u0 + 1);
    const e = await js(`(() => { const t = PK.tab, ls = t.kata[0], i = ls.findIndex(x => x.teks === ${JSON.stringify(asal.teks)}), e = document.querySelector('.teks-geser[data-l="' + i + '"]'), r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await klikXY(e[0], e[1]); await sleep(200);
    ok("klik kalimat: terpilih tanpa bergeser", (await js(`!!PK.tab.teksTerpilih`)) && dekat(await posisi(), y1, .5));
    for (let k = 0; k < 5; k++) await tombol("ArrowDown", "ArrowDown", 40);
    await sleep(1300);
    ok("panah 5x: kalimat turun 5 pt", dekat(await posisi(), y1 + 5, 1), { dari: y1, ke: await posisi() });
    await tombol("Escape", "Escape", 27); await sleep(250);
    ok("Esc melepas pilihan", !await js(`PK.tab.teksTerpilih`));
    await urungkan(); await urungkan();
    ok("Ctrl+Z 2x: kalimat kembali ke tempat semula", dekat(await posisi(), asal.y, 1), { asal: asal.y, kini: await posisi() });
  }
  await alat("edit", "tangan");

  // panel samping
  await klik('#sisi-ikon [data-panel="komen"]'); await sleep(600);
  { const it = await pusat(".komen-item"); ok("panel komentar: ada daftar", !!it); if (it) { await klikXY(it[0], it[1]); await sleep(400); ok("panel komentar: klik butir memilih komentarnya", await js(`!!PK.tab.anotTerpilih`)); } }
  await js(`(() => { const p = document.querySelector("#komen-popup"); if (!p.hidden) document.querySelector("#kp-tutup").click(); })()`);
  await klik('#sisi-ikon [data-panel="thumb"]'); await sleep(700);
  { const th = await js(`(() => { const e = document.querySelectorAll(".thumb")[1]; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (th) { await klikXY(th[0], th[1]); await sleep(500); ok("thumbnail: klik pindah halaman", (await js(`PK.tab.current`)) === 1); } else console.log("      (dokumen 1 halaman, thumbnail dilewati)"); }
  await klik('#sisi-ikon [data-panel="thumb"]'); await sleep(300);

  // slide show: semua tombol bilah diklik mouse
  await pita("beranda"); await klik('[data-aksi="slideshow-awal"]'); await sleep(1500);
  ok("slide show: terbuka", await js(`!document.querySelector("#slide-bilah").hidden`));
  await ke(683, 790); await sleep(300);
  for (const s of ["sesudah", "sebelum", "akhir", "awal"]) ok(`slide show: tombol ${s} bisa kena mouse`, (await kena(`[data-slide="${s}"]`)) === "ya", await kena(`[data-slide="${s}"]`));
  await ke(683, 790); await klik('[data-slide="pena"]'); await sleep(200);
  const tintaS = await js(`(PK.tab.ink[PK.tab.current] || []).length`);
  { const r = await js(`(() => { const r = document.querySelector(".halaman.sekarang").getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()`); await seretXY(r[0] + r[2] * .2, r[1] + r[3] * .4, r[0] + r[2] * .8, r[1] + r[3] * .45); await sleep(300); }
  ok("slide show: pena mencoret", (await js(`(PK.tab.ink[PK.tab.current] || []).length`)) === tintaS + 1);
  await ke(683, 790); await sleep(200); await klik('[data-slide="keluar"]'); await sleep(1000);
  ok("slide show: tombol Keluar", await js(`document.querySelector("#slide-bilah").hidden`));
  await tutupTab();

  // dialog + pita: semua tombol terlihat tidak tertutup elemen lain
  await buka(fGambar);
  await kirim("Emulation.setDeviceMetricsOverride", { width: 1275, height: 720, deviceScaleFactor: 1, mobile: false }); await sleep(500);
  ok("deretan tab pita muat di jendela 1275 piksel", await js(`(() => { const t = [...document.querySelectorAll(".rtab")].pop().getBoundingClientRect(), c = document.querySelector(".ribbon-kanan").getBoundingClientRect(); return t.right <= c.left + 1; })()`));
  for (const rp of ["beranda", "edit", "atur", "komentar", "isi", "pena", "konversi", "kompres", "alat"]) {
    if (!await pusat(`.rtab[data-rtab="${rp}"]`)) { console.log("      (tab pita tidak ada:", rp + ")"); continue; }
    await pita(rp); await sleep(150);
    const buruk = await js(`[...document.querySelectorAll('[data-rpanel="${rp}"] button')].filter(b => b.getClientRects().length).filter(b => { const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x > innerWidth || y > innerHeight) return false; const t = document.elementFromPoint(x, y); return !(t === b || b.contains(t)); }).map(b => b.innerText.trim() || b.title)`);
    ok(`pita ${rp}: semua tombol bisa kena mouse`, buruk.length === 0, buruk.join(", "));
    const luap = await js(`(() => { const p = document.querySelector("#ribbon-panels"); return p.scrollWidth - p.clientWidth; })()`);
    ok(`pita ${rp}: muat tanpa digeser pada lebar 1275 piksel`, luap <= 2, luap);
    await foto("pita-" + rp);
  }
  // dialog PDF baru: Batal diklik mouse
  await pita("beranda"); { const bt = await pusat('[data-rpanel="beranda"] [data-aksi="komen-ttd"]'); await klikXY(bt[0], bt[1]); await sleep(250); ok("Tanda tangan dari Beranda: daftar terbuka di layar", await js(`(() => { const p = document.querySelector("#pop-ttd"); if (p.hidden) return false; const r = p.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`)); await tombol("Escape", "Escape", 27); await js(`document.querySelector("#pop-ttd").hidden = true`); }
  const b = await pusat('[data-aksi="pdf-baru"]');
  if (b) { await klikXY(b[0], b[1]); await sleep(300); const bt2 = await pusat("dialog[open] .dlg-aksi button[value=batal]"); ok("dialog PDF baru terbuka", !!bt2); if (bt2) { await klikXY(bt2[0], bt2[1]); await sleep(300); ok("dialog: klik Batal menutup", !(await js(`!!document.querySelector("dialog[open]")`))); } }

  ok("tidak ada galat JavaScript selama uji", galatHalaman.length === 0, galatHalaman.slice(0, 5).join(" || "));
} catch (e) {
  ok("uji berjalan sampai selesai", false, e.message);
} finally {
  try { ws && ws.close(); } catch {}
  proc.kill(); await sleep(800);
  try { rmSync(data, { recursive: true, force: true }); } catch {}
  console.log(`\nLulus ${lulus}, gagal ${gagal}`);
  process.exit(gagal ? 1 : 0);
}
