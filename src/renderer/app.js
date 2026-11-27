// Inti aplikasi: tab dokumen, buka/simpan, pita, pintasan, halaman Mulai, tema, slide show.
(async () => {
  const api = window.pdfku;
  const V = PK.viewer, P = PK.panels;
  const $ = PK.$, $$ = PK.$$;

  PK.info = await api.info();
  PK.pengaturan = await api.pengaturan.baca();
  $("#merek").lastChild.textContent = ` GarudaPDF ${PK.info.versi}`;
  $("#mulai-versi").textContent = `Versi ${PK.info.versi} · aplikasi PDF pribadi, tanpa internet`;
  PK.terapkanTema();
  $("#btn-malam").classList.toggle("aktif", !!PK.pengaturan.malam);
  $("#btn-jari").classList.toggle("aktif", !!PK.pengaturan.jariMenggambar);
  terapkanGayaPena();
  PK.pengaturan.komen = { warna: "#e11d48", isi: "#ffffff", isiAktif: false, tebal: 2, ukuran: 12, opasitas: 1, ...(PK.pengaturan.komen || {}) };
  PK.komen.pasangGaya();

  // ---------- tab dokumen ----------
  function namaBerkas(p) { return p.split(/[\\/]/).pop(); }
  // bilah tab dokumen bisa digeser kiri-kanan dengan roda mouse; tab aktif selalu terlihat
  const daftarTab = $("#doctabs-daftar");
  daftarTab.addEventListener("wheel", (e) => { if (daftarTab.scrollWidth > daftarTab.clientWidth) { daftarTab.scrollLeft += e.deltaY || e.deltaX; e.preventDefault(); } }, { passive: false });
  function gambarTabs() {
    const daftar = $("#doctabs-daftar");
    daftar.innerHTML = "";
    for (const t of PK.tabs) {
      const b = document.createElement("button");
      b.className = "dtab" + (t === PK.tab ? " aktif" : "") + (t.kotor ? " kotor" : "");
      b.dataset.id = t.id; b.title = t.path;
      b.innerHTML = `<i class="bi bi-file-earmark-pdf"></i><span class="nama">${esc(t.nama)}</span><span class="tutup" title="Tutup"><i class="bi bi-x"></i></span>`;
      b.addEventListener("click", (e) => { if (e.target.closest(".tutup")) tutupTab(t); else aktifkan(t); });
      b.addEventListener("auxclick", (e) => { if (e.button === 1) tutupTab(t); });
      daftar.appendChild(b);
    }
    $(".dtab.mulai").classList.toggle("aktif", !PK.tab);
    const aktifEl = daftarTab.querySelector(".dtab.aktif"); if (aktifEl) aktifEl.scrollIntoView({ inline: "nearest", block: "nearest" });
    $$(".butuh-dok").forEach(b => b.disabled = !PK.tab);
    api.setAdaKotor(PK.tabs.some(x => x.kotor)); // proses utama menahan tombol X bila ada yang belum disimpan
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  function aktifkan(t) {
    if (PK.slide && PK.slide.aktif() && t !== PK.tab) slideshow(false); // ganti dokumen saat presentasi: keluar dulu
    PK.tab = t;
    $("#mulai").classList.toggle("tampil", !t);
    V.pasang(t);
    P.pasang(t);
    PK.komen.pasang(t);
    PK.edit.pasang(t);
    gambarTabs();
    if (t) { document.title = `${t.kotor ? "• " : ""}${t.nama} – GarudaPDF`; V.penampil.focus(); }
    else { document.title = "GarudaPDF"; muatTerbaru(); }
  }
  PK.setKotor = (t, v) => { if (t.kotor !== v) { t.kotor = v; gambarTabs(); if (t === PK.tab) document.title = `${v ? "• " : ""}${t.nama} – GarudaPDF`; } };

  // buka berkas lalu langsung tampilkan dokumennya (halaman Berkas ditutup). Klik ganda / klik berulang saat berkas
  // masih dimuat tidak membuka salinan kedua.
  const sedangDibuka = new Map();
  function bukaBerkas(p) {
    if (!backstage.hidden) { tutupBackstage(); pilihTabPita("beranda"); } // dari halaman Berkas: langsung ke dokumen, pita Beranda
    const ada = PK.tabs.find(t => t.path.toLowerCase() === p.toLowerCase());
    if (ada) { aktifkan(ada); return Promise.resolve(); }
    const kunci = p.toLowerCase();
    if (!sedangDibuka.has(kunci)) sedangDibuka.set(kunci, bukaBerkasBaru(p).finally(() => sedangDibuka.delete(kunci)));
    return sedangDibuka.get(kunci);
  }
  async function bukaBerkasBaru(p) {
    let hasil;
    document.body.classList.add("memuat"); document.body.style.cursor = "progress";
    try { hasil = await api.doc.buka(p); }
    catch (e) { PK.toast("Gagal membuka: " + e.message, "galat", 4000); return; }
    finally { document.body.style.cursor = ""; document.body.classList.remove("memuat"); }
    while (hasil.butuhSandi) {
      const sandi = await mintaSandi(namaBerkas(p));
      if (sandi == null) { await api.doc.tutup(hasil.id); return; }
      const r = await api.doc.sandi(hasil.id, sandi, p);
      if (r.ok) { hasil = { ...hasil, ...r, butuhSandi: false }; break; }
      mintaSandi._ulang = true;
    }
    buatTab(hasil, p, namaBerkas(p));
  }
  function buatTab(hasil, p, nama) {
    const t = {
      id: hasil.id, path: p || "", nama, judul: hasil.judul, pages: hasil.pages, outline: hasil.outline,
      zoom: 1.333, zoomMode: PK.pengaturan.zoom || "lebar", rot: 0, mode: PK.pengaturan.mode || "terus", current: 0,
      ink: {}, inkDimuat: new Set(), undo: [], redo: [], kotor: !p, cache: new Map(), gen: 0, cari: null, thumbVer: {}, pilih: new Set(),
    };
    PK.tabs.push(t);
    aktifkan(t);
    if (PK.pengaturan.panel) P.buka(PK.pengaturan.panel, true);
    // dokumen berformulir: mode isi formulir langsung aktif (kolom biru bisa diklik)
    PK.op("formulirAda", { id: t.id }).then(r => { if (r.jumlah && PK.tab === t && !t.modeFormulir) PK.edit.toggleFormulir(true); }).catch(() => {});
    return t;
  }
  // setelah operasi halaman: struktur dokumen berubah, bangun ulang penampil & panel
  function muatUlangTab(t, hasil, pilihBaru) {
    t.pages = hasil.pages; t.outline = hasil.outline; if (hasil.judul != null) t.judul = hasil.judul;
    for (const u of t.cache.values()) URL.revokeObjectURL(u);
    t.cache.clear(); t.ink = {}; t.inkDimuat = new Set(); t.cari = null; t.thumbVer = {}; t.anot = {}; t.anotTerpilih = null; t._kataSel = {}; // riwayat Urungkan tetap (dikosongkan bila dokumen dibuka ulang dari berkas)
    t.current = Math.max(0, Math.min(t.pages.length - 1, pilihBaru && pilihBaru.length ? pilihBaru[0] : t.current));
    t.pilih = new Set(pilihBaru || []); t.teksBlok = {}; t.gambar = {}; t.kata = {}; t.form = {}; t.objekTerpilih = null; t.teksTerpilih = null; t.areaTerpilih = null; t.seleksi = null;
    if (PK.tab === t) { V.pasang(t); P.pasang(t); PK.komen.pasang(t); }
    t.destruktif = true;
    PK.setKotor(t, true);
  }
  async function muatUlang() {
    const t = PK.tab; if (!t) return;
    if (!t.path) { PK.toast("Dokumen ini belum punya berkas — tidak ada yang bisa dimuat ulang", "galat"); return; }
    if (t.kotor) { const j = await api.dialog.tanya({ message: `Batalkan semua perubahan pada "${t.nama}"?`, detail: "Dokumen dibuka ulang dari berkas yang tersimpan. Perubahan yang belum disimpan hilang.", buttons: ["Batalkan semua perubahan", "Tidak"], defaultId: 1, cancelId: 1 }); if (j !== 0) return; }
    try {
      let hasil = await api.doc.buka(t.path);
      while (hasil.butuhSandi) {
        const sandi = await mintaSandi(t.nama);
        if (sandi == null) { await api.doc.tutup(hasil.id); return; }
        const r = await api.doc.sandi(hasil.id, sandi, t.path);
        if (r.ok) { hasil = { ...hasil, ...r, butuhSandi: false }; break; }
        mintaSandi._ulang = true;
      }
      await api.doc.tutup(t.id);
      t.id = hasil.id; t.undo = []; t.redo = [];
      muatUlangTab(t, hasil, []);
      t.destruktif = false; t.timpaDisetujui = false; t.alasanUbah = ""; t.akhiranSalinan = "";
      PK.setKotor(t, false);
      PK.toast("Semua perubahan dibatalkan; dokumen dibuka ulang dari berkas");
    } catch (e) { PK.toast("Gagal memuat ulang: " + e.message, "galat", 4000); }
  }
  function seretSelesai() { seretHitung = 0; $("#seret-petunjuk").hidden = true; }
  PK.app = { bukaBerkas, aktifkan, buatTab, muatUlangTab, seretSelesai, pilihTabPita: (n) => pilihTabPita(n), simpan: (t, sebagai) => simpan(t, sebagai) };
  async function bukaBanyak(daftar) { for (const p of daftar) await bukaBerkas(p); }

  async function tutupTab(t) {
    if (document.body.classList.contains("sibuk")) { PK.toast("Tunggu proses yang sedang berjalan selesai", "perlu"); return false; }
    if (PK.slide && PK.slide.aktif() && t === PK.tab) await slideshow(false);
    if (t.kotor) {
      const j = await api.dialog.tanya({ message: `Simpan perubahan pada "${t.nama}"?`, detail: "Bila tidak disimpan, perubahan akan hilang.", buttons: ["Simpan", "Jangan simpan", "Batal"], defaultId: 0, cancelId: 2 });
      if (j === 2) return false;
      if (j === 0) { const ok = await simpan(t); if (!ok) return false; }
    }
    await api.doc.tutup(t.id);
    for (const u of t.cache.values()) URL.revokeObjectURL(u);
    const k = PK.tabs.indexOf(t);
    PK.tabs.splice(k, 1);
    if (t === PK.tab) aktifkan(PK.tabs[Math.min(k, PK.tabs.length - 1)] || null); // tutup tab latar: tab aktif tetap
    else gambarTabs();
    return true;
  }
  // tombol X jendela: tanyakan tiap dokumen yang belum disimpan, baru tutup aplikasi
  let sedangMenutup = false;
  api.padaMintaTutup(async () => {
    if (sedangMenutup) return; sedangMenutup = true;
    try {
      for (const t of [...PK.tabs].filter(x => x.kotor)) { aktifkan(t); if (!(await tutupTab(t))) return; }
      api.tutupAplikasi();
    } finally { sedangMenutup = false; }
  });

  // nama saran "Simpan sebagai salinan": <nama><akhiran>.pdf di folder yang sama (tidak menimpa asli bila langsung Enter)
  function saranSalinan(t) {
    const dasar = (t.path || t.nama || "dokumen.pdf").replace(/\.pdf$/i, "");
    return `${dasar}${t.akhiranSalinan || " (salinan)"}.pdf`;
  }
  async function simpan(t, sebagai) {
    if (!t) return false;
    let tujuan = t.path;
    if (!sebagai && tujuan && t.destruktif && !t.timpaDisetujui) {
      // perubahan besar: tanya dulu sebelum menimpa berkas asli; alasan disesuaikan dengan jenis perubahan
      const j = await api.dialog.tanya({ message: `Timpa berkas asli "${t.nama}"?`, detail: (t.alasanUbah || "Perubahan ini mengubah isi halaman (halaman dihapus/diubah, teks diganti, atau diratakan).") + " Simpan sebagai salinan baru agar berkas asli tetap utuh.", buttons: ["Simpan sebagai salinan…", "Timpa berkas asli", "Batal"], defaultId: 0, cancelId: 2 });
      if (j === 2) return false;
      if (j === 0) sebagai = true; else t.timpaDisetujui = true;
    }
    if (sebagai || !tujuan) { tujuan = await api.dialog.simpan(tujuan && sebagai ? saranSalinan(t) : (t.path || t.nama)); if (!tujuan) return false; }
    try {
      const r = await api.doc.simpan(t.id, tujuan);
      t.path = tujuan; t.nama = namaBerkas(tujuan); t.destruktif = false; t.timpaDisetujui = false; t.alasanUbah = ""; t.akhiranSalinan = "";
      PK.setKotor(t, false); gambarTabs();
      PK.toast(`Tersimpan: ${t.nama} (${(r.ukuran / 1024).toFixed(0)} KB) di ${tujuan.replace(/[\\/][^\\/]+$/, "")}`, "info", 3500);
      return true;
    } catch (e) { PK.toast("Gagal menyimpan: " + e.message, "galat", 4000); return false; }
  }

  function mintaSandi(nama) {
    return new Promise(res => {
      const dlg = $("#dlg-sandi"), inp = $("#dlg-sandi-input");
      $("#dlg-sandi-nama").textContent = nama; inp.value = "";
      $("#dlg-sandi-salah").hidden = !mintaSandi._ulang; mintaSandi._ulang = false;
      $("#dlg-sandi-batal").onclick = () => dlg.close("batal");
      dlg.onclose = () => res(dlg.returnValue === "ok" ? inp.value : null);
      dlg.showModal(); inp.focus();
    });
  }

  // ---------- halaman Mulai: berkas terbaru ----------
  // daftar berkas terbaru dirender ke halaman Mulai dan ke halaman Berkas (backstage)
  async function muatTerbaru() {
    const daftar = await api.terbaru.baca();
    const urut = [...daftar].sort((a, b) => (b.pinned - a.pinned) || (b.at - a.at));
    for (const wadah of [$("#terbaru-daftar"), $("#bs-terbaru")]) { wadah.innerHTML = ""; isiTerbaru(wadah, urut); }
  }
  function isiTerbaru(wadah, urut) {
    if (!urut.length) { wadah.innerHTML = `<div class="kosong">Belum ada berkas terbaru.</div>`; return; }
    for (const r of urut) {
      const d = document.createElement("div");
      d.className = "terbaru" + (r.pinned ? " pin" : ""); d.title = r.path;
      d.innerHTML = `<i class="bi bi-file-earmark-pdf-fill ikon"></i><div class="teks"><div class="nama">${esc(r.nama)}</div><div class="jalur">${esc(r.path)}</div></div>
        <div class="aksi"><button class="pin-btn" title="${r.pinned ? "Lepas sematan" : "Sematkan"}"><i class="bi bi-pin-angle${r.pinned ? "-fill" : ""}"></i></button><button class="hapus-btn" title="Hapus dari daftar"><i class="bi bi-x-lg"></i></button></div>`;
      d.addEventListener("click", (e) => {
        if (e.target.closest(".pin-btn")) { api.terbaru.pin(r.path, !r.pinned).then(muatTerbaru); return; }
        if (e.target.closest(".hapus-btn")) { api.terbaru.hapus(r.path).then(muatTerbaru); return; }
        bukaBerkas(r.path);
      });
      wadah.appendChild(d);
    }
  }
  for (const id of ["#terbaru-bersihkan", "#bs-terbaru-bersihkan"]) $(id).addEventListener("click", async () => { await api.terbaru.bersihkan(); muatTerbaru(); PK.toast("Daftar terbaru dibersihkan (yang disematkan tetap)"); });

  // ---------- Berkas: halaman penuh (backstage) ----------
  const backstage = $("#backstage");
  let tabPitaSebelum = "beranda";
  function bukaBackstage(view = "buka") {
    tabPitaSebelum = ($(".rtab.aktif") || {}).dataset ? $(".rtab.aktif").dataset.rtab : "beranda";
    if (tabPitaSebelum === "berkas") tabPitaSebelum = "beranda";
    $$(".rtab").forEach(x => x.classList.toggle("aktif", x.dataset.rtab === "berkas"));
    backstage.hidden = false; document.body.classList.add("backstage-buka");
    pilihViewBackstage(view);
    muatTerbaru();
  }
  function tutupBackstage() {
    if (backstage.hidden) return;
    backstage.hidden = true; document.body.classList.remove("backstage-buka");
    $$(".rtab").forEach(x => x.classList.toggle("aktif", x.dataset.rtab === tabPitaSebelum));
  }
  function pilihViewBackstage(view) {
    $$(".bs-view").forEach(v => v.classList.toggle("aktif", v.dataset.bs === view));
    $$(".bs-item[data-bs]").forEach(b => b.classList.toggle("aktif", b.dataset.bs === view));
    if (view === "info") $("#bs-info").innerHTML = PK.tab ? htmlInfo(PK.tab) : `<div class="kosong">Tidak ada dokumen terbuka.</div>`;
    if (view === "tentang") $("#tentang-versi").textContent = "versi " + PK.info.versi;
  }
  backstage.addEventListener("click", async (e) => {
    const salin = e.target.closest("[data-salin]"); if (salin) { try { await navigator.clipboard.writeText(salin.dataset.salin); PK.toast("Nomor rekening disalin"); } catch { PK.toast("Gagal menyalin", "galat"); } return; }
    const buka = e.target.closest("[data-buka]"); if (buka) { api.bukaTautan(buka.dataset.buka); return; }
    const b = e.target.closest(".bs-item, [data-aksi]"); if (!b || b.disabled) return;
    if (b.dataset.bs) { pilihViewBackstage(b.dataset.bs); return; }
    if (b.dataset.aksi && b.dataset.aksi !== "tema") setTimeout(tutupBackstage, 0); // aksi dijalankan oleh penangan data-aksi global, lalu kembali ke dokumen
  });
  PK.app.tutupBackstage = tutupBackstage;

  // ---------- pita ----------
  $$(".rtab").forEach(b => b.addEventListener("click", () => {
    if (b.dataset.rtab === "berkas") { if (backstage.hidden) bukaBackstage(); else tutupBackstage(); return; }
    tutupBackstage();
    $$(".rtab").forEach(x => x.classList.toggle("aktif", x === b));
    $$(".rpanel").forEach(p => p.classList.toggle("aktif", p.dataset.rpanel === b.dataset.rtab));
    if ($(".ribbon").classList.contains("lipat")) { lipatOtomatis = false; setLipat(false); }
    if (b.dataset.rtab === "atur" && PK.tab && P.panelAktif() !== "thumb") P.buka("thumb", true); // operasi Atur memakai pilihan di thumbnail
  }));
  function setLipat(lipat) {
    $(".ribbon").classList.toggle("lipat", lipat);
    $("#btn-ribbon-lipat").innerHTML = lipat ? '<i class="bi bi-chevron-down"></i><span>Tampilkan pita</span>' : '<i class="bi bi-chevron-up"></i><span>Sembunyikan pita</span>';
    setTimeout(() => PK.tab && PK.tab.zoomMode && V.ukurUlang(PK.tab), 20);
  }
  $("#btn-ribbon-lipat").addEventListener("click", () => { lipatOtomatis = false; setLipat(!$(".ribbon").classList.contains("lipat")); });
  // jendela pendek (seperempat layar, Win + panah): pita disembunyikan sendiri agar halaman tetap terlihat; klik nama tab untuk membukanya
  let lipatOtomatis = false, tadiPendek = false;
  function cekTinggiJendela() {
    const pendek = innerHeight < 520, r = $(".ribbon");
    if (pendek && !tadiPendek && !r.classList.contains("lipat")) { lipatOtomatis = true; setLipat(true); } // baru saja jadi pendek
    else if (!pendek && tadiPendek && lipatOtomatis) { lipatOtomatis = false; setLipat(false); }    // tinggi lagi: kembalikan
    tadiPendek = pendek;
  }
  window.addEventListener("resize", PK.debounce(cekTinggiJendela, 150));
  cekTinggiJendela();
  // pita lebih lebar dari jendela: roda mouse menggeser ke samping, tepi kanan memudar sebagai tanda
  const panelPita = $("#ribbon-panels");
  function cekLuapPita() { panelPita.classList.toggle("luap-kanan", panelPita.scrollLeft + panelPita.clientWidth < panelPita.scrollWidth - 4); }
  panelPita.addEventListener("wheel", (e) => { if (panelPita.scrollWidth > panelPita.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { panelPita.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  panelPita.addEventListener("scroll", cekLuapPita, { passive: true });
  window.addEventListener("resize", PK.debounce(cekLuapPita, 100));
  $$(".rtab").forEach(b => b.addEventListener("click", () => { panelPita.scrollLeft = 0; requestAnimationFrame(cekLuapPita); }));
  requestAnimationFrame(cekLuapPita);
  $$(".alat").forEach(b => b.addEventListener("click", () => {
    const a = b.dataset.alat; V.setAlat(a);
    const dariBeranda = !!b.closest('[data-rpanel="beranda"]');
    if (a === "seleksi") { PK.toast("Seret melewati teks untuk memblok, lalu Ctrl+C", "info", 2500); }
    else if (PK.komen.ALAT.has(a)) pilihTabPita("komentar"); // warna dan ukurannya ada di sana
    else if (PK.edit.ALAT.has(a)) pilihTabPita("edit");
    else if ((a === "pena" || a === "penghapus") && dariBeranda) { if (!PK._infoPena) { PK._infoPena = true; PK.toast("Warna, tebal, dan ukuran penghapus ada di tab Pena", "info", 3000); } }
    else if (a !== "tangan" && !dariBeranda) pilihTabPita("pena");
  }));
  if (PK.pengaturan.editFont) $("#edit-font").value = PK.pengaturan.editFont;
  function pilihTabPita(nama) { const b = $(`.rtab[data-rtab="${nama}"]`); if (b && !b.classList.contains("aktif")) b.click(); }
  $$(".mode").forEach(b => b.addEventListener("click", () => V.setMode(b.dataset.mode)));
  $$(".panel-btn").forEach(b => b.addEventListener("click", () => P.buka(b.dataset.panel)));

  function terapkanGayaPena() {
    const p = PK.pengaturan.pena;
    $$("#warna-pena .warna[data-warna]").forEach(b => b.classList.toggle("aktif", b.dataset.warna === p.warna));
    $$("#tebal-pena .tebal").forEach(b => b.classList.toggle("aktif", +b.dataset.tebal === p.lebar));
    $$("#tebal-hapus .tebal").forEach(b => b.classList.toggle("aktif", +b.dataset.hapus === PK.pengaturan.penghapus));
    $("#warna-bebas").value = p.warna;
    document.documentElement.style.setProperty("--warna-pena", p.warna);
  }
  $$("#warna-pena .warna[data-warna]").forEach(b => b.addEventListener("click", () => { PK.simpanPengaturan({ pena: { ...PK.pengaturan.pena, warna: b.dataset.warna } }); terapkanGayaPena(); }));
  $("#warna-bebas").addEventListener("input", (e) => { PK.simpanPengaturan({ pena: { ...PK.pengaturan.pena, warna: e.target.value } }); terapkanGayaPena(); });
  $$("#tebal-pena .tebal").forEach(b => b.addEventListener("click", () => { PK.simpanPengaturan({ pena: { ...PK.pengaturan.pena, lebar: +b.dataset.tebal } }); terapkanGayaPena(); }));
  $$("#tebal-hapus .tebal").forEach(b => b.addEventListener("click", () => { PK.simpanPengaturan({ penghapus: +b.dataset.hapus }); terapkanGayaPena(); V.setAlat(V.alatSekarang()); }));

  const aksi = {
    buka: async () => { const d = await api.dialog.buka(); await bukaBanyak(d); },
    mulai: () => aktifkan(null),
    simpan: () => simpan(PK.tab),
    "simpan-sebagai": () => simpan(PK.tab, true),
    "tampilkan-folder": () => PK.tab && (PK.tab.path ? api.tampilkanDiFolder(PK.tab.path) : PK.toast("Dokumen belum disimpan ke berkas", "perlu")),
    "muat-ulang": () => muatUlang(),
    "atur-sisip": () => PK.atur.sisip(), "atur-hapus": () => PK.atur.hapus(), "atur-ekstrak": () => PK.atur.ekstrak(), "atur-pisah": () => PK.atur.pisah(), "atur-ganti": () => PK.atur.ganti(),
    "atur-duplikat": () => PK.atur.duplikat(), "atur-tukar": () => PK.atur.tukar(), "atur-balik": () => PK.atur.balik(),
    "atur-putar-kiri": () => PK.atur.putar(-90), "atur-putar-kanan": () => PK.atur.putar(90),
    "edit-tambah-gambar": () => PK.edit.tambahGambar(), "edit-hapus-objek": () => PK.edit.hapusObjekTerpilih(), "edit-formulir": () => PK.edit.toggleFormulir(), "edit-ratakan": () => PK.edit.ratakan(),
    "komen-stempel": () => PK.komen.bukaGaleri("stempel"), "komen-ttd": () => PK.komen.bukaGaleri("ttd"), "komen-hapus": () => PK.komen.hapusTerpilih(), "komen-penulis": () => PK.komen.aturPenulis(),
    "alat-ocr": () => PK.alat.ocr(), "pdf-baru": () => PK.atur.pdfBaru(), "alat-kompres": () => PK.alat.kompres(), "kompres-tinggi": () => PK.alat.kompres("tinggi"), "kompres-sedang": () => PK.alat.kompres("sedang"), "kompres-kecil": () => PK.alat.kompres("kecil"), "gambar-nada": () => PK.edit.nadaGambar(), "gambar-potong": () => PK.edit.mulaiPotong(), "gambar-depan": () => PK.edit.lapisGambar("depan"), "gambar-belakang": () => PK.edit.lapisGambar("belakang"), "alat-kunci": () => PK.alat.proteksi(), "alat-buka-kunci": () => PK.alat.bukaKunci(),
    cetak: () => PK.alat.cetak(), "cetak-banyak": () => PK.alat.cetakBanyak(),
    "ke-word": () => PK.alat.keOffice("word"), "ke-excel": () => PK.alat.keOffice("excel"), "ke-ppt": () => PK.alat.keOffice("ppt"), "ke-gambar": () => PK.alat.keGambar(),
    "atur-gabung": () => PK.atur.gabung(), "atur-nomor": () => PK.atur.nomor(), "atur-header": () => PK.atur.headerFooter(), "atur-watermark": () => PK.atur.watermark(),
    tutup: () => PK.tab && tutupTab(PK.tab),
    info: () => tampilkanInfo(),
    "zoom-kurang": () => V.zoomLangkah(-1), "zoom-tambah": () => V.zoomLangkah(1),
    "zoom-lebar": () => V.setZoomMode("lebar"), "zoom-halaman": () => V.setZoomMode("halaman"), "zoom-asli": () => V.setZoomPersen(1),
    "putar-kiri": () => V.putar(-90), "putar-kanan": () => V.putar(90),
    "hal-awal": () => V.keHalaman(0), "hal-akhir": () => PK.tab && V.keHalaman(PK.tab.pages.length - 1),
    "hal-sebelum": () => PK.tab && V.keHalaman(PK.tab.current - 1), "hal-sesudah": () => PK.tab && V.keHalaman(PK.tab.current + 1),
    cari: () => { P.buka("cari", true); },
    slideshow: () => slideshow(true), "slideshow-awal": () => slideshow(true, true),
    malam: () => { const v = !PK.pengaturan.malam; PK.simpanPengaturan({ malam: v }); $("#btn-malam").classList.toggle("aktif", v); V.setMalam(v); },
    tema: () => togglePopover(),
    undo: () => V.undo(), redo: () => V.redo(),
    "hapus-tinta-halaman": () => V.bersihkanHalaman(), "hapus-tinta-semua": () => V.bersihkanSemua(),
    "ke-pdf": async () => { const d = await api.pilihSumberPdf(); if (d.length) jadikanPdf(d); },
    keluar: () => { tutupBackstage(); api.padaMintaTutup ? window.close() : window.close(); },
    jari: () => { const v = !PK.pengaturan.jariMenggambar; PK.simpanPengaturan({ jariMenggambar: v }); $("#btn-jari").classList.toggle("aktif", v); PK.toast(v ? "Jari sekarang menggambar; dua jari untuk geser/zoom" : "Jari sekarang menggeser; pena/mouse untuk menggambar"); },
  };
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-aksi]"); if (!b || b.disabled) return;
    const f = aksi[b.dataset.aksi]; if (f) f();
  });

  // status bar
  $("#hal-input").addEventListener("keydown", (e) => { if (e.key === "Enter") { V.keHalaman((+e.target.value || 1) - 1); V.penampil.focus(); } });
  $("#hal-input").addEventListener("focus", (e) => e.target.select());
  $("#zoom-pilih").addEventListener("change", (e) => { const v = e.target.value; if (v === "lebar" || v === "halaman") V.setZoomMode(v); else V.setZoomPersen(+v); V.penampil.focus(); });

  // cari cepat di pita
  $("#cari-cepat").addEventListener("keydown", (e) => { if (e.key === "Enter") P.cari(e.target.value); });
  $("#cari-cepat").addEventListener("input", (e) => { if (!e.target.value) P.cari(""); }); // tombol × = bersihkan sorotan

  // ---------- tema ----------
  const pop = $("#pop-tema");
  function togglePopover(paksa) { pop.hidden = paksa === undefined ? !pop.hidden : !paksa; }
  $("#btn-tema").addEventListener("click", (e) => { e.stopPropagation(); togglePopover(); });
  document.addEventListener("click", (e) => { if (!pop.hidden && !e.target.closest("#pop-tema") && !e.target.closest("#btn-tema") && !e.target.closest('[data-aksi="tema"]')) pop.hidden = true; });
  $$(".tema-kartu").forEach(b => b.addEventListener("click", () => { PK.simpanPengaturan({ tema: b.dataset.tema }); PK.terapkanTema(); }));
  $$(".aksen").forEach(b => b.addEventListener("click", () => { PK.simpanPengaturan({ aksen: b.dataset.aksen }); PK.terapkanTema(); }));

  // ---------- jadikan PDF (gambar / Office) ----------
  // semua berkas dikonversi dalam satu panggilan (satu instance Office, satu pesan), lalu PDF-nya dibuka
  async function jadikanPdf(daftar) {
    if (!daftar.length) return;
    PK.alat.kemajuanMulai("Menjadikan PDF…"); PK.alat.kemajuanSet(0, daftar.length, daftar.length > 1 ? `Mengubah ${daftar.length} berkas…` : `Mengubah ${daftar[0].split(/[\\/]/).pop()}…`);
    let hasil = [];
    try { hasil = await api.kePdf(daftar); }
    catch (e) { PK.toast("Gagal menjadikan PDF: " + PK.pesan(e), "galat", 6000); return; }
    finally { PK.alat.kemajuanSelesai(); }
    const sukses = hasil.filter(h => h.ok), gagal = hasil.filter(h => !h.ok);
    for (const h of sukses) await bukaBerkas(h.tujuan);
    if (gagal.length) await api.dialog.tanya({ message: `${gagal.length} berkas gagal dijadikan PDF`, detail: gagal.map(h => `• ${h.sumber.split(/[\\/]/).pop()}: ${PK.pesan(h.galat)}`).join("\n"), buttons: ["Tutup"], defaultId: 0, cancelId: 0 });
    if (sukses.length) PK.toast(`${sukses.length} berkas dijadikan PDF (disimpan di folder yang sama)`, "info", 4000);
  }
  api.padaKePdf((daftar) => jadikanPdf(daftar));

  // ---------- info dokumen ----------
  function htmlInfo(t) {
    const p0 = t.pages[0];
    const mm = v => (v * 25.4 / 72).toFixed(0);
    return [["Nama", t.nama], ["Lokasi", t.path || "(belum disimpan)"], ["Judul", t.judul || "–"], ["Halaman", t.pages.length], ["Ukuran hal. 1", `${mm(p0.w)} × ${mm(p0.h)} mm`], ["Bookmark", (t.outline || []).length ? "ada" : "tidak ada"], ["Perubahan", t.kotor ? "belum disimpan" : "tersimpan"]]
      .map(([k, v]) => `<b>${k}</b><span>${esc(v)}</span>`).join("");
  }
  function tampilkanInfo() {
    const t = PK.tab; if (!t) return;
    if (!backstage.hidden) { pilihViewBackstage("info"); return; }
    const p0 = t.pages[0];
    const mm = v => (v * 25.4 / 72).toFixed(0);
    $("#dlg-info-isi").innerHTML = [["Nama", t.nama], ["Lokasi", t.path], ["Judul", t.judul || "–"], ["Halaman", t.pages.length], ["Ukuran hal. 1", `${mm(p0.w)} × ${mm(p0.h)} mm`], ["Bookmark", (t.outline || []).length ? "ada" : "tidak ada"]]
      .map(([k, v]) => `<b>${k}</b><span>${String(v).replace(/</g, "&lt;")}</span>`).join("");
    $("#dlg-info").showModal();
  }

  // ---------- slide show ----------
  // Slide show: layar penuh, satu halaman pas layar, bilah kendali (muncul saat mouse bergerak), pena/penghapus untuk
  // menandai saat presentasi, layar hitam (B) / putih (W), navigasi keyboard & clicker presentasi (PgUp/PgDn).
  let petunjukSlide = null, tSembunyi = null;
  const bilah = $("#slide-bilah"), tirai = $("#slide-tirai");
  const diSlide = () => document.body.classList.contains("slideshow");
  function perbaruiSlide() {
    const t = PK.tab; if (!t || !diSlide()) return;
    $("#slide-hal").textContent = `${t.current + 1} / ${t.pages.length}`;
    const a = V.alatSekarang();
    $$("[data-slide]", bilah).forEach(b => b.classList.toggle("aktif", b.dataset.slide === a || (b.dataset.slide === "hitam" && !tirai.hidden)));
  }
  function tampilkanBilah() {
    if (!diSlide()) return;
    bilah.classList.remove("redup"); document.body.classList.remove("kursor-sembunyi");
    clearTimeout(tSembunyi);
    tSembunyi = setTimeout(() => { if (!bilah.matches(":hover")) { bilah.classList.add("redup"); if (V.alatSekarang() === "tangan") document.body.classList.add("kursor-sembunyi"); } }, 2500);
  }
  function setTirai(jenis) {
    if (!jenis || (!tirai.hidden && tirai.classList.contains("putih") === (jenis === "putih"))) { tirai.hidden = true; }
    else { tirai.hidden = false; tirai.classList.toggle("putih", jenis === "putih"); }
    perbaruiSlide();
  }
  let tabSlide = null; // tab tempat presentasi dimulai (dipulihkan saat keluar walau tab berganti)
  async function slideshow(aktif, dariAwal) {
    const t = aktif ? PK.tab : (tabSlide || PK.tab); if (!t) return;
    if (aktif) {
      if (diSlide()) return;
      tabSlide = t;
      t._sebelumSlide = { mode: t.mode, zoomMode: t.zoomMode, zoom: t.zoom, alat: V.alatSekarang(), current: t.current };
      document.body.classList.add("slideshow"); V.penampil.classList.add("slideshow");
      try { await document.documentElement.requestFullscreen(); } catch {}
      t.mode = "satu"; t.zoomMode = "halaman"; V.setMode("satu", true);
      if (dariAwal) V.keHalaman(0);
      V.setAlat("tangan"); // klik = pindah slide; pena dipilih lewat bilah atau tombol P
      bilah.hidden = false; tampilkanBilah(); perbaruiSlide();
      if (!petunjukSlide) { petunjukSlide = document.createElement("div"); petunjukSlide.className = "slide-petunjuk"; document.body.appendChild(petunjukSlide); }
      petunjukSlide.textContent = "Klik separuh kanan / → = lanjut · separuh kiri / ← = kembali · P pena · B layar hitam · Esc keluar";
      petunjukSlide.classList.add("tampil"); setTimeout(() => petunjukSlide.classList.remove("tampil"), 3500);
    } else {
      if (!diSlide()) return;
      document.body.classList.remove("slideshow", "kursor-sembunyi"); V.penampil.classList.remove("slideshow");
      bilah.hidden = true; tirai.hidden = true; clearTimeout(tSembunyi);
      if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch {} }
      const s = t._sebelumSlide; tabSlide = null; t._sebelumSlide = null;
      if (s && PK.tabs.includes(t)) {
        t.mode = s.mode; t.zoomMode = s.zoomMode; t.zoom = s.zoom;
        if (PK.tab === t) { V.setMode(t.mode, true); V.setAlat(s.alat); }
      }
    }
  }
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && diSlide()) slideshow(false); });
  document.addEventListener("pointermove", () => { if (diSlide()) tampilkanBilah(); }, { passive: true });
  bilah.addEventListener("click", (e) => {
    const b = e.target.closest("[data-slide]"); if (!b || !PK.tab) return;
    const t = PK.tab, a = b.dataset.slide;
    if (a === "awal") V.keHalaman(0); else if (a === "akhir") V.keHalaman(t.pages.length - 1);
    else if (a === "sebelum") V.keHalaman(t.current - 1); else if (a === "sesudah") V.keHalaman(t.current + 1);
    else if (a === "tangan" || a === "pena" || a === "penghapus") V.setAlat(a);
    else if (a === "hitam") setTirai("hitam");
    else if (a === "keluar") slideshow(false);
    perbaruiSlide();
  });
  tirai.addEventListener("click", () => setTirai(null));
  V.penampil.addEventListener("scroll", () => { if (diSlide()) perbaruiSlide(); }, { passive: true });
  PK.slide = { perbarui: perbaruiSlide, aktif: diSlide };

  // ---------- pintasan keyboard ----------
  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog[open]")) return; // dialog terbuka: pintasan tidak boleh mengubah dokumen di belakangnya
    const diInput = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && !e.altKey) {
      if (diSlide() && !["p", "s"].includes(k)) { if (k === "tab" || k === "o" || k === "w") e.preventDefault(); return; } // presentasi: jangan ganti/tutup dokumen
      if (k === "o") { e.preventDefault(); aksi.buka(); }
      else if (k === "p") { e.preventDefault(); if (PK.tab) PK.alat.cetak(); }
      else if (k === "s") { e.preventDefault(); simpan(PK.tab, e.shiftKey); }
      else if (k === "w") { e.preventDefault(); aksi.tutup(); }
      else if (k === "f") { e.preventDefault(); P.buka("cari", true); }
      else if (k === "z" && !diInput) { e.preventDefault(); if (e.shiftKey) V.redo(); else V.undo(); }
      else if (k === "y" && !diInput) { e.preventDefault(); V.redo(); }
      else if (k === "=" || k === "+") { e.preventDefault(); V.zoomLangkah(1); }
      else if (k === "-") { e.preventDefault(); V.zoomLangkah(-1); }
      else if (k === "0") { e.preventDefault(); V.setZoomMode("lebar"); }
      else if (k === "g") { e.preventDefault(); if (PK.tab) $("#hal-input").focus(); }
      else if (k === "c" && !diInput) { if (PK.tab && PK.tab.seleksi) { e.preventDefault(); PK.komen.salinSeleksi(); } }
      else if (k === "tab") { e.preventDefault(); if (PK.tabs.length) { const i = PK.tabs.indexOf(PK.tab); aktifkan(PK.tabs[(i + (e.shiftKey ? -1 : 1) + PK.tabs.length) % PK.tabs.length]); } }
      return;
    }
    if (e.key === "F11" || (e.key === "F5" && !diSlide())) { e.preventDefault(); if (diSlide()) slideshow(false); else slideshow(true, e.key === "F5" && !e.shiftKey); return; }
    if (e.key === "Escape") {
      const popTerbuka = ["#pop-stempel", "#pop-ttd", "#komen-popup"].map(s => $(s)).find(p => p && !p.hidden);
      if (diSlide()) slideshow(false); else if (!backstage.hidden) tutupBackstage(); else if (!pop.hidden) pop.hidden = true; else if (popTerbuka) popTerbuka.hidden = true; else if (diInput) e.target.blur(); else if (PK.edit.adaPilihan(PK.tab)) PK.edit.batalPilih();
      return;
    }
    if (diInput || !PK.tab) return;
    const t = PK.tab;
    if (diSlide()) {
      // presentasi: panah/spasi/Enter/clicker berpindah slide di semua alat; B/W layar hitam/putih
      const maju = ["ArrowRight", "ArrowDown", "PageDown", "Enter"].includes(e.key) || (e.key === " " && !e.shiftKey);
      const mundur = ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key) || (e.key === " " && e.shiftKey);
      if (maju) { e.preventDefault(); if (!tirai.hidden) setTirai(null); else V.keHalaman(t.current + 1); perbaruiSlide(); return; }
      if (mundur) { e.preventDefault(); if (!tirai.hidden) setTirai(null); else V.keHalaman(t.current - 1); perbaruiSlide(); return; }
      if (k === "b" || e.key === ".") { e.preventDefault(); setTirai("hitam"); return; }
      if (k === "w" || e.key === ",") { e.preventDefault(); setTirai("putih"); return; }
      if (e.key === "Home") { e.preventDefault(); V.keHalaman(0); perbaruiSlide(); return; }
      if (e.key === "End") { e.preventDefault(); V.keHalaman(t.pages.length - 1); perbaruiSlide(); return; }
      if (k === "h" || k === "p" || k === "e") { V.setAlat(k === "h" ? "tangan" : k === "p" ? "pena" : "penghapus"); perbaruiSlide(); return; }
      return;
    }
    // Edit gambar: gambar/kalimat/kata terpilih digeser dengan panah (Shift = 10 pt)
    if (/^Arrow/.test(e.key) && PK.edit.adaPilihan(t)) {
      const n = e.shiftKey ? 10 : 1, d = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key];
      if (PK.edit.geserPanah(d[0], d[1])) { e.preventDefault(); return; }
    }
    if (e.key === "PageDown" || (e.key === "ArrowRight" && (t.mode === "satu" || e.altKey)) || (e.key === " " && !e.shiftKey && t.mode === "satu")) { e.preventDefault(); V.keHalaman(t.current + 1); }
    else if (e.key === "PageUp" || (e.key === "ArrowLeft" && (t.mode === "satu" || e.altKey)) || (e.key === " " && e.shiftKey && t.mode === "satu")) { e.preventDefault(); V.keHalaman(t.current - 1); }
    else if (e.key === "Home") { e.preventDefault(); V.keHalaman(0); }
    else if (e.key === "End") { e.preventDefault(); V.keHalaman(t.pages.length - 1); }
    else if (e.key === "F3") { e.preventDefault(); P.hasilBerikut(e.shiftKey ? -1 : 1); }
    else if (e.key === "Delete" && t.anotTerpilih && PK.komen.ALAT.has(V.alatSekarang())) { e.preventDefault(); PK.komen.hapusTerpilih(); } // di alat lain bingkainya tersembunyi: jangan menghapus tanpa terlihat
    else if (e.key === "Delete" && (t.objekTerpilih || (t.areaTerpilih && V.alatSekarang() === "edit-objek"))) { e.preventDefault(); PK.edit.hapusObjekTerpilih(); }
    else if (k === "v") { V.setAlat("pilih"); pilihTabPita("komentar"); }
    else if (k === "t") { V.setAlat("seleksi"); }
    else if (k === "h") V.setAlat("tangan");
    else if (k === "p") { V.setAlat("pena"); pilihTabPita("pena"); }
    else if (k === "e") { V.setAlat("penghapus"); pilihTabPita("pena"); }
  });

  // ---------- seret-lepas ----------
  let seretHitung = 0;
  document.addEventListener("dragenter", (e) => { e.preventDefault(); seretHitung++; $("#seret-petunjuk").hidden = false; });
  document.addEventListener("dragleave", (e) => { e.preventDefault(); if (--seretHitung <= 0) { seretHitung = 0; $("#seret-petunjuk").hidden = true; } });
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => {
    e.preventDefault(); seretSelesai();
    const daftar = Array.from(e.dataTransfer.files).map(f => api.jalurBerkas(f)).filter(p => /\.pdf$/i.test(p));
    if (daftar.length) bukaBanyak(daftar); else PK.toast("Hanya berkas PDF yang bisa dibuka", "galat");
  });
  api.padaBukaBerkas((daftar) => bukaBanyak(daftar));
  // mesin PDF mati & dimulai ulang: semua dokumen hilang di mesin; buka ulang dari berkas (perubahan belum tersimpan hilang)
  api.padaMesinRestart(async () => {
    const adaKotor = PK.tabs.some(t => t.kotor);
    PK.toast("Mesin PDF dimulai ulang; dokumen dibuka kembali dari berkas" + (adaKotor ? " — perubahan yang belum disimpan hilang" : ""), "galat", 6000);
    await new Promise(r => setTimeout(r, 600));
    for (const t of [...PK.tabs]) {
      if (!t.path) { PK.tabs.splice(PK.tabs.indexOf(t), 1); continue; }
      try {
        let hasil = await api.doc.buka(t.path);
        if (hasil.butuhSandi) { await api.doc.tutup(hasil.id); PK.tabs.splice(PK.tabs.indexOf(t), 1); continue; }
        t.id = hasil.id; t.undo = []; t.redo = []; muatUlangTab(t, hasil, []); t.destruktif = false; PK.setKotor(t, false);
      } catch { PK.tabs.splice(PK.tabs.indexOf(t), 1); }
    }
    aktifkan(PK.tabs.includes(PK.tab) ? PK.tab : (PK.tabs[0] || null));
  });

  // ---------- mulai ----------
  V.setAlat("tangan");
  aktifkan(null);

  // mode uji: coret otomatis, hapus sebagian, simpan salinan, lalu tangkap layar (lihat uji/README)
  if (PK.info.uji) {
    PK.pengaturan.tema = PK.info.ujiTema === "gelap" ? "gelap" : "terang"; PK.pengaturan.malam = PK.info.ujiTema === "gelap"; PK.terapkanTema();
    PK.onRenderPertama = async () => {
      const t = PK.tab; if (!t) return api.ujiSiap();
      const titik = []; for (let k = 0; k <= 60; k++) titik.push([120 + k * 6, 300 + Math.sin(k / 4) * 30]);
      t.ink[0] = [
        { points: titik, color: [0.88, 0.11, 0.28], width: 3, opacity: 1 },
        { points: [[120, 380], [420, 380]], color: [0.11, 0.3, 0.85], width: 8, opacity: 1 },
        { points: [[100, 150], [480, 150]], color: [1, 0.85, 0], width: 16, opacity: 0.35 },
      ];
      const r = PK.tinta.hapus(t.ink[0], 270, 380, 12); t.ink[0] = r.strokes; // potong garis biru di tengah
      await api.doc.tintaTulis({ id: t.id, page: 0, strokes: t.ink[0] });
      V.setAlat("pena"); pilihTabPita("pena"); V.setZoomMode("lebar");
      if (PK.info.ujiTema === "gelap") { V.setMode("dua"); V.setMalam(true); P.buka("thumb", true); }
      else if (PK.info.ujiTema === "atur") {
        // skenario atur: duplikat hal 1, putar hal 2, nomor halaman + watermark, pilih 2 halaman, pita Atur
        let h = await PK.op("halamanSusun", { id: t.id, order: [0, 0, 1, 2, 3, 4] }); muatUlangTab(t, h, [1]);
        h = await PK.op("halamanPutar", { id: t.id, indices: [1], derajat: 90 }); muatUlangTab(t, h, [1]);
        const perHalaman = t.pages.map((p, i) => ({ page: i, items: [
          { teks: `Halaman ${i + 1} dari ${t.pages.length}`, size: 10, x: p.w / 2, y: p.h - 28, align: "tengah", color: [0.2, 0.2, 0.2] },
          { teks: "DRAF", size: 80, x: p.w / 2, y: p.h / 2, align: "tengah", tengahVertikal: true, color: [0.82, 0.1, 0.16], opacity: 0.15, angle: 45, font: "helvetica-bold" },
        ] }));
        h = await PK.op("stempel", { id: t.id, perHalaman }); muatUlangTab(t, h, [1, 2]);
        V.setAlat("tangan"); pilihTabPita("atur"); V.setMode("terus"); V.setZoomMode("lebar"); P.buka("thumb", true);
      }
      else if (PK.info.ujiTema === "edit") {
        // skenario edit: buka formulir.pdf (argumen), isi formulir via UI engine, ganti teks, pindah gambar, tampilkan mode formulir + alat edit objek
        const E = PK.edit;
        const { blocks } = await PK.op("teksBlok", { id: t.id, page: 0 });
        const b = blocks.find(x => x.lines.some(l => l.teks.includes("Paragraf ini")));
        if (b) { const l0 = b.lines[0], l1 = b.lines[1]; await PK.op("teksGanti", { id: t.id, page: 0, bbox: b.bbox, baris: [{ teks: "Paragraf ini sudah diganti lewat PDFku (uji).", x: l0.origin[0], y: l0.origin[1], size: l0.size, font: l0.font, color: l0.color }, { teks: "Baris kedua tetap tebal & merah.", x: l1.origin[0], y: l1.origin[1], size: l1.size, font: l1.font, color: l1.color }] }); }
        const f = (await PK.op("formulirBaca", { id: t.id, page: 0 })).daftar;
        const by = n => f.find(w => w.nama === n);
        await PK.op("formulirIsi", { id: t.id, page: 0, ref: by("nama").ref, nilai: "Budi Santoso" });
        await PK.op("formulirIsi", { id: t.id, page: 0, ref: by("setuju").ref, nilai: true });
        await PK.op("formulirIsi", { id: t.id, page: 0, ref: by("unit").ref, nilai: "Daop 8" });
        V.segarkanHalaman(t, 0); PK.setKotor(t, true);
        t.modeFormulir = true; $("#btn-formulir").classList.add("aktif");
        V.setAlat("edit-objek"); pilihTabPita("edit"); V.setMode("satu"); V.setZoomMode("halaman");
        setTimeout(async () => { await E.muatLapisan(t, 0, true); E.pilihObjek(t, 0, 0); }, 700);
      }
      else if (PK.info.ujiTema === "alat") {
        // skenario tahap 5: pita Alat + dialog Cetak dengan pratinjau
        V.setAlat("tangan"); pilihTabPita("alat"); V.setMode("terus"); V.setZoomMode("lebar"); P.buka("thumb", true);
        setTimeout(() => PK.alat.cetak(), 300);
        await new Promise(r => setTimeout(r, 2500));
      }
      else if (PK.info.ujiTema === "ocr") {
        // skenario OCR lewat proses utama Electron: PDF scan → OCR → cari "kereta"
        PK.alat.kemajuanMulai("OCR 1 halaman", () => {});
        const h = await api.ocr.jalankan({ id: t.id, indices: [0], dpi: 300 });
        PK.alat.kemajuanSelesai();
        muatUlangTab(t, await PK.op("info", { id: t.id }), []);
        console.log("UJI OCR:", JSON.stringify(h));
        V.setAlat("tangan"); V.setMode("terus"); V.setZoomMode("lebar"); P.buka("cari", true); await P.cari("kereta");
      }
      else if (PK.info.ujiTema === "slide") {
        slideshow(true, false); await new Promise(r => setTimeout(r, 400)); V.keHalaman(2); V.setAlat("pena"); perbaruiSlide();
        setTimeout(tampilkanBilah, 2800); // tangkapan diambil saat bilah kendali tampil
      }
      else if (PK.info.ujiTema === "berkas") {
        V.setMode("terus"); V.setZoomMode("lebar"); bukaBackstage("tentang");
      }
      else if (PK.info.ujiTema === "malam") {
        PK.simpanPengaturan({ malam: true }); $("#btn-malam").classList.add("aktif"); V.setMode("satu"); V.setZoomMode("halaman"); V.setMalam(true); P.tutup();
      }
      else if (PK.info.ujiTema === "editteks" || PK.info.ujiTema === "editteks2") {
        // skenario edit teks di tempat: klik akhir baris "Fitur ..." (hal 9 bila ada), ketik; editteks2 = sekalian selesai & tulis ke PDF
        const E = PK.edit, hal = Math.min(8, t.pages.length - 1);
        V.setMode("satu"); V.keHalaman(hal, true); V.setZoomMode("lebar"); pilihTabPita("edit"); V.setAlat("edit-teks"); P.tutup();
        await new Promise(r => setTimeout(r, 1800));
        await E.muatLapisan(t, hal, true);
        const blok = t.teksBlok[hal];
        const k = Math.max(0, blok.findIndex(b => b.lines.some(l => /Fitur Rencana/.test(l.teks.replace(/ /g, " ")))));
        const l = blok[k].lines.find(x => /Fitur Rencana/.test(x.teks.replace(/ /g, " "))) || blok[k].lines[0], r = t.el[hal].getBoundingClientRect();
        E.bukaEditorTeks(t, hal, k, r.left + l.bbox[2] * t.zoom - 1, r.top + (l.bbox[1] + l.bbox[3]) / 2 * t.zoom);
        await new Promise(res => setTimeout(res, 400));
        document.execCommand("insertText", false, " (diubah)");
        const baris = [...document.querySelectorAll(".editor-baris")];
        console.log("UJI editor:", JSON.stringify(baris.map(b => ({ teks: b.textContent, font: getComputedStyle(b.querySelector("span") || b).fontFamily, top: b.style.top, ukuran: (b.querySelector("span") || b).style.fontSize }))), "tutup:", JSON.stringify([...document.querySelectorAll(".tutup-teks")].map(d => d.style.background)));
        if (PK.info.ujiTema === "editteks2") {
          await E.tutupEditor(true);
          const sesudah = (await PK.op("teksBlok", { id: t.id, page: hal })).blocks.flatMap(b => b.lines).find(x => x.teks.includes("(diubah)"));
          console.log("UJI hasil:", JSON.stringify(sesudah && { teks: sesudah.teks, font: sesudah.font.nama, size: sesudah.size }));
        }
      }
      else if (PK.info.ujiTema === "editenter" || PK.info.ujiTema === "editenter2") {
        // skenario Enter di sel tabel: klik setelah "IBPR" di sel "2.2 Workshop … (Hari 1)", tekan Enter, lalu Rata tengah;
        // editenter2 = sekalian selesai & laporkan baris hasil di PDF
        const E = PK.edit, hal = 0;
        V.setMode("satu"); V.setZoomMode("lebar"); pilihTabPita("edit"); V.setAlat("edit-teks"); P.tutup();
        await new Promise(r => setTimeout(r, 1500));
        await E.muatLapisan(t, hal, true);
        const blok = t.teksBlok[hal], k = blok.findIndex(b => b.lines.some(l => /Hari 1/.test(l.teks)));
        const l = blok[k].lines.find(x => /IBPR Korporat/.test(x.teks)), r = t.el[hal].getBoundingClientRect();
        const kata = await PK.op("teksKata", { id: t.id, page: hal });
        const kIbpr = kata.lines.find(x => Math.abs(x.origin[1] - l.origin[1]) < 0.3 && Math.abs(x.bbox[0] - l.bbox[0]) < 0.3).kata[0];
        E.bukaEditorTeks(t, hal, k, r.left + kIbpr.bbox[2] * t.zoom + 0.5, r.top + (l.bbox[1] + l.bbox[3]) / 2 * t.zoom);
        await new Promise(res => setTimeout(res, 400));
        const aktif = document.activeElement;
        aktif.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
        await new Promise(res => setTimeout(res, 200));
        const lap = () => [...document.querySelectorAll(".editor-baris")].map(b => ({ teks: b.textContent, top: Math.round(parseFloat(b.style.top)), left: Math.round(parseFloat(b.style.left)) }));
        console.log("UJI enter:", JSON.stringify(lap()));
        document.querySelector('[data-rata="tengah"]').click();
        console.log("UJI rata:", document.querySelector('[data-rata="tengah"]').classList.contains("aktif"), JSON.stringify(lap().slice(0, 4)));
        if (PK.info.ujiTema === "editenter") {
          // rata kanan-kiri: baris "2.2 Workshop" (bukan akhir paragraf) harus menyentuh kedua tepi kolom
          document.querySelector('[data-rata="penuh"]').click();
          const b0 = document.querySelector(".editor-baris"), rb = b0.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(b0);
          const rt = rg.getBoundingClientRect();
          console.log("UJI penuh:", JSON.stringify({ kotakKiri: Math.round(rb.left), kotakKanan: Math.round(rb.right), teksKiri: Math.round(rt.left), teksKanan: Math.round(rt.right) }));
          document.querySelector('[data-rata="tengah"]').click();
        }
        if (PK.info.ujiTema === "editenter2") {
          await E.tutupEditor(true);
          const sesudah = (await PK.op("teksBlok", { id: t.id, page: hal })).blocks.find(b => b.lines.some(x => /Hari 1/.test(x.teks)));
          console.log("UJI hasil:", JSON.stringify(sesudah.lines.map(x => [x.teks.trim(), +x.origin[1].toFixed(1), +((x.bbox[0] + x.bbox[2]) / 2).toFixed(1), x.font.nama])));
        }
      }
      else if (PK.info.ujiTema === "geserkata") {
        // skenario Edit gambar: pilih kalimat "Kantor Pusat," (sel 4.1), klik lagi kata "Pusat,", seret 30 pt ke bawah
        const hal = 0;
        V.setMode("satu"); V.setZoomMode("lebar"); pilihTabPita("edit"); V.setAlat("edit-objek"); P.tutup();
        await new Promise(r => setTimeout(r, 1500));
        await PK.edit.muatLapisan(t, hal, true);
        const l = t.kata[hal].findIndex(x => /Kantor Pusat/.test(x.teks)), baris = t.kata[hal][l], w = baris.kata.findIndex(x => x.teks === "Pusat,");
        const r = t.el[hal].getBoundingClientRect(), z = t.zoom, pv = V.penampil;
        const titik = (bb) => [r.left + (bb[0] + bb[2]) / 2 * z, r.top + (bb[1] + bb[3]) / 2 * z];
        const kirim = (jenis, el, [x, y]) => el.dispatchEvent(new PointerEvent(jenis, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y, movementX: 10, movementY: 10 }));
        const [x1, y1] = titik(baris.kata[w].bbox);
        kirim("pointerdown", document.elementFromPoint(x1, y1), [x1, y1]); kirim("pointerup", pv, [x1, y1]);
        console.log("UJI pilih kalimat:", JSON.stringify(t.teksTerpilih));
        kirim("pointerdown", document.elementFromPoint(x1, y1), [x1, y1]);
        console.log("UJI pilih kata:", JSON.stringify(t.teksTerpilih));
        kirim("pointermove", pv, [x1, y1 + 15 * z]); kirim("pointermove", pv, [x1, y1 + 30 * z]);
        kirim("pointerup", pv, [x1, y1 + 30 * z]);
        await new Promise(res => setTimeout(res, 1500));
        const sesudah = (await PK.op("teksKata", { id: t.id, page: hal })).lines.filter(x => /Kantor|Pusat/.test(x.teks) && Math.abs(x.bbox[0] - baris.bbox[0]) < 40);
        console.log("UJI hasil geser:", JSON.stringify(sesudah.map(x => [x.teks.trim(), +x.origin[1].toFixed(1)])), "asal y", baris.origin[1].toFixed(1));
      }
      else if (PK.info.ujiTema === "terbaru") {
        // skenario klik ganda berkas terbaru di halaman Berkas: berkas yang sama (tab aktif ditutup dulu) dibuka sekali
        // dan halaman Berkas langsung tertutup
        const jalur = t.path, tunggu = ms => new Promise(r => setTimeout(r, ms));
        await api.doc.tutup(t.id); PK.tabs.splice(PK.tabs.indexOf(t), 1); aktifkan(null);
        bukaBackstage("buka"); await tunggu(300);
        const w = $("#bs-terbaru"); w.innerHTML = ""; isiTerbaru(w, [{ path: jalur, nama: namaBerkas(jalur), pinned: false, at: Date.now() }]);
        const el = w.querySelector(".terbaru"); el.click(); el.click();
        await tunggu(2500);
        console.log("UJI terbaru:", JSON.stringify({ jumlahTab: PK.tabs.length, tabAktif: PK.tab && PK.tab.nama, berkasTertutup: backstage.hidden, pitaAktif: ($(".rtab.aktif") || {}).dataset && $(".rtab.aktif").dataset.rtab }));
        return;
      }
      else if (PK.info.ujiTema === "potong") {
        // skenario crop: gambar di halaman, Potong, seret pegangan kiri & bawah, Terapkan; lalu Ctrl+Z
        const hal = 0, tunggu = ms => new Promise(r => setTimeout(r, ms));
        V.setMode("satu"); V.setZoomMode("halaman"); pilihTabPita("edit"); V.setAlat("edit-objek"); P.tutup();
        await tunggu(1000);
        const png = await (await fetch("../../build/icon.png")).arrayBuffer();
        await PK.op("gambarTambah", { id: t.id, page: hal, rect: [150, 150, 400, 400], bytes: new Uint8Array(png) });
        await V.segarkanHalaman(t, hal); await PK.edit.muatLapisan(t, hal, true);
        PK.edit.pilihObjek(t, hal, 0);
        document.querySelector('[data-aksi="gambar-potong"]').click(); await tunggu(200);
        const kirim = (jenis, el, x, y) => el.dispatchEvent(new PointerEvent(jenis, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y }));
        const seret = async (p, dx, dy) => { const h = document.querySelector(`.potong-pegangan.${p}`), b = h.getBoundingClientRect(), x = b.left + 7, y = b.top + 7; kirim("pointerdown", h, x, y); kirim("pointermove", V.penampil, x + dx * t.zoom, y + dy * t.zoom); kirim("pointerup", V.penampil, x + dx * t.zoom, y + dy * t.zoom); await tunggu(60); };
        await seret("w", 50, 0); await seret("s", 0, -100);
        await tunggu(300);
        console.log("UJI potong layar:", JSON.stringify({ kotak: !!document.querySelector(".potong-kotak"), tombol: [...document.querySelectorAll("[data-potong]")].map(b => b.textContent.trim()) }));
        document.querySelector('[data-potong="ok"]').click(); await tunggu(1200);
        const d = (await PK.op("gambarDaftar", { id: t.id, page: hal })).daftar[0];
        console.log("UJI potong hasil:", JSON.stringify({ bbox: d.bbox.map(v => Math.round(v)), px: [d.w, d.h], terpilih: t.objekTerpilih, sisaKotak: !!document.querySelector(".potong-kotak"), undo: t.undo.length }));
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true })); await tunggu(1200);
        const d2 = (await PK.op("gambarDaftar", { id: t.id, page: hal })).daftar[0];
        console.log("UJI potong urung:", JSON.stringify({ bbox: d2.bbox.map(v => Math.round(v)), px: [d2.w, d2.h] }));
        await PK.edit.muatLapisan(t, hal, true); PK.edit.pilihObjek(t, hal, 0);
        document.querySelector('[data-aksi="gambar-potong"]').click(); await tunggu(150);
        await seret("n", 0, 60);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await tunggu(300);
        const d3 = (await PK.op("gambarDaftar", { id: t.id, page: hal })).daftar[0];
        console.log("UJI potong esc:", JSON.stringify({ bbox: d3.bbox.map(v => Math.round(v)), kotak: !!document.querySelector(".potong-kotak") }));
        PK.edit.pilihObjek(t, hal, 0);
        document.querySelector('[data-aksi="gambar-potong"]').click(); await tunggu(150); await seret("se", -60, -60); // tampil untuk tangkapan layar
      }
      else if (PK.info.ujiTema === "gulirsentuh") {
        // skenario touchpad: usap berulang saat luncuran belum habis (kejadian roda tak pernah berjeda), naik & turun;
        // Satu halaman saat halaman muat di layar dan saat lebih tinggi dari layar; lalu nomor halaman di Gulir terus
        const tunggu = ms => new Promise(r => setTimeout(r, ms));
        P.tutup();
        const usap = async (arah, kali) => {
          const log = [];
          for (let k = 0; k < kali; k++) {
            let d = 90;
            for (let n = 0; n < 28; n++) { // ±450 ms per usapan, luncuran meluruh; usapan berikut menyusul tanpa jeda
              const ev = new WheelEvent("wheel", { deltaY: arah * d, bubbles: true, cancelable: true });
              V.penampil.dispatchEvent(ev);
              if (!ev.defaultPrevented) V.penampil.scrollTop += arah * d;
              d *= 0.92; await tunggu(16);
            }
            log.push(t.current + 1);
          }
          return log;
        };
        const fling = async (arah) => { const awal = t.current + 1; let d = 120; for (let n = 0; n < 70; n++) { const ev = new WheelEvent("wheel", { deltaY: arah * d, bubbles: true, cancelable: true }); V.penampil.dispatchEvent(ev); if (!ev.defaultPrevented) V.penampil.scrollTop += arah * d; d *= 0.95; await tunggu(16); } return [awal, t.current + 1]; };
        const n = t.pages.length;
        V.setMode("satu"); V.setZoomMode("halaman"); await tunggu(800);
        V.keHalaman(n - 1, true); await tunggu(500);
        console.log("UJI muat naik:", JSON.stringify(await usap(-1, n + 2)));
        await tunggu(400);
        console.log("UJI muat turun:", JSON.stringify(await usap(1, n + 2)));
        await tunggu(400);
        console.log("UJI satu luncuran:", JSON.stringify(await fling(-1)));
        await tunggu(400);
        V.setZoomMode("lebar"); await tunggu(800); V.keHalaman(n - 1, true); await tunggu(500);
        console.log("UJI tinggi naik:", JSON.stringify(await usap(-1, n * 3)));
        await tunggu(400);
        console.log("UJI tinggi turun:", JSON.stringify(await usap(1, n * 3)));
        await tunggu(400);
        V.setMode("terus"); V.setZoomPersen(0.3); await tunggu(800);
        V.penampil.scrollTop = 0; await tunggu(200); const atas = t.current + 1;
        V.penampil.scrollTop = V.penampil.scrollHeight; await tunggu(200); const bawah = t.current + 1;
        console.log("UJI gulir terus:", JSON.stringify({ atas, bawah, n, muatSemua: V.penampil.scrollHeight <= V.penampil.clientHeight }));
        V.setZoomPersen(0.65); await tunggu(800);
        V.penampil.scrollTop = 0; await tunggu(200); const atas2 = t.current + 1;
        V.penampil.scrollTop = V.penampil.scrollHeight; await tunggu(200);
        console.log("UJI gulir terus 65%:", JSON.stringify({ atas: atas2, bawah: t.current + 1, n }));
      }
      else if (PK.info.ujiTema === "mulai") {
        // halaman Mulai tanpa dokumen terbuka
        await api.doc.tutup(t.id); PK.tabs.splice(PK.tabs.indexOf(t), 1); aktifkan(null); pilihTabPita("beranda");
        console.log("UJI mulai:", JSON.stringify({ tombol: $$("#mulai [data-aksi]").map(b => b.textContent.trim()) }));
        return;
      }
      else if (PK.info.ujiTema === "pdfbaru") {
        // skenario PDF baru: dari Beranda, F4 lanskap; isi gambar; simpan ke memori lalu baca ulang ukurannya
        const tunggu = ms => new Promise(r => setTimeout(r, ms));
        P.tutup(); pilihTabPita("beranda");
        document.querySelector('[data-rpanel="beranda"] [data-aksi="pdf-baru"]').click(); await tunggu(300);
        const f = document.querySelector("#dlg-form-isi");
        console.log("UJI dialog:", JSON.stringify({ judul: f.querySelector("h3").textContent.trim(), kertas: f.elements.kertas.value, arah: f.elements.arah.value }));
        f.elements.kertas.value = "F4"; f.querySelector('input[name="arah"][value="lanskap"]').checked = true;
        f.requestSubmit(); await tunggu(1500);
        const b = PK.tab, ukur = b.pages[0];
        console.log("UJI baru:", JSON.stringify({ tab: b.nama, jumlahTab: PK.tabs.length, halaman: b.pages.length, mm: [ukur.w, ukur.h].map(v => Math.round(v * 25.4 / 72)), kotor: b.kotor, path: b.path }));
        const png = await (await fetch("../../build/icon.png")).arrayBuffer();
        await PK.op("gambarTambah", { id: b.id, page: 0, rect: [100, 100, 300, 300], bytes: new Uint8Array(png) });
        await V.segarkanHalaman(b, 0); V.setZoomMode("halaman"); await tunggu(800);
        const d = await PK.op("gambarDaftar", { id: b.id, page: 0 });
        console.log("UJI isi:", JSON.stringify({ gambar: d.daftar.length, undo: b.undo.length }));
        document.querySelector('[data-rpanel="beranda"] [data-aksi="pdf-baru"]').click(); await tunggu(300);
        console.log("UJI ingat:", JSON.stringify({ kertas: f.elements.kertas.value, arah: f.elements.arah.value }));
        document.querySelector("#f-batal").click();
      }
      else if (PK.info.ujiTema === "kompresmenu") {
        // skenario menu Kompres: buka tab, klik "Paling kecil", dialog terbuka dengan pilihan itu
        P.tutup(); pilihTabPita("kompres");
        await new Promise(r => setTimeout(r, 500));
        document.querySelector('[data-aksi="kompres-kecil"]').click();
        await new Promise(r => setTimeout(r, 500));
        console.log("UJI kompres:", JSON.stringify({ dialog: !!document.querySelector("dialog[open]"), judul: (document.querySelector("dialog[open] h3, dialog[open] .judul") || {}).textContent, pilihan: (document.querySelector('dialog[open] input[type="radio"]:checked') || {}).value }));
      }
      else if (PK.info.ujiTema === "lapisan") {
        // skenario lapisan: sisipkan gambar di atas teks, klik gambarnya -> terpilih gambar (bukan kata), ke belakang, ke depan
        const hal = 0, tunggu = ms => new Promise(r => setTimeout(r, ms));
        V.setMode("satu"); V.setZoomMode("halaman"); pilihTabPita("edit"); V.setAlat("edit-objek"); P.tutup();
        await tunggu(1200);
        const png = await (await fetch("../../build/icon.png")).arrayBuffer();
        const rect = [150, 150, 400, 400];
        await PK.op("gambarTambah", { id: t.id, page: hal, rect, bytes: new Uint8Array(png) });
        await V.segarkanHalaman(t, hal); await PK.edit.muatLapisan(t, hal, true);
        const r = t.el[hal].getBoundingClientRect(), x1 = r.left + 275 * t.zoom, y1 = r.top + 275 * t.zoom;
        const klik = () => { const el = document.elementFromPoint(x1, y1); el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: x1, clientY: y1 })); V.penampil.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x1, clientY: y1 })); return el.className; };
        const kena = klik();
        console.log("UJI klik gambar:", JSON.stringify({ kena, objek: t.objekTerpilih, teks: t.teksTerpilih }));
        await PK.edit.lapisGambar("belakang"); await tunggu(600);
        const a = (await PK.op("gambarDaftar", { id: t.id, page: hal })).daftar;
        console.log("UJI ke belakang:", JSON.stringify({ daftar: a.map(g => g.depan), terpilih: t.objekTerpilih, undo: t.undo.length }));
        await PK.edit.lapisGambar("depan"); await tunggu(600);
        console.log("UJI ke depan:", JSON.stringify({ daftar: (await PK.op("gambarDaftar", { id: t.id, page: hal })).daftar.map(g => g.depan), terpilih: t.objekTerpilih }));
        pilihTabPita("edit");
      }
      else if (PK.info.ujiTema === "gulirsatu") {
        // skenario gulir di Satu halaman: dari halaman terakhir, roda/touchpad ke atas terus-menerus 3 detik (60 kejadian/detik,
        // gulir bawaan ditiru bila tidak dicegah), lalu ke bawah; catat halaman tiap 250 ms
        const tunggu = ms => new Promise(r => setTimeout(r, ms));
        V.setMode("satu"); V.setZoomPersen(0.65); P.tutup(); V.keHalaman(t.pages.length - 1, true);
        await tunggu(1200);
        const jalan = async (arah, detik) => {
          const log = [];
          for (let n = 0; n < detik * 60; n++) {
            const ev = new WheelEvent("wheel", { deltaY: arah * 40, bubbles: true, cancelable: true });
            V.penampil.dispatchEvent(ev);
            if (!ev.defaultPrevented) V.penampil.scrollTop += arah * 40;
            if (n % 15 === 0) log.push(t.current + 1);
            await tunggu(16);
          }
          return log;
        };
        console.log("UJI gulir atas terus 3 dtk:", JSON.stringify(await jalan(-1, 3)));
        const gerak = [];
        for (let n = 0; n < 3; n++) { await jalan(-1, 0.5); gerak.push(t.current + 1); await tunggu(400); } // 3 gerakan terpisah
        console.log("UJI 3 gerakan ke atas:", JSON.stringify(gerak));
        console.log("UJI gulir bawah terus 3 dtk:", JSON.stringify(await jalan(1, 3)));
        // zoom Ctrl+roda di titik tengah halaman: halaman tidak boleh bergeser ke samping
        const pusat = () => { const b = t.el[t.current].getBoundingClientRect(), p = V.penampil.getBoundingClientRect(); return Math.round((b.left + b.right) / 2 - (p.left + V.penampil.clientWidth / 2)); };
        const sebelum = pusat(), hb = t.el[t.current].getBoundingClientRect();
        for (let n = 0; n < 6; n++) { V.penampil.dispatchEvent(new WheelEvent("wheel", { deltaY: -60, ctrlKey: true, clientX: hb.left + hb.width * 0.8, clientY: hb.top + 200, bubbles: true, cancelable: true })); await tunggu(20); }
        await tunggu(600);
        console.log("UJI zoom:", JSON.stringify({ selisihTengahSebelum: sebelum, selisihTengahSesudah: pusat(), zoom: Math.round(t.zoom / V.PX_PER_PT * 100), lebarHal: Math.round(t.el[t.current].offsetWidth), lebarLayar: V.penampil.clientWidth }));
      }
      else if (PK.info.ujiTema === "riwayat") {
        // skenario panah + Urungkan/Ulangi: pilih kata "Pusat," (sel 4.1), panah bawah 5× + Shift+panah kanan, tunggu tersimpan,
        // Ctrl+Z, Ctrl+Y, Esc; lalu edit teks (Enter) + Ctrl+Z
        const hal = 0, tunggu = ms => new Promise(r => setTimeout(r, ms));
        V.setMode("satu"); V.setZoomMode("lebar"); pilihTabPita("edit"); V.setAlat("edit-objek"); P.tutup();
        await tunggu(1500);
        await PK.edit.muatLapisan(t, hal, true);
        const l = t.kata[hal].findIndex(x => /Kantor Pusat/.test(x.teks)), baris = t.kata[hal][l], w = baris.kata.findIndex(x => x.teks === "Pusat,");
        const r = t.el[hal].getBoundingClientRect(), z = t.zoom, bb = baris.kata[w].bbox, x1 = r.left + (bb[0] + bb[2]) / 2 * z, y1 = r.top + (bb[1] + bb[3]) / 2 * z;
        const klik = () => { const el = document.elementFromPoint(x1, y1); el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", clientX: x1, clientY: y1 })); V.penampil.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: x1, clientY: y1 })); };
        klik(); klik();
        const tombol = (key, opsi = {}) => document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...opsi }));
        for (let n = 0; n < 5; n++) tombol("ArrowDown");
        tombol("ArrowRight", { shiftKey: true });
        await tunggu(2500);
        const posPusat = async () => { const ls = (await PK.op("teksKata", { id: t.id, page: hal })).lines; for (const x of ls) for (const k of x.kata) if (k.teks === "Pusat," && Math.abs(k.bbox[0] - bb[0]) < 30) return [+(k.bbox[0] - bb[0]).toFixed(1), +(k.bbox[1] - bb[1]).toFixed(1)]; return null; };
        console.log("UJI panah:", JSON.stringify({ geser: await posPusat(), terpilih: t.teksTerpilih, langkah: t.undo.length }));
        tombol("z", { ctrlKey: true }); await tunggu(1500);
        console.log("UJI urungkan:", JSON.stringify({ geser: await posPusat(), langkah: t.undo.length, ulang: t.redo.length }));
        tombol("y", { ctrlKey: true }); await tunggu(1500);
        console.log("UJI ulangi:", JSON.stringify({ geser: await posPusat() }));
        await PK.edit.muatLapisan(t, hal, true); klik(); tombol("Escape");
        console.log("UJI esc:", JSON.stringify({ terpilih: t.teksTerpilih }));
      }
      else if (PK.info.ujiTema === "komensisi") {
        // skenario detail komentar di pinggir halaman: catatan di hal 1, alat Tangan, klik ikonnya
        const K = PK.komen;
        const a = await K.buat(t, 0, { jenis: "Text", rect: [430, 300, 450, 320], teks: "Mohon cek ulang angka di paragraf ini sebelum dikirim ke Direksi.", icon: "Comment", color: [1, 0.85, 0.2] });
        V.setMode("satu"); V.setZoomMode("halaman"); V.setAlat("tangan"); pilihTabPita("komentar"); P.tutup();
        await new Promise(r => setTimeout(r, 1200));
        const ikon = t.el[0].querySelector(`.anot-kotak[data-ref="${a.ref}"]`), rr = ikon.getBoundingClientRect();
        ikon.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerId: 77, pointerType: "mouse", clientX: rr.left + 5, clientY: rr.top + 5 }));
        await new Promise(r => setTimeout(r, 300));
        const pr = $("#komen-popup").getBoundingClientRect(), hr = t.el[0].getBoundingClientRect();
        console.log("UJI popup:", JSON.stringify({ tampil: !$("#komen-popup").hidden, popupKiri: Math.round(pr.left), halKanan: Math.round(hr.right), diLuarHalaman: pr.left >= hr.right || pr.right <= hr.left, garis: !$("#kp-garis").hasAttribute("hidden"), jalur: $("#kp-garis-jalur").getAttribute("d") }));
      }
      else if (PK.info.ujiTema === "komen") {
        // skenario komentar: typewriter, catatan, highlight, kotak, panah, stempel DISETUJUI, pilih kotak, panel komentar
        const K = PK.komen; const w = t.pages[0].w;
        await K.buat(t, 0, { jenis: "FreeText", rect: [60, 470, 330, 500], teks: "Mohon ditindaklanjuti sebelum Jumat.", size: 12, color: [0.8, 0.1, 0.1] });
        await K.buat(t, 0, { jenis: "Text", rect: [520, 95, 540, 115], teks: "Cek nomor surat.", icon: "Comment", color: [1, 0.85, 0.2] });
        const sel = await PK.op("pilihTeks", { id: t.id, page: 0, a: [48, 150], b: [320, 170] });
        await K.buat(t, 0, { jenis: "Highlight", quads: sel.quads, color: [1, 0.9, 0.2] });
        await K.buat(t, 0, { jenis: "Line", line: [[60, 560], [300, 600]], color: [0, 0, 0], borderWidth: 2, panah: true });
        K.setStempel(0); await K.tempelGambar(t, 0, w - 140, 700, "stempel");
        const kotak = await K.buat(t, 0, { jenis: "Square", rect: [40, 240, 300, 300], color: [0.1, 0.5, 0.2], interior: [0.9, 1, 0.9], borderWidth: 2 });
        V.setAlat("pilih"); pilihTabPita("komentar"); V.setMode("terus"); V.setZoomMode("lebar"); P.buka("komen", true);
        setTimeout(() => K.pilih(t, 0, kotak.ref), 800);
      }
      else { V.setMode("terus"); P.buka("thumb", true); P.cari("kereta"); }
      setTimeout(async () => {
        const w = $("#halaman-wadah"), h0 = t.el[0];
        console.log("UJI ukuran:", JSON.stringify({ dpr: PK.DPR(), penampilW: V.penampil.clientWidth, scrollW: V.penampil.scrollWidth, wadahW: w.offsetWidth, halW: h0.offsetWidth, zoom: t.zoom, zoomMode: t.zoomMode }));
        console.log("UJI halaman:", JSON.stringify(t.el.map((el, i) => ({ i, siap: el.classList.contains("siap"), kunci: el.dataset.kunci || "", sibuk: el.dataset.sibuk || "", w: el.offsetWidth, h: el.offsetHeight, top: el.offsetTop, img: el.querySelector("img").naturalWidth }))));
        console.log("UJI tinta hal 1:", JSON.stringify((t.ink[0] || []).map(s => s.points.length)));
        console.log("UJI anotasi hal 1:", JSON.stringify(((t.anot || {})[0] || []).map(a => a.type)), "panel komen anak:", $("#komen-daftar").children.length, "ukur:", JSON.stringify({ isi: $("#komen-daftar").getBoundingClientRect(), anak1: $("#komen-daftar").firstElementChild && $("#komen-daftar").firstElementChild.getBoundingClientRect(), panel: $('.panel[data-panel="komen"]').getBoundingClientRect(), disp: getComputedStyle($("#komen-daftar")).display }));
        await api.doc.simpan(t.id, t.path.replace(/\.pdf$/i, "") + "-hasil-uji.pdf");
        api.ujiSiap();
      }, PK.info.ujiTema === "kepdf" ? 14000 : 2500); // kepdf: beri waktu konversi Office selesai
    };
  }

  if (PK.info.berkasAwal && PK.info.berkasAwal.length) await bukaBanyak(PK.info.berkasAwal);
  if (PK.info.kePdfAwal && PK.info.kePdfAwal.length) await jadikanPdf(PK.info.kePdfAwal);
})();
