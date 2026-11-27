<p align="center">
  <img src="build/icon.png" width="96" alt="Logo GarudaPDF">
</p>

<h1 align="center">GarudaPDF</h1>

<p align="center">
  <b>Aplikasi PDF buatan anak Indonesia 🇮🇩 — open source, gratis, dan dibangun dengan bantuan AI.</b><br>
  Baca, edit, komentar, tanda tangan, atur halaman, OCR, konversi, dan cetak PDF di Windows.<br>
  <b>Tanpa login · tanpa iklan · tanpa internet.</b>
</p>

<p align="center">
  <a href="https://vibecoder-rizki.rizkiismadani.workers.dev/#garudapdf"><b>⬇️ Unduh installer Windows</b></a> ·
  <a href="#fitur">Fitur</a> ·
  <a href="#menjalankan-dari-kode-sumber">Jalankan dari kode</a> ·
  <a href="#english">English</a>
</p>

---

## Kenapa GarudaPDF?

- **Karya anak bangsa.** Dirancang dan dibuat di Indonesia oleh seorang *vibe coder*, yaitu orang yang membangun aplikasi dengan menjelaskan kebutuhannya kepada AI. Seluruh tampilannya berbahasa Indonesia.
- **Dibangun bersama AI.** Kodenya ditulis dengan bantuan asisten AI (Claude dari Anthropic), lalu diuji dengan ratusan uji otomatis, termasuk uji yang menggerakkan mouse dan keyboard sungguhan.
- **Berdiri di atas proyek open source dunia.** Mesin PDF-nya MuPDF, aplikasinya Electron, OCR-nya Tesseract. Sebagai balasan, kode GarudaPDF juga dibuka untuk semua orang.
- **Privasi Anda tetap di laptop Anda.** Dokumen tidak pernah diunggah ke mana pun. Tidak ada akun, iklan, atau pelacak.
- **Gratis selamanya**, dengan lisensi AGPL-3.0.

## Fitur

| | |
|---|---|
| ✏️ **Edit langsung seperti Word** | Klik tulisan di PDF lalu ketik. Font yang tertanam di PDF dipakai ulang, jadi hasilnya sama dengan aslinya. Ada rata kiri, tengah, dan kanan-kiri. |
| 🔲 **Blok area & rapikan tabel** | Seret kotak untuk memilih garis tabel, teks, dan gambar sekaligus, lalu pindah, ubah ukuran, atau hapus. Garis tabel yang kebablasan terpotong rapi tepat di batasnya. |
| ↔️ **Geser kalimat, kata, gambar** | Pakai mouse atau tombol panah. Potong (crop) gambar, atur terang dan kontras hasil scan, kirim gambar ke depan atau ke belakang teks. |
| 💬 **Komentar & tanda tangan** | Typewriter yang bisa diubah kapan saja, highlight, garis bawah, coret, catatan di pinggir halaman, stempel Indonesia (DISETUJUI, RAHASIA, SUDAH DIBAYAR, …), tanda tangan, dan pena. |
| 📑 **Atur halaman** | Gabung, pisah, sisip, putar, urutkan dengan seret, nomor halaman, header/footer, dan watermark dengan pratinjau langsung. Bisa juga membuat PDF baru dari nol. |
| 🔎 **OCR tanpa internet** | Kenali teks hasil scan (bahasa Indonesia & Inggris) agar bisa dicari dan disalin. Pencarian tidak membedakan huruf besar dan kecil. |
| 🔄 **Konversi** | PDF ke Word, Excel, PowerPoint, dan gambar. Gambar dan dokumen Office ke PDF, termasuk dari klik kanan di Windows Explorer. |
| 🧩 **Tab di Microsoft Office** | Tab GarudaPDF di Word, Excel, dan PowerPoint untuk menjadikan dokumen PDF dengan sekali klik. |
| 🖨️ **Cetak** | Pratinjau per lembar, n-up, kertas F4 dan kertas foto (3R/4R/5R), tepi kertas, kualitas sampai 600 dpi, hitam putih, bolak-balik. |
| 🔒 **Keamanan & ukuran** | Kunci PDF dengan sandi AES-256, atur izin cetak dan salin, kecilkan ukuran berkas. |
| ↩️ **Urungkan & ulangi** | Semua perubahan dokumen bisa diurungkan (Ctrl+Z) dan diulangi (Ctrl+Y). |
| 🌙 **Nyaman dibaca** | Tema terang, gelap, sepia, mode malam, slide show, dan tampilan satu halaman, gulir terus, atau dua halaman. |
| 🔔 **Pembaruan otomatis** | Aplikasi memberi tahu bila ada versi baru, mengunduhnya, memeriksa sidik SHA-256-nya, lalu memasangnya. |

## Unduh

Installer Windows (64-bit) tersedia di **[situs Vibe Coder's Project](https://vibecoder-rizki.rizkiismadani.workers.dev/#garudapdf)** dan di halaman **Releases** repositori ini.

> Installer belum bertanda tangan digital. Bila muncul peringatan SmartScreen, pilih **Info selengkapnya → Tetap jalankan**. Pemasangan perlu izin administrator.

## Menjalankan dari kode sumber

Butuh [Node.js](https://nodejs.org/) 20 atau lebih baru dan Windows.

```bash
npm install
npm start
```

Membuat installer (hasil di folder `dist/`):

```bash
npm run rilis
```

Uji otomatis ada di folder `uji/`, misalnya:

```bash
node uji/uji-ops.mjs
node uji/uji-area.mjs
node uji/uji-mouse.mjs
```

Uji `uji-*-mouse.mjs`, `uji-mouse.mjs`, dan `uji-cetak*.mjs` membuka aplikasi sungguhan lalu menggerakkan mouse dan keyboard lewat Chrome DevTools Protocol.

### Struktur kode

| Folder | Isi |
|---|---|
| `src/main/` | Proses utama Electron. `engine-ops.mjs` = semua operasi PDF (MuPDF.js, berjalan di *worker thread*), `isi-halaman.mjs` = pembaca dan penyunting isi halaman untuk blok area, `print.js` = cetak, `convert.js` = konversi, `pembaruan.js` = pemeriksa pembaruan |
| `src/renderer/` | Tampilan (HTML/CSS/JavaScript murni, tanpa framework) |
| `build/` | Ikon, skrip installer NSIS, add-in Office |
| `tools/` | Skrip pembantu (ikon, add-in Office, versi pembaruan) |
| `uji/` | Uji otomatis dan berkas PDF contoh (semua data contoh fiktif) |

## Terima kasih kepada proyek open source

GarudaPDF tidak akan ada tanpa karya-karya ini:

- [**MuPDF**](https://mupdf.com/) & MuPDF.js (Artifex, AGPL-3.0): mesin baca, render, dan sunting PDF
- [**Electron**](https://www.electronjs.org/) (MIT) dan [electron-builder](https://www.electron.build/) (MIT)
- [**Tesseract.js**](https://tesseract.projectnaptha.com/) (Apache-2.0) beserta data bahasa Indonesia dan Inggris: OCR tanpa internet
- [**pdf-lib**](https://pdf-lib.js.org/) (MIT)
- [**docx**](https://docx.js.org/) (MIT), [**ExcelJS**](https://github.com/exceljs/exceljs) (MIT), [**PptxGenJS**](https://gitbrent.github.io/PptxGenJS/) (MIT): konversi ke Office
- [**Bootstrap Icons**](https://icons.getbootstrap.com/) (MIT)

## Lisensi

**AGPL-3.0**. Lihat [LICENSE](LICENSE). Anda bebas memakai, mempelajari, mengubah, dan membagikan GarudaPDF. Bila Anda membagikan versi yang sudah diubah, kode sumbernya juga wajib dibuka dengan lisensi yang sama.

## Pembuat

Dibuat oleh **Rizki Wahyu Ismadani**, vibe coder dari Indonesia, dengan bantuan AI.
Aplikasi lain: [Vibe Coder's Project](https://vibecoder-rizki.rizkiismadani.workers.dev/).
Saran dan laporan bug bisa disampaikan lewat **Issues** di repositori ini atau menu **Berkas › Tentang** di aplikasi.

---

## English

**GarudaPDF** is a free, open-source PDF app for Windows, **made in Indonesia 🇮🇩 by a vibe coder with the help of AI**. It works fully offline, with no account, no ads, and no tracking.

Edit text in place like Word (reusing the embedded fonts), select table lines, text, and images with a box and move, resize, or delete them, and comment, sign, and stamp. You can also organise pages, run offline OCR (Indonesian & English), convert to and from Word/Excel/PowerPoint, print with photo paper sizes, and protect files with AES-256. The interface is in Indonesian.

Built on MuPDF, Electron, Tesseract.js, pdf-lib, docx, ExcelJS, PptxGenJS, and Bootstrap Icons. Licensed under **AGPL-3.0**.

```bash
npm install
npm start
```
