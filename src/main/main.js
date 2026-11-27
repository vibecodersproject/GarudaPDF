// Proses utama GarudaPDF (dulu Eagle PDF, PDFku): jendela, dialog berkas, berkas terbaru, pengaturan, jembatan ke mesin PDF.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { Worker } = require("node:worker_threads");

const ARGS = process.argv.slice(app.isPackaged ? 1 : 2);
const MODE_UJI = ARGS[0] === "--uji-screenshot";
// mode uji memakai data & kunci instans sendiri: tidak membaca pengaturan pengguna dan tidak menumpang ke GarudaPDF
// yang sedang dibuka pengguna (dulu berkas uji bisa terbuka di jendela pengguna)
if (MODE_UJI) app.setPath("userData", path.join(require("node:os").tmpdir(), "garudapdf-uji"));
const berkasAwal = (MODE_UJI ? ARGS.slice(1, 2) : ARGS).filter(a => /\.pdf$/i.test(a) && fs.existsSync(a));
// --ke-pdf <berkas> (dari menu klik kanan Explorer): ubah gambar/Office jadi PDF lalu buka
const kePdfAwal = (() => { const k = ARGS.indexOf("--ke-pdf"); return k >= 0 ? ARGS.slice(k + 1).filter(a => fs.existsSync(a)) : []; })();
const antrianKePdf = []; let antrianKePdfTimer = null;

// ---------- penyimpanan kecil (JSON di userData) ----------
function jalurData(nama) { return path.join(app.getPath("userData"), nama); }
function bacaJSON(nama, bawaan) {
  try { return { ...bawaan, ...JSON.parse(fs.readFileSync(jalurData(nama), "utf8")) }; } catch { return { ...bawaan }; }
}
function tulisJSON(nama, data) {
  try { fs.mkdirSync(app.getPath("userData"), { recursive: true }); fs.writeFileSync(jalurData(nama), JSON.stringify(data, null, 2)); } catch {}
}
// pindahan dari nama lama (Eagle PDF, lalu PDFku): pengaturan (termasuk tanda tangan & stempel tersimpan), berkas terbaru, dan data OCR
// disalin sekali saat GarudaPDF pertama kali dibuka. Folder lama tidak dihapus.
(function pindahDariNamaLama() {
  if (MODE_UJI) return;
  const baru = app.getPath("userData");
  const lama = ["Eagle PDF", "PDFku"].map(n => path.join(app.getPath("appData"), n)).find(d => fs.existsSync(path.join(d, "pengaturan.json")));
  if (!lama || fs.existsSync(path.join(baru, "pengaturan.json"))) return;
  try {
    fs.mkdirSync(baru, { recursive: true });
    for (const n of ["pengaturan.json", "terbaru.json"]) if (fs.existsSync(path.join(lama, n))) fs.copyFileSync(path.join(lama, n), path.join(baru, n));
    if (fs.existsSync(path.join(lama, "tessdata"))) fs.cpSync(path.join(lama, "tessdata"), path.join(baru, "tessdata"), { recursive: true });
    // warna aksen ungu bawaan PDFku diganti oranye GarudaPDF (warna pilihan lain dibiarkan)
    const jp = path.join(baru, "pengaturan.json");
    if (fs.existsSync(jp)) { const j = JSON.parse(fs.readFileSync(jp, "utf8")); if (!j.aksen || j.aksen === "#5b3fa0") { j.aksen = "#ea580c"; fs.writeFileSync(jp, JSON.stringify(j, null, 2)); } }
  } catch {}
})();
const PENGATURAN_BAWAAN = { tema: "terang", aksen: "#ea580c", malam: false, mode: "terus", zoom: "lebar", pena: { warna: "#e11d48", lebar: 2, opasitas: 1 }, penghapus: 12, jariMenggambar: false, panel: "thumb", dirTerakhir: "" };
let pengaturan = bacaJSON("pengaturan.json", PENGATURAN_BAWAAN);
let terbaru = bacaJSON("terbaru.json", { daftar: [] }).daftar;

function catatTerbaru(p) {
  if (MODE_UJI) return; // berkas uji tidak masuk daftar terbaru pengguna
  const nama = path.basename(p);
  const lama = terbaru.find(x => x.path === p);
  terbaru = [{ path: p, nama, pinned: lama ? lama.pinned : false, at: Date.now() }, ...terbaru.filter(x => x.path !== p)].slice(0, 30);
  tulisJSON("terbaru.json", { daftar: terbaru });
}

// ---------- mesin PDF di worker ----------
let worker, workerSiap, workerHidup = false, generasiWorker = 0;
const tunggu = new Map();
let seq = 1;
function mulaiWorker() {
  const gen = ++generasiWorker;
  const w = new Worker(path.join(__dirname, "engine-worker.mjs"));
  worker = w; workerHidup = false;
  workerSiap = new Promise(res => {
    w.once("message", m => { if (m.siap) { workerHidup = true; res(); } });
  });
  w.on("message", (m) => {
    if (m.siap) return;
    const t = tunggu.get(m.seq);
    if (!t) return;
    tunggu.delete(m.seq);
    m.ok ? t.res(m.hasil) : t.rej(new Error(m.error));
  });
  w.on("error", (e) => { console.error("worker error", e); workerHidup = false; });
  w.on("exit", (c) => {
    if (gen !== generasiWorker) return; // worker lama
    workerHidup = false;
    for (const t of tunggu.values()) t.rej(new Error("Mesin PDF berhenti")); tunggu.clear();
    console.error("mesin PDF berhenti (kode " + c + "), dimulai ulang");
    mulaiWorker();
    if (win && !win.isDestroyed()) win.webContents.send("mesin-restart"); // semua dokumen di mesin hilang; renderer membuka ulang
  });
}
async function mesin(cmd, args) {
  await workerSiap;
  if (!workerHidup) throw new Error("Mesin PDF sedang dimulai ulang, coba lagi");
  return new Promise((res, rej) => {
    const s = seq++;
    tunggu.set(s, { res, rej });
    const transfer = [];
    if (args && args.bytes instanceof ArrayBuffer) transfer.push(args.bytes);
    worker.postMessage({ seq: s, cmd, args }, transfer);
  });
}

// ---------- jendela ----------
let win;
function buatJendela() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 400, minHeight: 300, // cukup kecil untuk Win + panah (separuh/seperempat layar)
    title: "GarudaPDF",
    icon: path.join(__dirname, "..", "..", "build", "icon.png"),
    backgroundColor: "#f3f1f7",
    autoHideMenuBar: true,
    // bilah judul digambar sendiri (logo, tombol cepat, nama berkas); tombol perkecil/perbesar/tutup tetap milik Windows
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#ffffff", symbolColor: "#1f1d24", height: 34 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: !MODE_UJI, // uji tetap berjalan normal walau jendelanya tertutup jendela lain
      spellcheck: false,
    },
  });
  win.setMenuBarVisibility(false);
  ipcMain.removeHandler("jendela:warna");
  ipcMain.handle("jendela:warna", (_e, w) => { try { if (win && !win.isDestroyed()) win.setTitleBarOverlay({ color: w.latar, symbolColor: w.simbol, height: 34 }); } catch {} });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  win.once("ready-to-show", () => { if (!MODE_UJI) win.maximize(); win.show(); });
  win.on("closed", () => { win = null; });
  // tombol X: bila ada dokumen belum disimpan, renderer menanyakan satu per satu (Simpan / Jangan simpan / Batal)
  win.on("close", (e) => {
    if (izinTutup || !adaKotor || MODE_UJI) return;
    e.preventDefault();
    win.webContents.send("minta-tutup");
  });
  if (MODE_UJI) {
    win.webContents.on("console-message", (ev) => console.log("[renderer]", ev.level, ev.message, ev.sourceId ? `(${ev.sourceId}:${ev.lineNumber})` : ""));
    win.webContents.on("render-process-gone", (_e, d) => console.error("render-process-gone", d));
    setTimeout(() => { console.error("uji: batas waktu 60 dtk habis"); tangkapDanKeluar(); }, 60000);
  }
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e) => e.preventDefault()); // seret berkas/tautan tidak boleh mengganti halaman aplikasi
}

const dapatKunci = MODE_UJI || app.requestSingleInstanceLock();
if (!dapatKunci) {
  app.quit();
} else {
  app.on("second-instance", (_e, argv, workingDirectory) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const berkas = argv.slice(1).filter(a => /\.pdf$/i.test(a)).map(a => path.resolve(workingDirectory || process.cwd(), a)).filter(a => fs.existsSync(a));
    if (berkas.length) win.webContents.send("buka-berkas", berkas);
    // Explorer menjalankan satu proses per berkas yang dipilih → kumpulkan dulu ±800 ms, lalu konversi bersama (satu Office, satu pesan)
    const k = argv.indexOf("--ke-pdf");
    if (k >= 0) {
      const d = argv.slice(k + 1).map(a => path.resolve(workingDirectory || process.cwd(), a)).filter(a => fs.existsSync(a));
      antrianKePdf.push(...d);
      clearTimeout(antrianKePdfTimer);
      antrianKePdfTimer = setTimeout(() => { const daftar = [...new Set(antrianKePdf)]; antrianKePdf.length = 0; if (daftar.length && win) win.webContents.send("ke-pdf", daftar); }, 800);
    }
  });
  app.whenReady().then(() => {
    mulaiWorker();
    buatJendela();
    setTimeout(siapkanAkun, 3000);
  });
}

// Bagian per akun Windows yang tidak bisa diurus installer Program Files: installer berjalan sebagai administrator
// (sering akun lain bila pengguna bukan admin), jadi lokasi exe untuk add-in Office (HKCU\Software\GarudaPDF\Exe) dan
// tab "GarudaPDF" di Word/Excel/PowerPoint disiapkan aplikasi sendiri untuk akun yang membukanya.
function siapkanAkun() {
  if (!app.isPackaged || MODE_UJI || process.platform !== "win32") return;
  const { execFile } = require("node:child_process");
  const reg = (args) => execFile("reg.exe", args, { windowsHide: true }, () => {});
  const exe = process.execPath;
  reg(["add", "HKCU\\Software\\GarudaPDF", "/v", "Exe", "/t", "REG_SZ", "/d", exe, "/f"]);
  reg(["add", "HKCU\\Software\\GarudaPDF", "/v", "InstallDir", "/t", "REG_SZ", "/d", path.dirname(exe), "/f"]);
  const sumber = path.join(process.resourcesPath, "office"), ad = process.env.APPDATA;
  if (!ad) return;
  // tab Office nama lama dibuang (gagal bila Office sedang memakainya: dicoba lagi lain kali)
  for (const nama of ["EaglePDF", "PDFku"]) {
    for (const t of [`Microsoft\\Word\\STARTUP\\${nama}.dotm`, `Microsoft\\Excel\\XLSTART\\${nama}.xlam`, `Microsoft\\AddIns\\${nama}.ppam`]) { try { fs.rmSync(path.join(ad, t), { force: true }); } catch {} }
    reg(["delete", `HKCU\\Software\\Microsoft\\Office\\16.0\\PowerPoint\\AddIns\\${nama}`, "/f"]);
    reg(["delete", `HKCU\\Software\\${nama}`, "/f"]);
  }
  if (!fs.existsSync(sumber)) return;
  for (const [berkas, folder] of [["GarudaPDF.dotm", "Microsoft\\Word\\STARTUP"], ["GarudaPDF.xlam", "Microsoft\\Excel\\XLSTART"], ["GarudaPDF.ppam", "Microsoft\\AddIns"]]) {
    const s = path.join(sumber, berkas), t = path.join(ad, folder, berkas);
    try {
      if (!fs.existsSync(s)) continue;
      const a = fs.statSync(s), b = fs.existsSync(t) ? fs.statSync(t) : null;
      if (!b || b.size !== a.size || b.mtimeMs < a.mtimeMs) { fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(s, t); } // gagal bila Office sedang memakainya: dicoba lagi lain kali
    } catch {}
  }
  const ppam = path.join(ad, "Microsoft\\AddIns\\GarudaPDF.ppam");
  if (fs.existsSync(ppam)) {
    reg(["add", "HKCU\\Software\\Microsoft\\Office\\16.0\\PowerPoint\\AddIns\\GarudaPDF", "/v", "Path", "/t", "REG_SZ", "/d", ppam, "/f"]);
    reg(["add", "HKCU\\Software\\Microsoft\\Office\\16.0\\PowerPoint\\AddIns\\GarudaPDF", "/v", "AutoLoad", "/t", "REG_DWORD", "/d", "1", "/f"]);
  }
}
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { try { require("./ocr.js").berhenti(); } catch {} });

// ---------- IPC ----------
ipcMain.handle("app:info", () => ({ versi: app.getVersion(), nama: "GarudaPDF", berkasAwal, kePdfAwal, uji: MODE_UJI, ujiTema: MODE_UJI ? (ARGS[3] || "") : "", penulis: (() => { try { return require("node:os").userInfo().username; } catch { return "Pengguna"; } })() }));
ipcMain.handle("pengaturan:baca", () => pengaturan);
ipcMain.handle("pengaturan:tulis", (_e, data) => { pengaturan = { ...pengaturan, ...data }; if (!MODE_UJI) tulisJSON("pengaturan.json", pengaturan); return pengaturan; });
ipcMain.handle("terbaru:baca", () => terbaru.filter(x => fs.existsSync(x.path)));
ipcMain.handle("terbaru:pin", (_e, p, pinned) => { terbaru = terbaru.map(x => x.path === p ? { ...x, pinned } : x); tulisJSON("terbaru.json", { daftar: terbaru }); return terbaru; });
ipcMain.handle("terbaru:hapus", (_e, p) => { terbaru = terbaru.filter(x => x.path !== p); tulisJSON("terbaru.json", { daftar: terbaru }); return terbaru; });
ipcMain.handle("terbaru:bersihkan", () => { terbaru = terbaru.filter(x => x.pinned); tulisJSON("terbaru.json", { daftar: terbaru }); return terbaru; });

ipcMain.handle("dialog:buka", async () => {
  const r = await dialog.showOpenDialog(win, {
    title: "Buka PDF", defaultPath: pengaturan.dirTerakhir || undefined,
    filters: [{ name: "Dokumen PDF", extensions: ["pdf"] }], properties: ["openFile", "multiSelections"],
  });
  if (r.canceled || !r.filePaths.length) return [];
  pengaturan.dirTerakhir = path.dirname(r.filePaths[0]); tulisJSON("pengaturan.json", pengaturan);
  return r.filePaths;
});
ipcMain.handle("dialog:simpan", async (_e, saran) => {
  const r = await dialog.showSaveDialog(win, {
    title: "Simpan PDF sebagai", defaultPath: saran || path.join(pengaturan.dirTerakhir || app.getPath("documents"), "dokumen.pdf"),
    filters: [{ name: "Dokumen PDF", extensions: ["pdf"] }],
  });
  if (r.canceled || !r.filePath) return "";
  pengaturan.dirTerakhir = path.dirname(r.filePath); tulisJSON("pengaturan.json", pengaturan);
  return r.filePath;
});
ipcMain.handle("dialog:tanya", async (_e, opsi) => {
  const r = await dialog.showMessageBox(win, { type: "question", noLink: true, ...opsi });
  return r.response;
});
ipcMain.handle("shell:tampilkan", (_e, p) => shell.showItemInFolder(p));
let adaKotor = false, izinTutup = false;
ipcMain.handle("app:adaKotor", (_e, v) => { adaKotor = !!v; });
ipcMain.handle("app:tutup", () => { izinTutup = true; if (win) win.close(); });
// uji otomatis (hanya bila aplikasi dijalankan dengan --remote-debugging-port oleh skrip uji): atur posisi & ukuran jendela
ipcMain.handle("uji:jendela", (_e, b) => {
  if (!app.commandLine.hasSwitch("remote-debugging-port")) throw new Error("Hanya untuk uji");
  if (b) { if (win.isMaximized()) win.unmaximize(); const k = win.getBounds(); win.setBounds({ x: b.x ?? k.x, y: b.y ?? k.y, width: b.width ?? k.width, height: b.height ?? k.height }); }
  return win.getBounds();
});
// ---------- pembaruan aplikasi ----------
const pembaruan = require("./pembaruan");
ipcMain.handle("pembaruan:cek", () => pembaruan.cek());
ipcMain.handle("pembaruan:unduh", () => pembaruan.unduh((n, total) => kirimKemajuan("pembaruan", n, total, total ? `${(n / 1048576).toFixed(1).replace(".", ",")} dari ${(total / 1048576).toFixed(1).replace(".", ",")} MB` : `${(n / 1048576).toFixed(1).replace(".", ",")} MB`)));
ipcMain.handle("pembaruan:batal", () => pembaruan.batal());
ipcMain.handle("pembaruan:pasang", async () => {
  const h = await pembaruan.pasang();
  if (!h.uji) { izinTutup = true; setTimeout(() => app.quit(), 300); }
  return h;
});

ipcMain.handle("doc:buka", async (_e, p, password) => {
  const hasil = await mesin("buka", { path: p, password });
  if (!hasil.butuhSandi) catatTerbaru(p);
  return hasil;
});
ipcMain.handle("doc:sandi", async (_e, id, password, p) => {
  const hasil = await mesin("sandi", { id, password });
  if (hasil.ok && p) catatTerbaru(p);
  return hasil;
});
ipcMain.handle("doc:tutup", (_e, id) => mesin("tutup", { id }));
ipcMain.handle("doc:render", async (_e, args) => {
  const h = await mesin("render", args);
  return { png: h.png.buffer, w: h.w, h: h.h };
});
ipcMain.handle("doc:teks", (_e, args) => mesin("teks", args));
ipcMain.handle("doc:cari", (_e, args) => mesin("cari", args));
ipcMain.handle("doc:tintaBaca", (_e, args) => mesin("tintaBaca", args));
ipcMain.handle("doc:tintaTulis", (_e, args) => mesin("tintaTulis", args));
// operasi halaman & stempel: diteruskan apa adanya ke mesin
const OP_BOLEH = new Set(["halamanHapus", "halamanPutar", "halamanSisip", "halamanKosong", "halamanSusun", "halamanGanti", "halamanEkstrak", "halamanPisah", "gabung", "dokumenBaru", "stempel", "info", "anotasiBaca", "anotasiSemua", "anotasiBuat", "anotasiUbah", "anotasiHapus", "pilihTeks", "teksBlok", "teksKata", "teksGanti", "gambarDaftar", "gambarUbah", "gambarLapis", "gambarPotong", "gambarNada", "gambarAmbil", "gambarTambah", "areaPilih", "areaUbah", "formulirBaca", "formulirIsi", "formulirAda", "ratakan", "proteksiAtur", "proteksiHapus", "kompres", "panjangTeks", "tintaHapusSemua", "riwayatCatat", "urung", "ulang"]);

// ---------- tahap 5: OCR, konversi, cetak ----------
const ocr = require("./ocr.js");
const konversi = require("./convert.js");
const cetakMod = require("./print.js");
let ocrBatal = false, ocrBerjalan = false;
function kirimKemajuan(jenis, n, total, pesan) { if (win && !win.isDestroyed()) win.webContents.send("kemajuan", { jenis, n, total, pesan }); }

// OCR per halaman; halaman yang gagal (mis. terlalu besar) dilewati dan dilaporkan, halaman lain tetap diproses.
// Resolusi diturunkan otomatis bila gambar halaman melebihi ±60 juta piksel (halaman sangat besar, mis. A0).
ipcMain.handle("ocr:jalankan", async (_e, { id, indices, dpi, pages }) => {
  if (ocrBerjalan) throw new Error("OCR lain sedang berjalan");
  ocrBerjalan = true; ocrBatal = false;
  let kata = 0, halaman = 0; const gagal = [];
  try {
    for (let k = 0; k < indices.length; k++) {
      if (ocrBatal) break;
      const i = indices[k];
      kirimKemajuan("ocr", k, indices.length, `Mengenali teks halaman ${i + 1}…`);
      let resolusi = dpi || 300;
      const pg = pages && pages[i];
      if (pg) { const maks = 60e6; const px = (pg.w * resolusi / 72) * (pg.h * resolusi / 72); if (px > maks) resolusi = Math.max(72, Math.floor(resolusi * Math.sqrt(maks / px))); }
      const skala = resolusi / 72;
      try {
        const { bytes } = await mesin("renderGambar", { id, page: i, dpi: resolusi, format: "png", denganAnotasi: false });
        const h = await ocr.kenali(app.getPath("userData"), bytes);
        const r = await mesin("ocrTulis", { id, page: i, kata: h.kata.map(w => ({ teks: w.teks, x0: w.x0 / skala, y0: w.y0 / skala, x1: w.x1 / skala, y1: w.y1 / skala })) });
        kata += r.jumlah; halaman++;
      } catch (e) { console.error("ocr hal", i + 1, e); gagal.push(i + 1); }
    }
  } finally { ocrBerjalan = false; }
  kirimKemajuan("ocr", halaman, indices.length, ocrBatal ? "Dibatalkan" : "");
  return { kata, halaman, dibatalkan: ocrBatal, gagal };
});
ipcMain.handle("ocr:batal", () => { ocrBatal = true; });

ipcMain.handle("konversi:adaWord", () => konversi.adaWord());
ipcMain.handle("konversi:jalankan", async (_e, jenis, args) => {
  const kemajuan = (n, total, pesan) => kirimKemajuan("konversi", n, total, pesan || "");
  if (jenis === "gambar") return { berkas: await konversi.keGambar(mesin, args, kemajuan) };
  if (jenis === "word") return await konversi.keWord(mesin, args, kemajuan);
  if (jenis === "excel") { await konversi.keExcel(mesin, args, kemajuan); return { ok: true }; }
  if (jenis === "ppt") { await konversi.kePpt(mesin, args, kemajuan); return { ok: true }; }
  throw new Error("Jenis konversi tidak dikenal");
});
ipcMain.handle("dialog:simpanJenis", async (_e, saran, nama, ekstensi) => {
  const r = await dialog.showSaveDialog(win, { title: "Simpan sebagai", defaultPath: path.join(pengaturan.dirTerakhir || app.getPath("documents"), saran), filters: [{ name: nama, extensions: [ekstensi] }] });
  if (r.canceled || !r.filePath) return "";
  pengaturan.dirTerakhir = path.dirname(r.filePath); tulisJSON("pengaturan.json", pengaturan);
  return r.filePath;
});
ipcMain.handle("shell:tautan", (_e, url) => { if (typeof url === "string" && /^(https:\/\/wa\.me\/|mailto:)/i.test(url)) return shell.openExternal(url); throw new Error("Tautan tidak diizinkan"); });
// hanya membuka hasil konversi (dokumen Office/gambar/PDF), bukan program
ipcMain.handle("shell:buka", (_e, p) => {
  if (typeof p !== "string" || !/\.(docx|xlsx|pptx|png|jpe?g|pdf)$/i.test(p) || !fs.existsSync(p)) throw new Error("Berkas tidak bisa dibuka");
  return shell.openPath(p);
});

// printer bawaan Windows (Electron 45 tidak melaporkan isDefault) — ditanyakan sekali lewat WMI
let printerBawaan = null;
function cariPrinterBawaan() {
  if (printerBawaan !== null) return Promise.resolve(printerBawaan);
  return new Promise(res => {
    require("node:child_process").execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_Printer -Filter 'Default=true').Name"], { timeout: 10000, windowsHide: true }, (e, out) => {
      printerBawaan = e ? "" : String(out).trim(); res(printerBawaan);
    });
  });
}
ipcMain.handle("cetak:printer", async () => {
  try {
    const [daftar, bawaan] = await Promise.all([win.webContents.getPrintersAsync(), cariPrinterBawaan()]);
    return daftar.map(p => ({ nama: p.name, tampil: p.displayName || p.name, bawaan: !!p.isDefault || p.name === bawaan }));
  } catch { return []; }
});
ipcMain.handle("cetak:pratinjau", async (_e, args) => { const h = await cetakMod.pratinjau(mesin, args); return { ...h, png: h.png.buffer.slice(h.png.byteOffset, h.png.byteOffset + h.png.byteLength) }; });
ipcMain.handle("cetak:jalankan", (_e, args) => cetakMod.cetak(mesin, args));
// pengaturan printer dari driver (jenis kertas foto, kualitas, tanpa tepi): disimpan Windows sebagai bawaan printer itu,
// dan dipakai saat GarudaPDF mencetak langsung
ipcMain.handle("cetak:preferensi", async (_e, nama) => {
  const daftar = await win.webContents.getPrintersAsync().catch(() => []);
  if (!daftar.some(p => p.name === nama)) throw new Error("Printer tidak ditemukan");
  const p = require("node:child_process").spawn("rundll32.exe", ["printui.dll,PrintUIEntry", "/e", "/n", nama], { detached: true, stdio: "ignore", windowsHide: false });
  p.on("error", () => {}); p.unref();
  return true;
});
// uji: hasil susunan cetak sebagai PDF (hanya di mode uji)
ipcMain.handle("cetak:ujiPdf", async (_e, args) => {
  if (!MODE_UJI && !process.env.GARUDAPDF_UJI_CETAK) throw new Error("Hanya untuk uji");
  const h = await cetakMod.cetakKePdf(mesin, args);
  return { ...h, pdf: h.pdf.buffer.slice(h.pdf.byteOffset, h.pdf.byteOffset + h.pdf.byteLength) };
});
// dokumen sementara untuk cetak banyak berkas (dibuka di mesin lalu ditutup)
ipcMain.handle("doc:bukaSementara", async (_e, p) => mesin("buka", { path: p }));
// ubah gambar/Office → PDF di folder yang sama (nama unik bila sudah ada), kembalikan jalur PDF-nya
ipcMain.handle("konversi:kePdf", async (_e, daftar) => {
  const sumber = (Array.isArray(daftar) ? daftar : [daftar]).filter(s => typeof s === "string" && fs.existsSync(s));
  if (!sumber.length) throw new Error("Berkas tidak ditemukan");
  const pasangan = sumber.map(s => {
    const dasar = path.join(path.dirname(s), path.basename(s, path.extname(s)));
    let tujuan = dasar + ".pdf"; for (let k = 2; fs.existsSync(tujuan) && k < 100; k++) tujuan = `${dasar} (${k}).pdf`;
    return { sumber: s, tujuan };
  });
  kirimKemajuan("kepdf", 0, pasangan.length, pasangan.length > 1 ? `Mengubah ${pasangan.length} berkas menjadi PDF… (Office dibuka sekali di latar)` : `Mengubah ${path.basename(sumber[0])} menjadi PDF…`);
  const hasil = await konversi.kePdfBanyak(mesin, pasangan);
  for (const h of hasil) if (h.ok) catatTerbaru(h.tujuan);
  return hasil;
});
ipcMain.handle("dialog:pilihSumberPdf", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Pilih gambar atau dokumen Office", defaultPath: pengaturan.dirTerakhir || undefined, properties: ["openFile", "multiSelections"],
    filters: [{ name: "Gambar & dokumen Office", extensions: ["png", "jpg", "jpeg", "doc", "docx", "rtf", "odt", "xls", "xlsx", "csv", "ppt", "pptx"] }] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle("dialog:pilihGambar", async (_e, judul) => {
  const r = await dialog.showOpenDialog(win, { title: judul || "Pilih gambar", defaultPath: pengaturan.dirTerakhir || undefined, filters: [{ name: "Gambar", extensions: ["png", "jpg", "jpeg"] }], properties: ["openFile"] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  const buf = fs.readFileSync(p);
  return { path: p, nama: path.basename(p), mime: /\.png$/i.test(p) ? "image/png" : "image/jpeg", bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
});
// _catat: perubahan dari antarmuka dipotret dulu agar bisa diurungkan (Ctrl+Z)
ipcMain.handle("doc:op", (_e, cmd, args) => { if (!OP_BOLEH.has(cmd)) throw new Error("Operasi tidak dikenal"); return mesin(cmd, { ...args, _catat: true }); });
// tulis lewat berkas sementara lalu ganti, agar berkas tujuan tidak setengah jadi; pesan ramah bila berkas sedang dipakai
function tulisAman(tujuan, bytes) {
  if (typeof tujuan !== "string" || !/\.pdf$/i.test(tujuan)) throw new Error("Tujuan harus berkas .pdf");
  const tmp = tujuan + ".pdfku-tmp";
  fs.writeFileSync(tmp, Buffer.from(bytes));
  try { fs.renameSync(tmp, tujuan); }
  catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    if (e && (e.code === "EPERM" || e.code === "EBUSY" || e.code === "EACCES")) throw new Error("Berkas sedang dibuka aplikasi lain atau tidak boleh ditulis. Tutup dulu lalu coba lagi, atau pakai Simpan sebagai.");
    throw e;
  }
}
ipcMain.handle("berkas:tulis", (_e, tujuan, bytes) => { tulisAman(tujuan, bytes); catatTerbaru(tujuan); return { ok: true }; });
ipcMain.handle("dialog:pilihPdf", async (_e, judul, banyak) => {
  const r = await dialog.showOpenDialog(win, { title: judul || "Pilih PDF", defaultPath: pengaturan.dirTerakhir || undefined, filters: [{ name: "Dokumen PDF", extensions: ["pdf"] }], properties: banyak ? ["openFile", "multiSelections"] : ["openFile"] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle("dialog:folder", async (_e, judul) => {
  const r = await dialog.showOpenDialog(win, { title: judul || "Pilih folder", defaultPath: pengaturan.dirTerakhir || undefined, properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? "" : r.filePaths[0];
});
ipcMain.handle("berkas:ada", (_e, p) => fs.existsSync(p));
ipcMain.handle("doc:simpan", async (_e, id, tujuan) => {
  const { bytes } = await mesin("simpan", { id });
  tulisAman(tujuan, bytes);
  catatTerbaru(tujuan);
  return { ok: true, ukuran: bytes.byteLength };
});

// mode uji: tangkap layar lalu keluar
let sudahTangkap = false;
async function tangkapDanKeluar() {
  if (sudahTangkap) return; sudahTangkap = true;
  const keluar = ARGS[2] || path.join(process.cwd(), "uji", "_layar.png");
  try {
    if (win) { const img = await win.webContents.capturePage(); fs.writeFileSync(keluar, img.toPNG()); console.log("tangkapan layar:", keluar); }
  } catch (e) { console.error(e); }
  app.exit(0);
}
ipcMain.handle("uji:siap", async () => {
  if (!MODE_UJI || !win) return;
  setTimeout(tangkapDanKeluar, 800);
});
process.on("uncaughtException", (e) => { console.error("uncaught:", e); if (MODE_UJI) app.exit(1); });
