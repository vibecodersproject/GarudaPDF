// Uji jendela kecil (Win + panah ke separuh / seperempat layar): jendela benar-benar bisa dikecilkan, pita otomatis
// disembunyikan saat pendek, halaman tetap muat (zoom Pas halaman), semua tab pita tetap bisa diklik. Jalankan: node uji/uji-jendela.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { aturJendela } from "./jendela-cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url)), AKAR = join(here, ".."), PORT = 9485;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let gagal = 0, lulus = 0;
const ok = (n, k, i = "") => { console.log((k ? "OK    " : "GAGAL ") + n, i === "" ? "" : typeof i === "string" ? i : JSON.stringify(i)); if (k) lulus++; else { gagal++; process.exitCode = 1; } };
const data = mkdtempSync(join(tmpdir(), "garudapdf-jendela-"));
writeFileSync(join(data, "pengaturan.json"), JSON.stringify({ cekPembaruan: false, tema: "terang", mode: "satu", zoom: "halaman", panel: "" }));
const proc = spawn(process.env.UJI_EXE || join(AKAR, "node_modules", "electron", "dist", "electron.exe"), [...(process.env.UJI_EXE ? [] : [AKAR]), `--user-data-dir=${data}`, `--remote-debugging-port=${PORT}`, "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"], { stdio: "ignore" });
let ws;
try {
  let hal; for (let i = 0; i < 60 && !hal; i++) { await sleep(500); try { hal = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find(t => t.type === "page" && /index\.html/.test(t.url)); } catch {} }
  ws = new WebSocket(hal.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener("open", r, { once: true }));
  let id = 0; const t = new Map(), galat = []; ws.addEventListener("message", ev => { const m = JSON.parse(ev.data); if (m.id && t.has(m.id)) { t.get(m.id)(m); t.delete(m.id); } else if (m.method === "Runtime.exceptionThrown") galat.push(m.params.exceptionDetails.exception?.description); });
  const kirim = (method, params = {}) => new Promise(r => { const i = ++id; t.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async ex => { const r = await kirim("Runtime.evaluate", { expression: ex, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(ex.slice(0, 80) + " :: " + r.result.exceptionDetails.exception?.description); return r.result.result.value; };
  await kirim("Runtime.enable");
  for (let k = 0; k < 40 && !(await js(`!!(window.PK && PK.app && PK.info && PK.info.versi)`)); k++) await sleep(250);
  // ukuran jendela berubah tidak seketika: tunggu sampai ukuran dari Windows (getBounds) & ukuran halaman stabil
  const ukur = async (lebar, tinggi) => {
    await aturJendela(js, { x: -3000, y: 0, width: lebar, height: tinggi });
    let lalu = "", b;
    for (let k = 0; k < 40; k++) { await sleep(200); b = await aturJendela(js, null); const iw = await js("innerWidth"), ih = await js("innerHeight"); const kini = JSON.stringify([b.width, b.height, iw, ih]); if (kini === lalu && Math.abs(iw - b.width) < 40 && Math.abs(ih - b.height) < 40) break; lalu = kini; }
    await sleep(500);
    return { w: b.width, h: b.height, iw: await js("innerWidth"), ih: await js("innerHeight") };
  };
  const luber = () => js(`[...document.querySelectorAll("body *")].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== "fixed" && !e.closest(".ribbon-panels,.ribbon-tabs,#doctabs-daftar,.halaman-wadah,dialog")).slice(0, 6).map(e => e.tagName + "." + (e.className || e.id) + " r=" + Math.round(e.getBoundingClientRect().right))`);
  const foto = async n => { const r = await kirim("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, `_layar-${n}.png`), Buffer.from(r.result.data, "base64")); };
  await ukur(1280, 760);
  await js(`PK.app.bukaBerkas(${JSON.stringify(join(here, "contoh.pdf"))})`); await sleep(1500);
  const keadaan = () => js(`(() => { const p = document.querySelector("#penampil").getBoundingClientRect(), h = PK.tab.el[PK.tab.current].getBoundingClientRect(), q = [...document.querySelectorAll(".qat-btn")].every(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth && r.width > 0; }); return { lipat: document.querySelector(".ribbon").classList.contains("lipat"), penampilH: Math.round(p.height), halamanMuat: h.height <= p.height + 1 && h.width <= p.width + 1, halamanH: Math.round(h.height), lebarHal: Math.round(h.width), qat: q, luapX: document.documentElement.scrollWidth - innerWidth }; })()`);
  for (const [nama, lebar, tinggi] of [["separuh layar (640×752)", 640, 752], ["seperempat layar (640×376)", 640, 376], ["terkecil (400×300)", 400, 300]]) {
    const u = await ukur(lebar, tinggi);
    ok(`${nama}: jendela mau dikecilkan`, Math.abs(u.w - lebar) <= 2 && Math.abs(u.h - tinggi) <= 2, u);
    if ((await keadaan()).luapX > 0) console.log("      meluber:", await luber());
    const k = await keadaan();
    ok(`${nama}: halaman muat di layar (Pas halaman)`, k.halamanMuat && k.penampilH > 60, k);
    ok(`${nama}: tidak ada geser ke samping, tombol cepat terlihat`, k.luapX <= 0 && k.qat, k);
    if (tinggi < 520) ok(`${nama}: pita disembunyikan sendiri`, k.lipat, k);
    await foto("jendela-" + lebar + "x" + tinggi);
  }
  // klik tab pita saat tersembunyi: pita muncul, tombolnya bisa diklik
  await ukur(640, 376);
  const r = await js(`(() => { const b = document.querySelector('.rtab[data-rtab="edit"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  await kirim("Input.dispatchMouseEvent", { type: "mousePressed", x: r[0], y: r[1], button: "left", buttons: 1, clickCount: 1 }); await kirim("Input.dispatchMouseEvent", { type: "mouseReleased", x: r[0], y: r[1], button: "left", clickCount: 1 }); await sleep(400);
  ok("jendela pendek: klik tab Edit menampilkan pitanya", !(await js(`document.querySelector(".ribbon").classList.contains("lipat")`)) && await js(`document.querySelector('[data-rpanel="edit"]').getClientRects().length > 0`));
  const u2 = await ukur(1100, 700);
  const k2 = await keadaan();
  ok("dibesarkan lagi: pita kembali tampil, halaman muat", !k2.lipat && k2.halamanMuat, { u2, k2 });
  const u3 = await ukur(300, 200);
  ok("lebih kecil dari batas: Windows menahan di 400×300", u3.w >= 398 && u3.h >= 298, u3);
  ok("tidak ada galat JavaScript", galat.length === 0, galat.slice(0, 3).join(" | "));
} catch (e) { ok("uji berjalan sampai selesai", false, e.message); }
finally { try { ws && ws.close(); } catch {} proc.kill(); await sleep(800); try { rmSync(data, { recursive: true, force: true }); } catch {} console.log(`\nLulus ${lulus}, gagal ${gagal}`); process.exit(gagal ? 1 : 0); }
