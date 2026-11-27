// Uji mouse sungguhan: alat Tangan di atas teks → saran Pilih teks; alat Pilih teks: klik 2x = kata, 3x = kalimat; seret = blok;
// notifikasi "info" tidak lagi muncul. Jalankan: node uji/uji-teks-pilih.mjs  (UJI_EXE=... untuk aplikasi terpasang)
import { keLuarLayar } from "./jendela-cdp.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9489;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (n, k, i = "") => { console.log((k ? "OK    " : "GAGAL ") + n, i === "" ? "" : typeof i === "string" ? i : JSON.stringify(i)); if (k) lulus++; else { gagal++; process.exitCode = 1; } };
const data = mkdtempSync(join(tmpdir(), "garudapdf-pilih-"));
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", mode: "satu", zoom: "lebar", panel: "" }));
const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"], { stdio: "ignore" });
let ws;
try {
  let hal; for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
  ws = new WebSocket(hal.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const t = new Map(), galat = []; ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && t.has(m.id)) { t.get(m.id)(m); t.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") galat.push(m.params.exceptionDetails.exception?.description); });
  const kirim = (method, params = {}) => new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async ex => { const r = await kirim("Runtime.evaluate", { expression: ex, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(ex.slice(0, 80) + " :: " + r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await kirim("Runtime.enable"); await kirim("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela uji di luar layar tidak punya fokus keyboard
  for (let k = 0; k < 40 && !(await js(`!!(window.PK && PK.app && PK.info && PK.info.versi)`)); k++) await sleep(250);
  if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");
  await kirim("Emulation.setDeviceMetricsOverride", { width: 1275, height: 720, deviceScaleFactor: 1, mobile: false });
  const mouse = (type, x, y, e = {}) => kirim("Input.dispatchMouseEvent", { type, x, y, ...e });
  const klikN = async (x, y, n) => { for (let c = 1; c <= n; c++) { await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: c }); await sleep(25); await mouse("mouseReleased", x, y, { button: "left", clickCount: c }); await sleep(70); } await sleep(500); };
  const seret = async (x0, y0, x1, y1) => { await mouse("mouseMoved", x0, y0); await mouse("mousePressed", x0, y0, { button: "left", buttons: 1, clickCount: 1 }); for (let k = 1; k <= 8; k++) { await mouse("mouseMoved", x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8, { buttons: 1 }); await sleep(30); } await mouse("mouseReleased", x1, y1, { button: "left", clickCount: 1 }); await sleep(700); };
  const klikEl = async sel => { const p = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.getClientRects().length); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); await klikN(p[0], p[1], 1); };
  // titik layar kata ke-k di baris yang memuat `cari`
  const titik = (cari, kata) => js(`(async () => { const t = PK.tab, i = t.current, el = t.el[i], r = el.getBoundingClientRect(); const ls = (await PK.op("teksKata", { id: t.id, page: i })).lines; const l = ls.find(x => x.teks.includes(${JSON.stringify(cari)})); const w = l.kata.find(k => k.teks.trim().replace(/[.,]$/, "") === ${JSON.stringify(kata)}); const [a, b] = PK.viewer.halamanKeTampil(t, i, (w.bbox[0] + w.bbox[2]) / 2, (w.bbox[1] + w.bbox[3]) / 2); return [r.left + a * t.zoom, r.top + b * t.zoom]; })()`);
  const sel = () => js(`PK.tab.seleksi ? PK.tab.seleksi.teks : null`);
  const kotakSel = () => js(`document.querySelectorAll(".anot-pratinjau.seleksi.tetap").length`);
  const toastInfo = () => js(`[...document.querySelectorAll(".toast")].map(t => t.textContent)`);

  await js(`PK.app.bukaBerkas(${JSON.stringify(join(here, "contoh.pdf"))})`); await sleep(1800);
  // ---- alat Tangan di atas teks
  await js(`PK.viewer.setAlat("tangan")`);
  const pHal = await titik("Ini halaman uji", "halaman");
  await klikN(pHal[0], pHal[1], 1);
  ok("Tangan: klik teks memunculkan saran Pilih teks", await js(`!document.querySelector("#saran-teks").hidden`));
  await klikEl("#saran-teks-ya");
  ok("saran: tombol Pilih teks mengganti alat", (await js(`PK.viewer.alatSekarang()`)) === "seleksi" && await js(`document.querySelector("#saran-teks").hidden`));
  await js(`PK.viewer.setAlat("tangan")`);
  const kosong = await js(`(() => { const r = PK.tab.el[PK.tab.current].getBoundingClientRect(); return [r.left + r.width * .5, r.bottom - 60]; })()`);
  await js(`document.querySelector("#saran-teks").hidden = true`);
  await klikN(kosong[0], kosong[1], 1);
  ok("Tangan: klik bagian kosong tidak memunculkan saran", await js(`document.querySelector("#saran-teks").hidden`));
  // ---- alat Pilih teks
  await js(`PK.viewer.setAlat("seleksi")`);
  await klikN(pHal[0], pHal[1], 2);
  ok("Pilih teks: klik 2x memblok satu kata", (await sel()) === "halaman" && (await kotakSel()) === 1, await sel());
  await klikN(pHal[0], pHal[1], 3);
  ok("Pilih teks: klik 3x memblok satu kalimat", (await sel()) === "Ini halaman uji untuk PDFku.", await sel());
  const pDiblok = await titik("Ini halaman uji", "diblok");
  await klikN(pDiblok[0], pDiblok[1], 3);
  ok("klik 3x di tengah kalimat: kalimat itu saja", (await sel()) === "Teks ini bisa dicari, diblok, dan disalin.", await sel());
  const pIpsum = await titik("Lorem ipsum", "ipsum");
  await klikN(pIpsum[0], pIpsum[1], 3);
  const s3 = await sel();
  ok("klik 3x: kalimat yang menyambung ke baris berikut ikut terblok", s3 && s3.startsWith("Lorem ipsum") && s3.includes("tempor") && s3.endsWith("."), { teks: s3, kotak: await kotakSel() });
  ok("kalimat dua baris: dua kotak blok", (await kotakSel()) >= 2);
  await klikN(pHal[0], pHal[1], 1);
  ok("klik sekali: blok hilang", (await sel()) === null);
  const a = await titik("Ini halaman uji", "Ini"), b = await titik("Ini halaman uji", "uji");
  await seret(a[0] - 14, a[1], b[0] + 10, b[1]); // mulai sebelum huruf pertama "Ini", akhir sesudah "uji"
  ok("seret: blok tepat sampai posisi akhir mouse", /^Ini halaman uji\b/.test((await sel()) || ""), await sel());
  await kirim("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "c", code: "KeyC", windowsVirtualKeyCode: 67, modifiers: 2 }); await kirim("Input.dispatchKeyEvent", { type: "keyUp", key: "c", code: "KeyC", windowsVirtualKeyCode: 67, modifiers: 2 }); await sleep(400);
  const papan = await js(`navigator.clipboard.readText().catch(e => "GAGAL " + e.message)`);
  ok("Ctrl+C menyalin teks terblok", papan.startsWith("Ini halaman uji"), papan);
  // ---- tanpa notifikasi info (sebelum uji cari: "tidak ditemukan" memang boleh muncul)
  ok("tidak ada notifikasi saat beraksi", (await toastInfo()).length === 0, await toastInfo());
  // ---- cari lewat kotak cari di bilah atas: ketik sungguhan + Enter, huruf besar/kecil diabaikan
  const ketikCari = async teks => {
    await klikEl("#cari-cepat"); await js(`document.querySelector("#cari-cepat").select()`);
    await kirim("Input.insertText", { text: teks });
    await kirim("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); await kirim("Input.dispatchKeyEvent", { type: "char", key: "Enter", text: "\r" }); await kirim("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    for (let k = 0; k < 30 && /Mencari|^$/.test(await js(`document.querySelector("#cari-ringkas").textContent`)); k++) await sleep(150);
    await sleep(300);
    return js(`({ ringkas: document.querySelector("#cari-ringkas").textContent, cuplikan: [...document.querySelectorAll(".cari-item mark")].map(m => m.textContent) })`);
  };
  let rc = await ketikCari("pdfku");
  ok("cari huruf kecil 'pdfku' menemukan 'PDFku'", /^\d+ hasil/.test(rc.ringkas) && rc.cuplikan.some(c => c === "PDFku"), rc);
  rc = await ketikCari("INI HALAMAN UJI");
  ok("cari huruf kapital semua menemukan kalimat biasa + cuplikan", /^\d+ hasil/.test(rc.ringkas) && rc.cuplikan.some(c => /^Ini halaman uji$/.test(c)), rc);
  ok("sorotan hasil tampil di halaman", await js(`PK.tab.cari && PK.tab.cari.hasil.length > 0 && PK.tab.cari.hasil[0].kotak.length > 0`));
  rc = await ketikCari("zzqx tidak ada");
  ok("kata yang tidak ada: 'Tidak ada hasil'", /^Tidak ada hasil/.test(rc.ringkas), rc);
  ok("tidak ada galat JavaScript", galat.length === 0, galat.slice(0, 3).join(" | "));
} catch (e) { ok("uji berjalan sampai selesai", false, e.message); }
finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(800); try { rmSync(data, { recursive: true, force: true }); } catch {} console.log(`\nLulus ${lulus}, gagal ${gagal}`); process.exit(gagal ? 1 : 0); }
