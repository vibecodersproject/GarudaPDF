// Mengatur jendela aplikasi uji lewat pengait uji di aplikasi (window.pdfku.ujiJendela, aktif hanya dengan --remote-debugging-port).
// Electron tidak mendukung perintah CDP Browser.getWindowForTarget/setWindowBounds.
// js = fungsi evaluasi di halaman aplikasi
export async function aturJendela(js, b) { return js(`window.pdfku.ujiJendela(${JSON.stringify(b || null)})`); }
// geser jendela uji ke luar layar: mouse asli pemakai yang lewat di atasnya tidak ikut terbaca
export async function keLuarLayar(js) {
  for (let k = 0; k < 40; k++) { try { if (await js("!!(window.pdfku && window.pdfku.ujiJendela)")) break; } catch {} await new Promise(r => setTimeout(r, 250)); }
  try { const b = await aturJendela(js, { x: -3000, y: 0 }); return b.x <= -2000; } catch { return false; }
}
