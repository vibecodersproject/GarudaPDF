// Uji pratinjau cetak dengan mouse sungguhan (CDP): lembar utuh tidak terpotong, bentuk mengikuti kertas & arah yang dipilih,
// tombol kiri/kanan menelusuri semua lembar, folder sementara dibersihkan. Jalankan: node uji/uji-cetak.mjs  (UJI_EXE=... untuk aplikasi terpasang)
import { keLuarLayar } from "./jendela-cdp.mjs";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9477;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (n, k, i = "") => { console.log((k ? "OK    " : "GAGAL ") + n, i === "" ? "" : typeof i === "string" ? i : JSON.stringify(i)); if (k) lulus++; else { gagal++; process.exitCode = 1; } };
const sementara = () => readdirSync(tmpdir()).filter(n => n.startsWith("pdfku-cetak-")).length;
const data = mkdtempSync(join(tmpdir(), "garudapdf-cetak-"));
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", mode: "satu", zoom: "halaman", panel: "" }));
const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling"], { stdio: "ignore" });
let ws;
try {
  let hal; for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
  ws = new WebSocket(hal.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const t = new Map(), galat = [];
  ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && t.has(m.id)) { t.get(m.id)(m); t.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") galat.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
  const kirim = (method, params = {}) => new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async ex => { const r = await kirim("Runtime.evaluate", { expression: ex, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(ex.slice(0, 80) + " :: " + r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await kirim("Runtime.enable"); await kirim("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela uji di luar layar tidak punya fokus keyboard
  await kirim("Emulation.setDeviceMetricsOverride", { width: 1275, height: 720, deviceScaleFactor: 1, mobile: false });
  // jendela uji digeser ke luar layar (sambungan CDP browser): mouse asli pemakai yang lewat tidak ikut terbaca
  if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");
  const mouse = (type, x, y, e = {}) => kirim("Input.dispatchMouseEvent", { type, x, y, ...e });
  const klik = async sel => { const p = await js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`); if (!p) throw new Error("tidak tampak: " + sel); await mouse("mouseMoved", p[0], p[1]); await mouse("mousePressed", p[0], p[1], { button: "left", buttons: 1, clickCount: 1 }); await sleep(30); await mouse("mouseReleased", p[0], p[1], { button: "left", clickCount: 1 }); await sleep(150); };
  const foto = async n => { const r = await kirim("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, `_layar-${n}.png`), Buffer.from(r.result.data, "base64")); };
  // tunggu pratinjau baru selesai (src gambar berganti & info terisi)
  let srcLama = "";
  const tunggu = async () => { for (let k = 0; k < 40; k++) { const s = await js(`(() => { const i = document.querySelector("#cp-gambar img"); return i && i.complete && i.naturalWidth ? i.src : ""; })()`); if (s && s !== srcLama) { srcLama = s; await sleep(100); return true; } await sleep(250); } return false; };
  const ukur = () => js(`(() => { const i = document.querySelector("#cp-gambar img"), c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let bawah = 0, terbawah = 0; for (let y = 0; y < c.height; y++) for (let k = 0; k < c.width; k++) { const p = (y * c.width + k) * 4; if (d[p] < 200) { terbawah = y / c.height; if (y >= c.height * .9) bawah++; } } const r = i.getBoundingClientRect(), b = document.querySelector("#cp-gambar").getBoundingClientRect(); return { rasio: i.naturalWidth / i.naturalHeight, bawah, terbawah: +terbawah.toFixed(3), info: document.querySelector("#cp-info").textContent, muat: r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1, sebelum: document.querySelector("#cp-sebelum").disabled, berikut: document.querySelector("#cp-berikut").disabled }; })()`);
  const pilih = async (nama, nilai) => { await js(`(() => { const e = document.querySelector('dialog[open] [name="${nama}"]'); e.value = ${JSON.stringify(nilai)}; e.dispatchEvent(new Event("change", { bubbles: true })); })()`); return tunggu(); };
  const radio = async (nama, nilai) => { await klik(`dialog[open] input[name="${nama}"][value="${nilai}"]`); return tunggu(); };

  for (let k = 0; k < 40 && !(await js(`!!(window.PK && PK.app && PK.info && PK.info.versi)`)); k++) await sleep(250); // tunggu aplikasi selesai dimuat
  const s0 = sementara();
  await js(`PK.app.bukaBerkas(${JSON.stringify(join(here, "contoh.pdf"))})`); await sleep(1500);
  await klik('.qat-btn[data-aksi="cetak"]');
  ok("pratinjau tampil", await tunggu());
  let u = await ukur();
  ok("A4 tegak: lembar utuh, tidak terpotong (rasio 210:297)", Math.abs(u.rasio - 210 / 297) < 0.01, u);
  ok("A4 tegak: bagian bawah halaman ikut terlihat", u.bawah > 20, u.bawah);
  ok("pratinjau muat di kotaknya", u.muat);
  ok("lembar 1: tombol kiri mati, kanan hidup", u.sebelum && !u.berikut, u.info);
  await foto("cetak-a4");
  await klik("#cp-berikut"); await tunggu(); u = await ukur();
  ok("tombol kanan: lembar 2", /^Lembar 2 dari 5/.test(u.info) && /hal\. 2/.test(u.info) && !u.sebelum, u.info);
  for (let k = 0; k < 3; k++) { await klik("#cp-berikut"); await tunggu(); }
  u = await ukur(); ok("lembar terakhir: tombol kanan mati", /^Lembar 5 dari 5/.test(u.info) && u.berikut && !u.sebelum, u.info);
  await klik("#cp-sebelum"); await tunggu(); u = await ukur(); ok("tombol kiri: kembali ke lembar 4", /^Lembar 4 dari 5/.test(u.info), u.info);
  for (const [k, w, h] of [["F4", 215, 330], ["Letter", 215.9, 279.4], ["Legal", 215.9, 355.6], ["A5", 148, 210], ["A3", 297, 420], ["A4", 210, 297]]) {
    await pilih("kertas", k); u = await ukur(); if (k === "Legal") await foto("cetak-legal");
    ok(`kertas ${k}: bentuk pratinjau ${w}×${h}, lembar tetap 4`, Math.abs(u.rasio - w / h) < 0.01 && u.muat && u.terbawah > (h / w > 1.5 ? 0.8 : 0.88) && /^Lembar 4 dari 5/.test(u.info) && u.info.includes(k + " potret"), u);
  }
  await radio("orientasi", "lanskap"); u = await ukur();
  ok("Mendatar: bentuk lembar lanskap 297×210", Math.abs(u.rasio - 297 / 210) < 0.01 && u.muat && u.info.includes("lanskap"), u);
  await foto("cetak-lanskap");
  await radio("orientasi", "otomatis");
  await radio("perLembar", "2"); u = await ukur();
  ok("2 per lembar: 3 lembar, lembar 3 berisi hal. 5 saja", /^Lembar 3 dari 3/.test(u.info) && /hal\. 5 ·/.test(u.info) && u.berikut, u.info);
  await klik("#cp-sebelum"); await tunggu(); u = await ukur();
  ok("2 per lembar: lembar 2 = hal. 3, 4", /^Lembar 2 dari 3/.test(u.info) && /hal\. 3, 4/.test(u.info), u.info);
  await radio("perLembar", "4"); u = await ukur();
  ok("4 per lembar: lembar ke-2 dari 2 (5 halaman)", /^Lembar 2 dari 2/.test(u.info), u.info);
  await radio("perLembar", "1");
  await radio("apa", "rentang"); await pilih("rentang", "2-3"); u = await ukur();
  ok("rentang 2-3: posisi disesuaikan ke lembar terakhir yang ada", /dari 2/.test(u.info) && u.berikut, u.info);
  await pilih("rentang", "9-12"); await sleep(600);
  ok("rentang tidak valid: pesan & tombol mati", await js(`document.querySelector("#cp-info").textContent.includes("tidak valid") && document.querySelector("#cp-sebelum").disabled && document.querySelector("#cp-berikut").disabled`));
  await pilih("rentang", "1-5");
  // klik cepat beruntun tidak boleh membuat nomor lembar kacau
  for (let k = 0; k < 4; k++) { await klik("#cp-berikut"); }
  await tunggu(); await sleep(800); u = await ukur();
  ok("klik kanan cepat beruntun: tetap di dalam batas", /^Lembar \d dari 5/.test(u.info) && !/Lembar [6-9]/.test(u.info), u.info);
  await kirim("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await kirim("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await sleep(800);
  ok("dialog tertutup", !(await js(`!!document.querySelector("dialog[open]")`)));
  await sleep(1500);
  ok("folder sementara pratinjau dibersihkan", sementara() <= s0, { sebelum: s0, sesudah: sementara() });
  ok("tidak ada galat JavaScript", galat.length === 0, galat.slice(0, 3).join(" | "));
} catch (e) { ok("uji berjalan sampai selesai", false, e.message); }
finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(800); try { rmSync(data, { recursive: true, force: true }); } catch {} console.log(`\nLulus ${lulus}, gagal ${gagal}`); process.exit(gagal ? 1 : 0); }
