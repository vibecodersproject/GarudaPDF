// Pembaruan GarudaPDF: membaca versi.json di situs Vibe Coders, mengunduh installer, memeriksa sidik SHA-256, lalu menjalankannya.
// Tidak ada data pengguna yang dikirim: hanya satu permintaan GET ke berkas versi dan (bila disetujui) ke berkas installer.
const { app, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");

const URL_MANIFES = process.env.GARUDAPDF_PEMBARUAN || "https://vibecoder-rizki.rizkiismadani.workers.dev/garudapdf/versi.json";
const MODE_UJI_PASANG = !!process.env.GARUDAPDF_PEMBARUAN_UJI; // uji: installer tidak dijalankan, aplikasi tidak ditutup

let manifes = null, berkasSiap = null, pengendali = null;

function angkaVersi(v) { return String(v || "").replace(/^v/i, "").split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0); }
function lebihBaru(a, b) {
  const x = angkaVersi(a), y = angkaVersi(b);
  for (let i = 0; i < 3; i++) { if (x[i] !== y[i]) return x[i] > y[i]; }
  return false;
}

async function cek() {
  const sekarang = app.getVersion();
  let res;
  try { res = await net.fetch(URL_MANIFES + (URL_MANIFES.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store", signal: AbortSignal.timeout(10000) }); }
  catch { return { ok: false, alasan: "offline", versiSekarang: sekarang }; }
  if (!res.ok) return { ok: false, alasan: "server", versiSekarang: sekarang };
  let m; try { m = await res.json(); } catch { return { ok: false, alasan: "server", versiSekarang: sekarang }; }
  if (!m || typeof m.versi !== "string" || typeof m.unduh !== "string" || !/^https?:\/\//.test(m.unduh) || !/^[0-9a-f]{64}$/i.test(m.sha256 || "")) return { ok: false, alasan: "server", versiSekarang: sekarang };
  manifes = { versi: m.versi, tanggal: m.tanggal || "", catatan: Array.isArray(m.catatan) ? m.catatan.map(String).slice(0, 20) : [], unduh: m.unduh, sha256: m.sha256.toLowerCase(), ukuran: +m.ukuran || 0, halaman: m.halaman || "" };
  return { ok: true, versiSekarang: sekarang, ada: lebihBaru(manifes.versi, sekarang), ...manifes, siap: siapUntuk(manifes) };
}

// installer yang sudah diunduh hanya dipakai bila masih ada dan sidiknya sama dengan versi yang diterbitkan sekarang
function siapUntuk(m) { return !!(berkasSiap && berkasSiap.versi === m.versi && berkasSiap.sha256 === m.sha256 && fs.existsSync(berkasSiap.path)); }
function sha256Berkas(p) {
  return new Promise((ok, gagal) => { const h = crypto.createHash("sha256"); fs.createReadStream(p).on("data", d => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", gagal); });
}

// kemajuan(n, total): byte terunduh
async function unduh(kemajuan) {
  if (!manifes) throw new Error("Periksa pembaruan dulu");
  const m = manifes, tujuan = path.join(app.getPath("temp"), `GarudaPDF-Setup-${m.versi.replace(/[^0-9A-Za-z.-]/g, "")}.exe`);
  // sudah pernah diunduh utuh: pakai lagi
  berkasSiap = null;
  if (fs.existsSync(tujuan) && (await sha256Berkas(tujuan)) === m.sha256) { berkasSiap = { versi: m.versi, sha256: m.sha256, path: tujuan }; return { path: tujuan }; }
  pengendali = new AbortController();
  const sementara = tujuan + ".part";
  try {
    const res = await net.fetch(m.unduh, { signal: pengendali.signal, cache: "no-store" });
    if (!res.ok) throw new Error("Server unduhan menjawab " + res.status);
    if (/text\/html/i.test(res.headers.get("content-type") || "")) throw new Error("Tautan unduhan tidak langsung ke berkas installer");
    const total = +res.headers.get("content-length") || m.ukuran || 0;
    const tulis = fs.createWriteStream(sementara), h = crypto.createHash("sha256"), baca = res.body.getReader();
    let n = 0, terakhir = 0;
    for (;;) {
      const { done, value } = await baca.read();
      if (done) break;
      h.update(value); n += value.length;
      if (!tulis.write(value)) await new Promise(r => tulis.once("drain", r));
      if (Date.now() - terakhir > 150) { terakhir = Date.now(); kemajuan(n, total); }
    }
    await new Promise((ok, gagal) => tulis.end(e => e ? gagal(e) : ok()));
    kemajuan(n, total);
    if (h.digest("hex") !== m.sha256) throw new Error("Berkas unduhan tidak sama dengan yang diterbitkan (sidik SHA-256 berbeda). Coba lagi nanti.");
    fs.renameSync(sementara, tujuan);
    berkasSiap = { versi: m.versi, sha256: m.sha256, path: tujuan };
    return { path: tujuan };
  } catch (e) {
    try { fs.rmSync(sementara, { force: true }); } catch {}
    if (pengendali && pengendali.signal.aborted) throw new Error("Unduhan dibatalkan");
    throw e;
  } finally { pengendali = null; }
}
function batal() { if (pengendali) pengendali.abort(); }

// jalankan installer sedikit tertunda, agar GarudaPDF sempat tertutup dulu (installer menolak menimpa aplikasi yang masih jalan)
async function pasang() {
  if (!berkasSiap || !fs.existsSync(berkasSiap.path)) throw new Error("Installer belum diunduh. Buka lagi pembaruan untuk mengunduhnya.");
  if ((await sha256Berkas(berkasSiap.path)) !== berkasSiap.sha256) { berkasSiap = null; throw new Error("Installer yang diunduh berubah atau rusak. Buka lagi pembaruan untuk mengunduh ulang."); }
  if (MODE_UJI_PASANG) return { uji: true, path: berkasSiap.path };
  const p = berkasSiap.path.replace(/"/g, "");
  spawn("cmd.exe", ["/d", "/c", `ping -n 3 127.0.0.1 >nul & start "" "${p}"`], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  return { uji: false };
}

module.exports = { cek, unduh, batal, pasang, lebihBaru };
