// Membuat ikon aplikasi GarudaPDF (build/icon.png 512px + build/icon.ico berisi 16–256px) dari desain HTML/SVG.
// Jalankan: npx electron tools/buat-ikon.js
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

// desain logo GarudaPDF (kepala elang di kotak oranye) ada di tools/ikon-eagle.svg
const svg = fs.readFileSync(path.join(__dirname, "ikon-eagle.svg"), "utf8");

function ico(pngs) {
  // ICO berisi PNG (didukung Windows Vista+)
  const n = pngs.length, header = Buffer.alloc(6 + 16 * n);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(n, 4);
  let offset = header.length;
  pngs.forEach(({ size, buf }, k) => {
    const o = 6 + 16 * k;
    header.writeUInt8(size >= 256 ? 0 : size, o); header.writeUInt8(size >= 256 ? 0 : size, o + 1);
    header.writeUInt8(0, o + 2); header.writeUInt8(0, o + 3); header.writeUInt16LE(1, o + 4); header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(buf.length, o + 8); header.writeUInt32LE(offset, o + 12); offset += buf.length;
  });
  return Buffer.concat([header, ...pngs.map(p => p.buf)]);
}

app.whenReady().then(async () => {
  const keluar = path.join(__dirname, "..", "build"); fs.mkdirSync(keluar, { recursive: true });
  const ukuran = [512, 256, 128, 64, 48, 32, 24, 16];
  // SVG digambar ke <canvas> tiap ukuran (latar transparan) di jendela tersembunyi, diekspor sebagai PNG
  const win = new BrowserWindow({ show: false, width: 600, height: 600 });
  await win.loadURL("data:text/html;charset=utf-8,<html><body></body></html>");
  const dataUrls = await win.webContents.executeJavaScript(`(async () => {
    const svg = ${JSON.stringify(svg)};
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", '<svg width="1024" height="1024" '));
    await img.decode();
    return ${JSON.stringify(ukuran)}.map(s => { const c = document.createElement("canvas"); c.width = c.height = s; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, s, s); return c.toDataURL("image/png"); });
  })()`);
  win.destroy();
  const hasil = ukuran.map((s, k) => ({ size: s, buf: Buffer.from(dataUrls[k].split(",")[1], "base64") }));
  fs.writeFileSync(path.join(keluar, "icon.png"), hasil[0].buf);
  fs.writeFileSync(path.join(keluar, "icon.ico"), ico(hasil.filter(h => h.size <= 256)));
  console.log("ikon ditulis ke build/icon.png & build/icon.ico");
  app.quit();
});
