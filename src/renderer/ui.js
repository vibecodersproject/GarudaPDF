// Alat bantu antarmuka: pemilih elemen, toast, warna.
const PK = {
  $: (s, r = document) => r.querySelector(s),
  $$: (s, r = document) => Array.from(r.querySelectorAll(s)),
  DPR: () => window.devicePixelRatio || 1,
  info: { versi: "", nama: "GarudaPDF", uji: false },
  pengaturan: {},
  tabs: [],
  tab: null, // tab aktif (null = halaman Mulai)
};

// pesan galat ramah: buang awalan teknis "Error invoking remote method '…': Error: " dari Electron
PK.pesan = function (e) {
  return String(e && e.message || e || "").replace(/Error invoking remote method '[^']+': (?:\w*Error: )?/g, "");
};

// semua operasi dokumen lewat sini: perubahan yang dipotret mesin (hasil.riwayat) dicatat sebagai satu langkah
// Urungkan/Ulangi di tab-nya, berurutan dengan langkah coretan pena
const LABEL_OP = { teksGanti: "edit teks", gambarUbah: "ubah gambar", gambarPotong: "potong gambar", gambarNada: "terang & kontras gambar", gambarLapis: "lapisan gambar", gambarTambah: "tambah gambar", areaUbah: "ubah area",anotasiBuat: "komentar baru", anotasiUbah: "ubah komentar", anotasiHapus: "hapus komentar", formulirIsi: "isi formulir", ratakan: "ratakan", stempel: "nomor halaman/watermark", kompres: "kecilkan ukuran", tintaHapusSemua: "hapus semua coretan", halamanHapus: "hapus halaman", halamanPutar: "putar halaman", halamanSisip: "sisip halaman", halamanKosong: "halaman kosong", halamanSusun: "susun halaman", halamanGanti: "ganti halaman", riwayatCatat: "OCR" };
PK.op = async function (cmd, args) {
  if (LABEL_OP[cmd] && PK.edit) PK.edit.batalPotong(); // perubahan dokumen dari mana pun menutup mode potong gambar
  const h = await window.pdfku.doc.op(cmd, args);
  if (LABEL_OP[cmd] || (h && h.riwayat)) { const t = PK.tabs.find(x => x.id === (args && args.id)); if (t) t._kataSel = {}; } // isi halaman berubah: daftar kata dibaca ulang
  if (h && h.riwayat) {
    const t = PK.tabs.find(x => x.id === (args && args.id));
    if (t) { t.undo.push({ jenis: "dok", token: h.riwayat, label: (args && args.label) || LABEL_OP[cmd] || "perubahan" }); if (t.undo.length > 200) t.undo.shift(); t.redo.length = 0; }
  }
  return h;
};

// terang & kontras untuk pratinjau. Rumus yang sama ada di nadaLut (engine-ops.mjs).
PK.nadaLut = function ({ terang = 0, kontras = 0, hitam = 0 }) {
  const lut = new Uint8Array(256), bp = hitam / 100 * 0.6, c = kontras >= 0 ? 1 + kontras / 50 : 1 + kontras / 100;
  for (let v = 0; v < 256; v++) {
    let x = v / 255;
    if (bp > 0) x = x <= bp ? 0 : (x - bp) / (1 - bp);
    x = (x - 0.5) * c + 0.5 + terang / 200;
    lut[v] = Math.round(Math.max(0, Math.min(1, x)) * 255);
  }
  return lut;
};

// jenis: "info" = keterangan hasil aksi → TIDAK ditampilkan (permintaan pemilik 15 Nov 2026: tanpa notifikasi saat beraksi);
// "perlu" = aksi tidak bisa dijalankan atau hasilnya tidak terlihat di layar; "galat" = kegagalan. Keduanya tampil.
PK.toast = function (pesan, jenis = "info", durasi = 2400) {
  if (jenis === "info") return;
  if (jenis === "galat") pesan = PK.pesan(pesan);
  const wadah = PK.$("#toasts");
  const el = document.createElement("div");
  el.className = "toast" + (jenis === "galat" ? " galat" : "");
  el.textContent = pesan;
  wadah.appendChild(el);
  while (wadah.children.length > 3) wadah.firstChild.remove();
  setTimeout(() => { el.classList.add("hilang"); setTimeout(() => el.remove(), 320); }, durasi);
};

PK.hexKeRgb = function (hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) return [0, 0, 0];
  return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255];
};
PK.rgbKeCss = function (rgb, a = 1) {
  const [r, g, b] = rgb.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255));
  return `rgba(${r},${g},${b},${a})`;
};

PK.simpanPengaturan = function (perubahan) {
  Object.assign(PK.pengaturan, perubahan);
  clearTimeout(PK._tSimpan);
  PK._tSimpan = setTimeout(() => window.pdfku.pengaturan.tulis(PK.pengaturan), 300);
};

PK.terapkanTema = function () {
  const { tema = "terang", aksen = "#ea580c" } = PK.pengaturan;
  document.documentElement.dataset.theme = tema;
  document.documentElement.style.setProperty("--aksen", aksen);
  PK.$$(".tema-kartu").forEach(b => b.classList.toggle("aktif", b.dataset.tema === tema));
  PK.$$(".aksen").forEach(b => b.classList.toggle("aktif", b.dataset.aksen === aksen));
  // tombol jendela Windows (perkecil/perbesar/tutup) ikut warna tema
  const g = getComputedStyle(document.documentElement), warna = n => g.getPropertyValue(n).trim();
  if (window.pdfku && window.pdfku.warnaJudul) window.pdfku.warnaJudul(warna("--surface") || "#ffffff", warna("--teks") || "#1f1d24").catch(() => {});
};
// nama berkas di bilah judul mengikuti judul jendela
(() => {
  const salin = () => { const e = document.getElementById("judul-teks"); if (e) e.textContent = document.title; };
  const awasi = () => { const t = document.querySelector("title"); if (t) new MutationObserver(salin).observe(t, { childList: true, characterData: true, subtree: true }); salin(); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", awasi); else awasi();
})();

PK.debounce = function (fn, ms) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
};
