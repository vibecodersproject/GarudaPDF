// Tahap 5: OCR, kompres, proteksi kata sandi, konversi (gambar/Word/Excel/PowerPoint), cetak.
PK.alat = (() => {
  const api = window.pdfku;
  const $ = PK.$, $$ = PK.$$;
  const V = PK.viewer;

  // ---------- panel kemajuan ----------
  const panel = $("#kemajuan");
  // satu proses panjang (OCR, kecilkan, konversi, cetak) pada satu waktu; selama berjalan tombol pengubah dokumen dinonaktifkan
  let batalFn = null, sibuk = false;
  function kemajuanMulai(judul, batal) {
    sibuk = true; document.body.classList.add("sibuk");
    $("#kemajuan-judul").textContent = judul; $("#kemajuan-pesan").textContent = "";
    $("#kemajuan-isi").style.width = "0%"; batalFn = batal || null;
    $("#kemajuan-batal").hidden = !batal; panel.hidden = false;
  }
  function kemajuanSet(n, total, pesan) {
    if (total) $("#kemajuan-isi").style.width = Math.round(n / total * 100) + "%";
    if (pesan) $("#kemajuan-pesan").textContent = pesan; else if (total) $("#kemajuan-pesan").textContent = `${n} dari ${total}`;
  }
  function kemajuanSelesai() { panel.hidden = true; batalFn = null; sibuk = false; document.body.classList.remove("sibuk"); }
  $("#kemajuan-batal").addEventListener("click", () => { if (batalFn) { batalFn(); $("#kemajuan-pesan").textContent = "Membatalkan…"; } });
  api.padaKemajuan(d => { if (!panel.hidden) kemajuanSet(d.n, d.total, d.pesan); });
  function cekSibuk() { if (sibuk) PK.toast("Tunggu proses yang sedang berjalan selesai", "perlu"); return sibuk; }

  function tabAktif() { if (cekSibuk()) return null; const t = PK.tab; if (!t) PK.toast("Buka dokumen dulu", "perlu"); return t; }
  function namaDasar(t) { return (t.nama || "dokumen.pdf").replace(/\.pdf$/i, ""); }
  function dirDari(p) { const k = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")); return k >= 0 ? p.slice(0, k + 1) : ""; }
  const R = (s, n) => PK.atur.parseRentang(s, n);
  function fRentang(nilai, n) { return { jenis: "teks", nama: "rentang", label: "Halaman mana", nilai, placeholder: `mis. 1-3, 5, 8-${n}`, ket: `Nomor halaman 1–${n}; boleh "semua", "ganjil", "genap"` }; }
  function selesaiOperasi(t, hasil, pesan) { PK.app.muatUlangTab(t, hasil, []); if (pesan) PK.toast(pesan, "info", 4000); }

  // ---------- OCR ----------
  async function ocr() {
    const t = tabAktif(); if (!t) return;
    let panjang = [];
    try { panjang = (await PK.op("panjangTeks", { id: t.id })).daftar; } catch {}
    const tanpaTeks = panjang.map((n, i) => n < 20 ? i : -1).filter(i => i >= 0);
    const n = t.pages.length;
    const v = await PK.atur.form({
      judul: "Kenali teks (OCR)", ikon: "bi-textarea-t", tombolOk: "Mulai OCR",
      isi: [
        { jenis: "html", html: `<div class="kecil" style="margin-bottom:10px">Untuk PDF hasil scan/foto: teks dikenali (bahasa Indonesia &amp; Inggris) lalu ditambahkan sebagai lapisan tak terlihat, sehingga bisa <b>dicari, diblok, dan disalin</b>. Tampilan halaman tidak berubah. Semua diproses di komputer ini, tanpa internet. ±2–5 detik per halaman.</div>` },
        { jenis: "radio", nama: "apa", label: "Halaman", nilai: tanpaTeks.length ? "tanpa" : "semua", opsi: [{ v: "tanpa", t: `Yang belum punya teks (${tanpaTeks.length})` }, { v: "semua", t: `Semua (${n})` }, { v: "rentang", t: "Pilih sendiri" }] },
        fRentang(String(t.current + 1), n),
        { jenis: "radio", nama: "mutu", label: "Ketelitian", nilai: "300", opsi: [{ v: "200", t: "Cepat" }, { v: "300", t: "Normal" }, { v: "400", t: "Teliti (tulisan kecil)" }] },
      ],
      setelahRender: (f) => { const segar = () => { f.querySelector('[data-nama="rentang"]').style.display = f.apa.value === "rentang" ? "" : "none"; }; f.onchange = segar; segar(); },
      validasi: (v) => {
        if (v.apa === "rentang" && !R(v.rentang, n)) return "Rentang halaman tidak valid.";
        if (v.apa === "tanpa" && !tanpaTeks.length) return "Semua halaman sudah punya teks. Pilih \"Semua\" untuk mengulang.";
        return "";
      },
    });
    if (!v) return;
    const indices = v.apa === "tanpa" ? tanpaTeks : v.apa === "semua" ? [...Array(n).keys()] : R(v.rentang, n);
    const sudahAda = indices.filter(i => (panjang[i] || 0) >= 20);
    if (sudahAda.length && v.apa !== "tanpa") {
      const j = await api.dialog.tanya({ message: `${sudahAda.length} halaman sudah punya teks.`, detail: "OCR ulang pada halaman itu akan menambah teks ganda saat dicari. Lewati halaman yang sudah punya teks?", buttons: ["Lewati (disarankan)", "Tetap OCR semua", "Batal"], defaultId: 0, cancelId: 2 });
      if (j === 2) return;
      if (j === 0) { const s = new Set(sudahAda); indices.splice(0, indices.length, ...indices.filter(i => !s.has(i))); }
    }
    if (!indices.length) { PK.toast("Tidak ada halaman untuk di-OCR", "perlu"); return; }
    kemajuanMulai(`OCR ${indices.length} halaman`, () => api.ocr.batal());
    let h = null;
    // seluruh OCR = satu langkah Urungkan
    let langkah = null; try { langkah = (await PK.op("riwayatCatat", { id: t.id, label: "OCR" })).riwayat; } catch {}
    try { h = await api.ocr.jalankan({ id: t.id, indices, dpi: +v.mutu, pages: t.pages }); }
    catch (e) { PK.toast("OCR gagal: " + e.message, "galat", 5000); }
    finally { kemajuanSelesai(); }
    if (!h) return;
    const catatanGagal = h.gagal && h.gagal.length ? ` Halaman ${h.gagal.join(", ")} gagal dikenali dan dilewati.` : "";
    if (!h || !h.halaman) { const k = t.undo.findIndex(u => u.token === langkah); if (k >= 0) t.undo.splice(k, 1); }
    if (!h.halaman) { PK.toast((h.dibatalkan ? "OCR dibatalkan; dokumen tidak berubah." : "OCR tidak berhasil pada halaman mana pun.") + catatanGagal, h.gagal && h.gagal.length ? "galat" : "perlu", 5000); return; }
    try {
      const info = await PK.op("info", { id: t.id });
      selesaiOperasi(t, info, (h.dibatalkan ? `OCR dibatalkan setelah ${h.halaman} halaman (${h.kata} kata).` : `OCR selesai: ${h.kata} kata dari ${h.halaman} halaman. Teks kini bisa dicari & diblok — simpan agar bisa dicari juga di aplikasi lain.`) + catatanGagal);
      if (catatanGagal) PK.toast(catatanGagal.trim(), "perlu", 5000); // halaman yang gagal tidak terlihat dari layar
      t.alasanUbah = "Lapisan teks hasil OCR ditambahkan ke halaman."; t.akhiranSalinan = "-ocr";
    } catch (e) { PK.toast("Gagal memuat ulang dokumen: " + e.message, "galat", 5000); }
  }

  // ---------- kompres ----------
  async function kompres(mutuAwal = "sedang") {
    const t = tabAktif(); if (!t) return;
    const v = await PK.atur.form({
      judul: "Kompres PDF", ikon: "bi-file-zip", tombolOk: "Kompres & simpan salinan…",
      isi: [
        { jenis: "radio", nama: "mutu", label: "Kualitas gambar", nilai: mutuAwal, opsi: [{ v: "tinggi", t: "Tinggi" }, { v: "sedang", t: "Sedang (disarankan)" }, { v: "kecil", t: "Kecil (WA/email)" }] },
        { jenis: "cek", nama: "meta", label: "Lainnya", nilai: false, teks: "Hapus info pembuat dokumen" },
        { jenis: "html", html: `<div class="kecil">Gambar besar diperkecil, objek tak terpakai dibuang. Teks dan garis tetap tajam. Hasilnya disimpan sebagai berkas baru (berkas asli tidak diubah).</div>` },
      ],
    });
    if (!v) return;
    const set = { tinggi: { maksPx: 2400, jpeg: 85 }, sedang: { maksPx: 1600, jpeg: 70 }, kecil: { maksPx: 1100, jpeg: 55 } }[v.mutu];
    kemajuanMulai("Mengompres PDF…");
    let h = null;
    try { h = await PK.op("kompres", { id: t.id, ...set, hapusMetadata: v.meta }); }
    catch (e) { PK.toast("Gagal mengompres: " + e.message, "galat", 5000); return; }
    finally { kemajuanSelesai(); }
    const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB";
    const hemat = h.ukuranAwal ? Math.round((1 - h.ukuranAkhir / h.ukuranAwal) * 100) : 0;
    if (hemat <= 0) { PK.toast(`Berkas sudah cukup kecil (${kb(h.ukuranAwal)}); tidak ada yang bisa dikecilkan.`, "perlu", 4000); return; }
    selesaiOperasi(t, h, `Perkiraan ukuran: ${kb(h.ukuranAwal)} → ${kb(h.ukuranAkhir)} (hemat ${hemat}%)`);
    t.alasanUbah = "Gambar di dokumen diperkecil (kualitas turun)."; t.akhiranSalinan = "-kecil";
    await PK.app.simpan(t, !!t.path); // langsung simpan sebagai salinan …-kecil.pdf
  }

  // ---------- proteksi ----------
  async function proteksi() {
    const t = tabAktif(); if (!t) return;
    const v = await PK.atur.form({
      judul: "Kunci dengan kata sandi", ikon: "bi-lock", tombolOk: "Pasang kunci",
      isi: [
        { jenis: "html", html: `<div class="kecil" style="margin-bottom:8px">Enkripsi AES-256. <b>Catat kata sandinya</b> — kalau lupa, berkas tidak bisa dibuka lagi.</div>` },
        { jenis: "inline", nama: "s1", label: "Sandi untuk membuka", html: `<input type="password" name="user" autocomplete="new-password" placeholder="boleh kosong">` },
        { jenis: "inline", nama: "s2", label: "Ulangi sandi buka", html: `<input type="password" name="user2" autocomplete="new-password">` },
        { jenis: "inline", nama: "s3", label: "Sandi pembatas", html: `<input type="password" name="owner" autocomplete="new-password" placeholder="untuk membatasi cetak/salin/ubah">` },
        { jenis: "html", html: `<div class="f-baris"><label>Yang diizinkan</label><div class="f-radio" style="flex-direction:column;align-items:flex-start;gap:4px">
          <label><input type="checkbox" name="cetak" checked> Mencetak</label>
          <label><input type="checkbox" name="salin"> Menyalin teks &amp; gambar</label>
          <label><input type="checkbox" name="ubah"> Mengubah isi &amp; halaman</label>
          <label><input type="checkbox" name="komentar" checked> Memberi komentar &amp; mengisi formulir</label></div></div>
          <div class="kecil">Batasan izin hanya berlaku bila sandi pembatas diisi. Berkas terkunci disimpan sebagai salinan baru.</div>` },
      ],
      validasi: (v) => {
        if (!v.user && !v.owner) return "Isi minimal sandi untuk membuka atau sandi pemilik.";
        if (v.user !== v.user2) return "Sandi buka dan ulangannya tidak sama.";
        if (/,/.test(v.user + v.owner)) return "Kata sandi tidak boleh memuat tanda koma (,).";
        if (v.user && v.owner && v.user === v.owner) return "Sandi pembatas sebaiknya berbeda dari sandi buka.";
        return "";
      },
    });
    if (!v) return;
    const izin = { cetak: v.cetak, cetakHq: v.cetak, salin: v.salin, aksesibilitas: true, ubah: v.ubah, rakit: v.ubah, komentar: v.komentar, formulir: v.komentar };
    try {
      const h = await PK.op("proteksiAtur", { id: t.id, userPassword: v.user, ownerPassword: v.owner || "", izin });
      t.proteksi = h.proteksi; PK.setKotor(t, true); t.destruktif = true;
      t.alasanUbah = "Berkas akan dikunci kata sandi; bila sandi lupa, berkas tidak bisa dibuka."; t.akhiranSalinan = "-terkunci";
      const ok = await PK.app.simpan(t, !!t.path);
      if (ok) PK.toast(v.user ? "Berkas terkunci: perlu sandi untuk membuka" : "Izin dibatasi dengan sandi pembatas", "info", 4000);
      else PK.toast("Kunci terpasang saat dokumen disimpan", "perlu", 4000);
    } catch (e) { PK.toast("Gagal memasang kunci: " + e.message, "galat", 5000); }
  }
  async function bukaKunci() {
    const t = tabAktif(); if (!t) return;
    let info = null; try { info = await PK.op("info", { id: t.id }); } catch {}
    if (info && !info.terenkripsi && info.proteksi !== "pasang") { PK.toast("Dokumen ini tidak dikunci", "perlu"); return; }
    const j = await api.dialog.tanya({ message: "Hapus kunci kata sandi?", detail: "Berkas akan bisa dibuka siapa saja tanpa sandi setelah disimpan.", buttons: ["Hapus kunci & simpan", "Batal"], defaultId: 0, cancelId: 1 });
    if (j !== 0) return;
    try {
      await PK.op("proteksiHapus", { id: t.id });
      PK.setKotor(t, true); t.destruktif = true; t.alasanUbah = "Kata sandi dihapus dari berkas."; t.akhiranSalinan = "-tanpa-sandi";
      if (await PK.app.simpan(t, false)) PK.toast("Kunci dihapus", "info", 3000);
    } catch (e) { PK.toast("Gagal: " + e.message, "galat", 5000); }
  }

  // ---------- konversi ----------
  async function keGambar() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const v = await PK.atur.form({
      judul: "Simpan halaman sebagai gambar", ikon: "bi-file-earmark-image", tombolOk: "Pilih folder…",
      isi: [
        fRentang("semua", n),
        { jenis: "radio", nama: "format", label: "Format", nilai: "png", opsi: [{ v: "png", t: "PNG (tajam)" }, { v: "jpg", t: "JPG (lebih kecil)" }] },
        { jenis: "pilih", nama: "dpi", label: "Resolusi", nilai: "150", opsi: [{ v: "96", t: "96 dpi (layar)" }, { v: "150", t: "150 dpi (umum)" }, { v: "200", t: "200 dpi" }, { v: "300", t: "300 dpi (cetak)" }] },
      ],
      validasi: v => R(v.rentang, n) ? "" : "Rentang halaman tidak valid.",
    });
    if (!v) return;
    const folder = await api.berkas.folder("Pilih folder untuk gambar"); if (!folder) return;
    const indices = R(v.rentang, n);
    kemajuanMulai(`Menyimpan ${indices.length} gambar…`);
    try {
      const { berkas } = await api.konversi.jalankan("gambar", { id: t.id, indices, dpi: +v.dpi, format: v.format, kualitas: 88, folder, namaDasar: namaDasar(t) });
      PK.toast(`${berkas.length} gambar disimpan di ${folder}`, "info", 4000);
      api.tampilkanDiFolder(berkas[0]);
    } catch (e) { PK.toast("Gagal: " + e.message, "galat", 5000); }
    finally { kemajuanSelesai(); }
  }
  async function keOffice(jenis) {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const def = { word: ["docx", "Dokumen Word", "Word"], excel: ["xlsx", "Buku kerja Excel", "Excel"], ppt: ["pptx", "Presentasi PowerPoint", "PowerPoint"] }[jenis];
    let adaWord = false; if (jenis === "word") { try { adaWord = await api.konversi.adaWord(); } catch {} }
    const ket = {
      word: adaWord ? "Memakai <b>Microsoft Word</b> yang terpasang (hasil paling rapi). Word akan terbuka sebentar; bila Word bertanya soal konversi PDF, tekan <b>OK</b>." : "Microsoft Word tidak ditemukan: dipakai konversi bawaan (teks, ukuran &amp; tebal huruf; tanpa gambar dan tata letak rumit).",
      excel: "Satu sheet per halaman. Teks dipecah ke kolom menurut posisinya, cocok untuk tabel sederhana. Tabel rumit/bergaris gabung mungkin perlu dirapikan.",
      ppt: "Satu halaman = satu slide (gambar halaman). Cocok untuk presentasi; teks di slide tidak bisa diedit.",
    }[jenis];
    const isi = [{ jenis: "html", html: `<div class="kecil" style="margin-bottom:8px">${ket}</div>` }];
    if (jenis !== "word") isi.push(fRentang("semua", n));
    if (jenis === "word" && adaWord) isi.push({ jenis: "cek", nama: "pakaiWord", label: "Cara", nilai: true, teks: "Pakai Microsoft Word" });
    const v = await PK.atur.form({ judul: `Ubah ke ${def[2]}`, ikon: { word: "bi-file-earmark-word", excel: "bi-file-earmark-excel", ppt: "bi-file-earmark-ppt" }[jenis], tombolOk: "Simpan sebagai…", isi, validasi: v => (v.rentang != null && !R(v.rentang, n)) ? "Rentang halaman tidak valid." : "" });
    if (!v) return;
    const tujuan = await api.konversi.simpanJenis(`${namaDasar(t)}.${def[0]}`, def[1], def[0]); if (!tujuan) return;
    kemajuanMulai(`Mengubah ke ${def[2]}…`);
    try {
      const args = { id: t.id, n, tujuan, indices: v.rentang != null ? R(v.rentang, n) : [...Array(n).keys()], pages: t.pages, pakaiWord: v.pakaiWord !== false };
      const h = await api.konversi.jalankan(jenis, args);
      kemajuanSelesai();
      const catatan = h && h.cara === "bawaan" && h.alasan ? `Dipakai konversi bawaan (${PK.pesan(h.alasan)}).\n` : "";
      const j = await api.dialog.tanya({ message: `${def[2]} selesai dibuat.`, detail: catatan + tujuan, buttons: ["Buka berkas", "Buka folder", "Tutup"], defaultId: 0, cancelId: 2 });
      if (j === 0) api.bukaBerkasLuar(tujuan); else if (j === 1) api.tampilkanDiFolder(tujuan);
    } catch (e) { PK.toast("Gagal mengubah: " + e.message, "galat", 6000); }
    finally { kemajuanSelesai(); }
  }

  // ---------- cetak ----------
  let printerCache = null;
  async function dialogCetak(sumber) {
    // sumber: [{id, pages, nama, sementara?}] — dokumen aktif atau banyak berkas
    const utama = sumber[0];
    const n = utama.pages.length;
    if (!printerCache) { try { printerCache = (await api.cetak.printer()).sort((a, b) => b.bawaan - a.bawaan); } catch { printerCache = []; } }
    const bawaan = (printerCache.find(p => p.bawaan) || printerCache[0] || {}).nama || "";
    const pilihanPrinter = printerCache.length ? printerCache.map(p => ({ v: p.nama, t: p.tampil + (p.bawaan ? " (bawaan)" : "") })) : [{ v: "", t: "(printer bawaan Windows)" }];
    const banyak = sumber.length > 1;
    const bolehIni = !utama.sementara; // "Halaman ini" hanya untuk dokumen yang sedang dibuka
    let urlPratinjau = null, ditutup = false;
    const v = await PK.atur.form({
      judul: banyak ? `Cetak ${sumber.length} berkas` : "Cetak", ikon: "bi-printer", tombolOk: "Cetak",
      isi: [
        { jenis: "html", html: `<div class="cetak-grid"><div class="cetak-opsi">` },
        { jenis: "pilih", nama: "printer", label: "Printer", nilai: PK.pengaturan.printer && printerCache.some(p => p.nama === PK.pengaturan.printer) ? PK.pengaturan.printer : bawaan, opsi: pilihanPrinter },
        ...(printerCache.length ? [{ jenis: "html", html: `<div class="f-baris"><label></label><div><button type="button" class="tautan" id="cp-pref" title="Jenis kertas (mis. kertas foto), kualitas cetak, tanpa tepi. Disimpan sebagai bawaan printer ini."><i class="bi bi-sliders"></i> Pengaturan printer (jenis kertas, kualitas)…</button></div></div>` }] : []),
        { jenis: "angka", nama: "salinan", label: "Jumlah salinan", nilai: 1, min: 1, max: 99 },
        ...(banyak ? [{ jenis: "html", html: `<div class="kecil" style="margin:0 0 8px">Semua halaman dari: ${sumber.map(s => s.nama).join(", ").replace(/</g, "&lt;")}</div>` }] : [
          { jenis: "radio", nama: "apa", label: "Halaman", nilai: "semua", opsi: [{ v: "semua", t: "Semua" }, ...(bolehIni ? [{ v: "ini", t: `Halaman ini (${(utama.current || 0) + 1})` }] : []), { v: "rentang", t: "Pilih" }] },
          { jenis: "teks", nama: "rentang", label: "Halaman mana", nilai: `1-${n}`, placeholder: `mis. 1-3, 5, ganjil` },
        ]),
        { jenis: "pilih", nama: "kertas", label: "Kertas", nilai: PK.pengaturan.kertas || "A4", opsi: [{ v: "A4", t: "A4" }, { v: "F4", t: "F4 / Folio (215×330)" }, { v: "Letter", t: "Letter" }, { v: "Legal", t: "Legal" }, { v: "A5", t: "A5" }, { v: "A3", t: "A3" }, { v: "A6", t: "A6" }, { v: "B5", t: "B5" }, { v: "4R", t: "Foto 4R (10×15 cm)" }, { v: "3R", t: "Foto 3R (9×13 cm)" }, { v: "5R", t: "Foto 5R (13×18 cm)" }, { v: "halaman", t: "Sesuai ukuran halaman PDF" }] },
        { jenis: "radio", nama: "orientasi", label: "Arah", nilai: "otomatis", opsi: [{ v: "otomatis", t: "Otomatis" }, { v: "potret", t: "Tegak" }, { v: "lanskap", t: "Mendatar" }] },
        { jenis: "radio", nama: "skala", label: "Ukuran", nilai: "muat", opsi: [{ v: "muat", t: "Muat ke kertas" }, { v: "asli", t: "Ukuran asli (100%)" }], ket: "Ukuran asli hanya untuk 1 halaman per lembar." },
        { jenis: "pilih", nama: "tepi", label: "Tepi kertas", nilai: PK.pengaturan.cetakTepi || "normal", opsi: [{ v: "normal", t: "Normal (6 mm, aman untuk semua printer)" }, { v: "kecil", t: "Kecil (3 mm)" }, { v: "tanpa", t: "Tanpa tepi (bila printer mendukung)" }], ket: "Tanpa tepi: pilih juga kertas \"Borderless/Tanpa tepi\" di Pengaturan printer." },
        { jenis: "radio", nama: "perLembar", label: "Halaman per lembar", nilai: "1", opsi: [{ v: "1", t: "1" }, { v: "2", t: "2" }, { v: "4", t: "4" }] },
        { jenis: "pilih", nama: "kualitas", label: "Kualitas", nilai: PK.pengaturan.cetakKualitas || "tinggi", opsi: [{ v: "standar", t: "Standar (200 dpi, cepat)" }, { v: "tinggi", t: "Tinggi (300 dpi)" }, { v: "foto", t: "Foto (600 dpi)" }] },
        { jenis: "radio", nama: "warna", label: "Warna", nilai: "warna", opsi: [{ v: "warna", t: "Berwarna" }, { v: "abu", t: "Hitam putih" }] },
        { jenis: "pilih", nama: "bolakBalik", label: "Bolak-balik", nilai: "simplex", opsi: [{ v: "simplex", t: "Satu sisi" }, { v: "longEdge", t: "Dua sisi, balik di sisi panjang" }, { v: "shortEdge", t: "Dua sisi, balik di sisi pendek" }] },
        { jenis: "cek", nama: "komentar", label: "Komentar & stempel", nilai: true, teks: "Ikut dicetak" },
        { jenis: "cek", nama: "coretan", label: "Coretan pena", nilai: true, teks: "Ikut dicetak" },
        { jenis: "cek", nama: "dialogWindows", label: "Lanjutan", nilai: false, teks: "Tampilkan dialog printer Windows sebelum mencetak" },
        { jenis: "html", html: `</div><div class="cetak-pratinjau"><div class="cp-gambar" id="cp-gambar"><span class="kecil">Memuat pratinjau…</span></div><div class="cp-nav"><button type="button" class="ikon-btn" id="cp-sebelum" title="Lembar sebelumnya" aria-label="Lembar sebelumnya" disabled><i class="bi bi-chevron-left"></i></button><div class="kecil" id="cp-info"></div><button type="button" class="ikon-btn" id="cp-berikut" title="Lembar berikutnya" aria-label="Lembar berikutnya" disabled><i class="bi bi-chevron-right"></i></button></div></div></div>` },
      ],
      setelahRender: (f, baca) => {
        const rentangBaris = f.querySelector('[data-nama="rentang"]');
        let tok = 0, ke = 0, jumlah = 1;
        const sebelum = $("#cp-sebelum", f), berikut = $("#cp-berikut", f), pref = $("#cp-pref", f);
        if (pref) pref.addEventListener("click", () => api.cetak.preferensi(baca().printer).catch(e => PK.toast(PK.pesan(e), "galat", 4000)));
        const segar = PK.debounce(async () => {
          if (ditutup) return; // dialog sudah ditutup: jangan render pratinjau sia-sia
          const v = baca();
          if (rentangBaris) rentangBaris.style.display = v.apa === "rentang" ? "" : "none";
          const indices = indeksDari(v, utama);
          const info = $("#cp-info", f), gb = $("#cp-gambar", f);
          if (!indices) { info.textContent = "Rentang halaman tidak valid"; sebelum.disabled = berikut.disabled = true; return; }
          const k = ++tok;
          try {
            sebelum.disabled = berikut.disabled = true;
            const h = await api.cetak.pratinjau({ id: utama.id, pages: utama.pages, indices, opsi: opsiDari(v), ke });
            if (k !== tok || ditutup) return;
            ke = h.ke; jumlah = h.lembar;
            sebelum.disabled = ke <= 0; berikut.disabled = ke >= jumlah - 1;
            gb.style.setProperty("--rasio", h.rasio);
            if (urlPratinjau) URL.revokeObjectURL(urlPratinjau);
            urlPratinjau = URL.createObjectURL(new Blob([h.png], { type: "image/png" }));
            gb.innerHTML = `<img src="${urlPratinjau}" alt="Pratinjau lembar ${ke + 1}">`;
            const salinan = Math.max(1, v.salinan || 1);
            info.textContent = `Lembar ${ke + 1} dari ${h.lembar}${banyak ? " (berkas pertama)" : ""} · hal. ${h.halaman.join(", ")} · ${h.kertas}` + (salinan > 1 ? ` · ${salinan} salinan` : "");
          } catch (e) { if (k === tok) info.textContent = "Pratinjau gagal: " + e.message; }
        }, 250);
        f.onchange = segar; f.oninput = segar; segar();
        sebelum.addEventListener("click", () => { if (ke > 0) { ke--; segar(); } });
        berikut.addEventListener("click", () => { if (ke < jumlah - 1) { ke++; segar(); } });
      },
      validasi: (v) => !(v.salinan >= 1 && v.salinan <= 99) ? "Jumlah salinan 1–99." : indeksDari(v, utama) ? "" : "Rentang halaman tidak valid.",
    });
    ditutup = true;
    if (urlPratinjau) URL.revokeObjectURL(urlPratinjau);
    if (!v) return null;
    PK.simpanPengaturan({ printer: v.printer, kertas: v.kertas, cetakTepi: v.tepi, cetakKualitas: v.kualitas });
    return v;
  }
  function indeksDari(v, s) {
    const n = s.pages.length;
    if (!v.apa || v.apa === "semua") return [...Array(n).keys()];
    if (v.apa === "ini") return [Math.min(n - 1, s.current || 0)];
    const r = R(v.rentang, n); return r && r.length ? r : null;
  }
  function opsiDari(v) { return { kertas: v.kertas, orientasi: v.orientasi, skala: v.skala, perLembar: +v.perLembar || 1, tepi: v.tepi || "normal", kualitas: v.kualitas || "tinggi", warna: v.warna || "warna", bolakBalik: v.bolakBalik || "simplex", komentar: v.komentar !== false, coretan: v.coretan !== false, printer: v.printer, salinan: +v.salinan || 1, dialogWindows: v.dialogWindows }; }
  async function jalankanCetak(sumber, v) {
    kemajuanMulai(sumber.length > 1 ? `Mencetak ${sumber.length} berkas…` : "Menyiapkan cetakan…");
    let total = 0;
    try {
      for (let k = 0; k < sumber.length; k++) {
        const s = sumber[k];
        kemajuanSet(k, sumber.length, `Mengirim ${s.nama} ke printer…`);
        const h = await api.cetak.jalankan({ id: s.id, pages: s.pages, indices: indeksDari(sumber.length > 1 ? { apa: "semua" } : v, s), opsi: opsiDari(v) });
        if (h.dibatalkan) { PK.toast("Cetak dibatalkan"); return; }
        total += h.lembar;
      }
      PK.toast(`Terkirim ke printer: ${total} lembar${sumber.length > 1 ? ` dari ${sumber.length} berkas` : ""}`, "info", 4000);
    } catch (e) { PK.toast(e.message, "galat", 6000); }
    finally { kemajuanSelesai(); }
  }
  async function cetak() {
    const t = tabAktif(); if (!t) return;
    const sumber = [{ id: t.id, pages: t.pages, nama: t.nama, current: t.current }];
    const v = await dialogCetak(sumber); if (!v) return;
    await jalankanCetak(sumber, v);
  }
  async function cetakBanyak() {
    if (cekSibuk()) return;
    const daftar = await api.berkas.pilihPdf("Pilih PDF yang akan dicetak", true);
    if (!daftar.length) return;
    const sumber = [];
    for (const p of daftar) {
      try {
        const h = await api.cetak.bukaSementara(p);
        if (h.butuhSandi) { await api.doc.tutup(h.id); PK.toast(`${p.split(/[\\/]/).pop()} terkunci sandi — dilewati`, "galat", 4000); continue; }
        sumber.push({ id: h.id, pages: h.pages, nama: p.split(/[\\/]/).pop(), sementara: true });
      } catch (e) { PK.toast(`Gagal membuka ${p.split(/[\\/]/).pop()}: ${e.message}`, "galat", 4000); }
    }
    try {
      if (!sumber.length) return;
      const v = await dialogCetak(sumber); if (!v) return;
      await jalankanCetak(sumber, v);
    } finally { for (const s of sumber) if (s.sementara) api.doc.tutup(s.id); }
  }

  return { ocr, kompres, proteksi, bukaKunci, keGambar, keOffice, cetak, cetakBanyak, kemajuanMulai, kemajuanSet, kemajuanSelesai };
})();
