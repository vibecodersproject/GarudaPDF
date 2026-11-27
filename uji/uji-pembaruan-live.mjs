// Uji pembaruan terhadap situs & Drive SUNGGUHAN pada aplikasi terpasang:
//  1) versi.json live dibaca → aplikasi 3.6.0 menjawab "sudah memakai versi terbaru"
//  2) manifes tiruan yang menyalin versi.json live tetapi bernomor 99.0.0 → installer sungguhan diunduh dari Drive dan sidiknya cocok
//     (GARUDAPDF_PEMBARUAN_UJI: installer tidak dijalankan). Jalankan: node uji/uji-pembaruan-live.mjs
import { keLuarLayar } from "./jendela-cdp.mjs";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, rmSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EXE = process.env.UJI_EXE || "C:\\Program Files\\GarudaPDF\\GarudaPDF.exe", LIVE = "https://vibecoder-rizki.rizkiismadani.workers.dev/garudapdf/versi.json";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0;
const ok = (n, k, i = "") => { console.log((k ? "OK    " : "GAGAL ") + n, typeof i === "string" ? i : JSON.stringify(i)); if (!k) { gagal++; process.exitCode = 1; } };
const live = await (await fetch(LIVE + "?t=" + Date.now())).json();
const server = createServer((q, s) => { s.setHeader("content-type", "application/json"); s.end(JSON.stringify({ ...live, versi: "99.0.0" })); });
await new Promise(r => server.listen(0, "127.0.0.1", r));

async function jalankan(urlManifes, port, isi) {
  const data = mkdtempSync(join(tmpdir(), "garudapdf-live-"));
  writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", panel: "" }));
  const env = { ...process.env, GARUDAPDF_PEMBARUAN_UJI: "1" }; if (urlManifes) env.GARUDAPDF_PEMBARUAN = urlManifes; else delete env.GARUDAPDF_PEMBARUAN;
  const proc = spawn(EXE, [`--user-data-dir=${data}`, `--remote-debugging-port=${port}`, "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-background-timer-throttling"], { stdio: "ignore", env });
  let ws;
  try {
    let hal; for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
    ws = new WebSocket(hal.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r, { once: true }));
    let id = 0; const t = new Map(); ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && t.has(m.id)) { t.get(m.id)(m); t.delete(m.id); } });
    const kirim = (method, params = {}) => new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
    const js = async ex => (await new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method: "Runtime.evaluate", params: { expression: ex, awaitPromise: true, returnByValue: true } })); })).result.result.value;
    // jendela uji digeser ke luar layar (sambungan CDP browser): mouse asli pemakai yang lewat tidak ikut terbaca
    if (!(await keLuarLayar(js))) console.log("(peringatan: jendela uji tidak bisa digeser ke luar layar)");
    await sleep(2500);
    await isi(js);
  } finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(800); try { rmSync(data, { recursive: true, force: true }); } catch {} }
}

await jalankan(null, 9471, async js => {
  const h = await js(`window.pdfku.pembaruan.cek()`);
  ok("situs live: versi.json terbaca", h.ok && h.versi === live.versi, { versi: h.versi, sekarang: h.versiSekarang });
  ok("aplikasi 3.6.0: tidak ada pemberitahuan palsu", h.ok && !h.ada);
});
await jalankan(`http://127.0.0.1:${server.address().port}/v.json`, 9472, async js => {
  const h = await js(`window.pdfku.pembaruan.cek()`);
  ok("versi lebih baru terdeteksi", h.ok && h.ada, h.versi);
  const t0 = Date.now();
  let hasil; try { hasil = await js(`window.pdfku.pembaruan.unduh().then(r => ({ ok: true, ...r })).catch(e => ({ ok: false, pesan: String(e.message || e) }))`); } catch (e) { hasil = { ok: false, pesan: e.message }; }
  ok("installer sungguhan diunduh dari Drive dan sidik SHA-256 cocok", hasil && hasil.ok, { ...hasil, detik: Math.round((Date.now() - t0) / 1000) });
  const p = await js(`window.pdfku.pembaruan.pasang()`);
  ok("siap dipasang (mode uji: installer tidak dijalankan)", p && p.uji && existsSync(p.path), p);
});
for (const n of readdirSync(tmpdir()).filter(n => /^GarudaPDF-Setup-99\.0\.0\.exe/.test(n))) rmSync(join(tmpdir(), n), { force: true });
server.close();
console.log(gagal ? `\n${gagal} gagal` : "\nSemua lulus");
process.exit(gagal ? 1 : 0);
