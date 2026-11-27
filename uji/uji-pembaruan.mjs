// Uji pembaruan aplikasi dengan server tiruan lokal + mouse sungguhan (CDP). Installer tidak dijalankan (GARUDAPDF_PEMBARUAN_UJI).
// Jalankan: node uji/uji-pembaruan.mjs   (UJI_EXE=... untuk aplikasi terpasang)
import { keLuarLayar } from "./jendela-cdp.mjs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9466;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (nama, kondisi, info = "") => { console.log((kondisi ? "OK    " : "GAGAL ") + nama, info === "" ? "" : typeof info === "string" ? info : JSON.stringify(info)); if (kondisi) lulus++; else { gagal++; process.exitCode = 1; } };

// ---- server tiruan
const installer = Buffer.concat([Buffer.from("MZ"), randomBytes(3 * 1024 * 1024)]);
const sha = createHash("sha256").update(installer).digest("hex");
let mode = "baru"; // baru | sama | rusak | html | lambat | mati
const versiApp = JSON.parse(readFileSync(join(AKAR, "package.json"), "utf8")).version;
const server = createServer((req, res) => {
  if (mode === "mati") { req.socket.destroy(); return; }
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/versi.json") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ versi: mode === "sama" ? versiApp : "99.0.0", tanggal: "9 Nov 2026", catatan: ["Perbaikan uji satu", "Fitur <b>uji</b> dua"], unduh: `http://127.0.0.1:${server.address().port}/setup.exe`, sha256: mode === "rusak" ? "0".repeat(64) : sha, ukuran: installer.length }));
    return;
  }
  if (u.pathname === "/setup.exe") {
    if (mode === "html") { res.setHeader("content-type", "text/html"); res.end("<html>periksa virus</html>"); return; }
    res.setHeader("content-type", "application/octet-stream"); res.setHeader("content-length", installer.length);
    if (mode !== "lambat") { res.end(installer); return; }
    let i = 0; const t = setInterval(() => { if (i >= installer.length || res.destroyed) { clearInterval(t); res.end(); return; } res.write(installer.subarray(i, i + 32768)); i += 32768; }, 120);
    req.on("close", () => clearInterval(t));
    return;
  }
  res.statusCode = 404; res.end();
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const URLM = `http://127.0.0.1:${server.address().port}/versi.json`;

const data = mkdtempSync(join(tmpdir(), "garudapdf-pembaruan-"));
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ tema: "terang", mode: "satu", zoom: "halaman", panel: "" }));
writeFileSync(join(data, "terbaru.json"), JSON.stringify({ daftar: [] }));
const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling"],
  { stdio: "ignore", env: { ...process.env, GARUDAPDF_PEMBARUAN: URLM, GARUDAPDF_PEMBARUAN_UJI: "1" } });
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
  await kirim("Runtime.enable"); await kirim("Emulation.setFocusEmulationEnabled", { enabled: true }); // jendela uji di luar layar tidak punya fokus keyboard
  await kirim("Emulation.setDeviceMetricsOverride", { width: 1366, height: 820, deviceScaleFactor: 1, mobile: false });
  // jendela uji digeser ke luar layar (sambungan CDP browser): mouse asli pemakai yang lewat tidak ikut terbaca
  if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");
  const mouse = (type, x, y, t = {}) => kirim("Input.dispatchMouseEvent", { type, x, y, ...t });
  const klikXY = async (x, y) => { await mouse("mouseMoved", x, y); await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: 1 }); await sleep(30); await mouse("mouseReleased", x, y, { button: "left", clickCount: 1 }); await sleep(200); };
  const pusat = sel => js(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find(x => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const klik = async sel => { const p = await pusat(sel); if (!p) throw new Error("tidak tampak: " + sel); await klikXY(p[0], p[1]); };
  const foto = async n => { const r = await kirim("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, `_layar-${n}.png`), Buffer.from(r.result.data, "base64")); };
  const tunggu2 = async (ex, maks = 15000) => { for (let t = 0; t < maks; t += 250) { if (await js(ex)) return true; await sleep(250); } return false; };
  const toast = () => js(`[...document.querySelectorAll(".toast")].map(t => t.textContent).join(" | ")`);
  const bukaTentang = async () => { if (await js(`document.querySelector("#backstage").hidden`)) await klik('.rtab[data-rtab="berkas"]'); await sleep(300); await klik('.bs-item[data-bs="tentang"]'); await sleep(300); };
  const tutupBerkas = async () => { if (!(await js(`document.querySelector("#backstage").hidden`))) { await klik('.rtab[data-rtab="berkas"]'); await sleep(300); } };
  const unduhan = () => readdirSync(tmpdir()).filter(n => /^GarudaPDF-Setup-99\.0\.0\.exe/.test(n));
  for (const n of unduhan()) rmSync(join(tmpdir(), n), { force: true });

  // 1. otomatis saat dibuka
  ok("pemberitahuan versi baru muncul sendiri", await tunggu2(`!document.querySelector("#pita-baru").hidden`), await js(`document.querySelector("#pita-baru-teks").textContent`));
  ok("pemberitahuan menyebut versinya", (await js(`document.querySelector("#pita-baru-teks").textContent`)).includes("99.0.0"));
  await foto("pembaruan-pita");
  await klik("#pita-baru-lihat"); await sleep(400);
  const isi = await js(`document.querySelector("dialog[open]") ? document.querySelector("dialog[open]").innerText : ""`);
  ok("dialog: versi terpasang & baru, catatan, ukuran", isi.includes(versiApp) && isi.includes("99.0.0") && isi.includes("Perbaikan uji satu") && isi.includes("MB"), isi.slice(0, 200));
  ok("dialog: catatan tidak dijalankan sebagai HTML", await js(`!document.querySelector("dialog[open] .pb-catatan b") && document.querySelector("dialog[open] .pb-catatan").textContent.includes("<b>")`));
  await foto("pembaruan-dialog");
  // 2. dokumen belum tersimpan: ditahan
  await js(`(async () => { const t = await PK.app.bukaBerkas(${JSON.stringify(join(here, "contoh.pdf"))}); })()`).catch(() => {});
  await sleep(1500); await js(`PK.setKotor(PK.tab, true)`);
  await klik('dialog[open] button[value="ok"]'); await sleep(600);
  ok("dokumen belum disimpan: pembaruan ditahan", (await toast()).includes("Simpan dulu") && unduhan().length === 0, await toast());
  await js(`PK.setKotor(PK.tab, false)`);
  // 3. unduh utuh + pasang (mode uji)
  await klik("#pita-baru-lihat"); await sleep(400); await klik('dialog[open] button[value="ok"]');
  ok("kemajuan unduhan tampil", await tunggu2(`!document.querySelector("#kemajuan").hidden || !!document.querySelector('dialog[open] button[value="ok"]')`, 8000));
  ok("unduhan selesai: dialog siap dipasang", await tunggu2(`(document.querySelector("dialog[open]") || {}).innerText && document.querySelector("dialog[open]").innerText.includes("siap dipasang")`, 20000));
  const berkas = join(tmpdir(), "GarudaPDF-Setup-99.0.0.exe");
  ok("berkas unduhan utuh (SHA-256 sama)", existsSync(berkas) && createHash("sha256").update(readFileSync(berkas)).digest("hex") === sha);
  await foto("pembaruan-siap");
  await klik('dialog[open] button[value="ok"]'); await sleep(600);
  ok("Tutup & pasang: installer dijalankan (mode uji: hanya dilaporkan)", (await toast()).includes("installer siap"), await toast());
  // 4. sidik rusak
  rmSync(berkas, { force: true }); mode = "rusak";
  await bukaTentang(); await klik("#btn-cek-pembaruan"); await sleep(1000);
  ok("periksa manual: dialog terbuka sendiri bila ada versi baru", await js(`!!document.querySelector("dialog[open]")`));
  await klik('dialog[open] button[value="ok"]');
  ok("sidik SHA-256 berbeda: ditolak dengan pesan jelas", await tunggu2(`[...document.querySelectorAll(".toast")].some(t => /SHA-256/.test(t.textContent))`, 20000), await toast());
  ok("sidik berbeda: berkas tidak disimpan", !existsSync(berkas) && !existsSync(berkas + ".part"));
  // 5. tautan bukan berkas
  mode = "html"; await sleep(500); await klik("#btn-cek-pembaruan"); await sleep(1000); await klik('dialog[open] button[value="ok"]');
  ok("tautan ke halaman web, bukan installer: ditolak", await tunggu2(`[...document.querySelectorAll(".toast")].some(t => /tidak langsung/.test(t.textContent))`, 10000), await toast());
  // 6. batal di tengah unduhan
  mode = "lambat"; await sleep(500); await klik("#btn-cek-pembaruan"); await sleep(1000); await klik('dialog[open] button[value="ok"]');
  await tunggu2(`!document.querySelector("#kemajuan").hidden`, 5000); await sleep(1500);
  const sebagian = await js(`document.querySelector("#kemajuan-pesan").textContent`);
  ok("kemajuan menyebut MB", /MB/.test(sebagian), sebagian);
  await foto("pembaruan-unduh");
  await klik("#kemajuan-batal");
  ok("Batal menghentikan unduhan", await tunggu2(`[...document.querySelectorAll(".toast")].some(t => /dibatalkan/.test(t.textContent))`, 8000), await toast());
  await sleep(500); ok("Batal: sisa unduhan dibersihkan", !existsSync(berkas) && !existsSync(berkas + ".part"));
  // 7. sudah terbaru, offline
  mode = "sama"; await bukaTentang(); await klik("#btn-cek-pembaruan"); await sleep(1200);
  ok("versi sama: 'sudah memakai versi terbaru'", (await js(`document.querySelector("#pembaruan-status").textContent`)).includes("versi terbaru") && !(await js(`!!document.querySelector("dialog[open]")`)), await js(`document.querySelector("#pembaruan-status").textContent`));
  ok("versi sama: pemberitahuan hilang", await js(`document.querySelector("#pita-baru").hidden`));
  mode = "mati"; await klik("#btn-cek-pembaruan"); await sleep(2500);
  ok("tanpa internet: pesan ramah", (await js(`document.querySelector("#pembaruan-status").textContent`)).includes("Tidak bisa terhubung"), await js(`document.querySelector("#pembaruan-status").textContent`));
  await foto("pembaruan-tentang");
  // 8. matikan otomatis
  await klik("#cek-pembaruan-otomatis"); await sleep(600);
  ok("matikan pemeriksaan otomatis: tersimpan", (await js(`PK.pengaturan.cekPembaruan`)) === false);
  await tutupBerkas();
  ok("tidak ada galat JavaScript", galatHalaman.length === 0, galatHalaman.slice(0, 3).join(" || "));
} catch (e) { ok("uji berjalan sampai selesai", false, e.message); }
finally {
  try { ws && ws.close(); } catch {}
  proc.kill(); server.close(); await sleep(800);
  try { rmSync(data, { recursive: true, force: true }); } catch {}
  for (const n of readdirSync(tmpdir()).filter(n => /^GarudaPDF-Setup-99\.0\.0\.exe/.test(n))) rmSync(join(tmpdir(), n), { force: true });
  console.log(`\nLulus ${lulus}, gagal ${gagal}`);
  process.exit(gagal ? 1 : 0);
}
