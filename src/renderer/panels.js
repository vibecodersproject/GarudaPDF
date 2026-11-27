// Panel samping: thumbnail, bookmark/outline, hasil pencarian.
PK.panels = (() => {
  const sisiPanel = PK.$("#sisi-panel");
  const thumbIsi = PK.$("#thumb-isi");
  const outlineIsi = PK.$("#outline-isi");
  const cariIsi = PK.$("#cari-isi");
  const cariInput = PK.$("#cari-input");
  let panelAktif = null;
  let ioThumb = null;

  function buka(nama, paksa) {
    if (panelAktif === nama && !paksa) { tutup(); return; }
    panelAktif = nama;
    sisiPanel.classList.add("buka");
    PK.$$(".panel").forEach(p => p.classList.toggle("aktif", p.dataset.panel === nama));
    PK.$$(".panel-btn").forEach(b => b.classList.toggle("aktif", b.dataset.panel === nama));
    PK.simpanPengaturan({ panel: nama });
    if (nama === "cari") setTimeout(() => cariInput.focus(), 50);
    setTimeout(() => PK.tab && PK.tab.zoomMode && PK.viewer.ukurUlang(PK.tab), 20);
  }
  function tutup() {
    panelAktif = null;
    sisiPanel.classList.remove("buka");
    PK.$$(".panel-btn").forEach(b => b.classList.remove("aktif"));
    PK.simpanPengaturan({ panel: "" });
    setTimeout(() => PK.tab && PK.tab.zoomMode && PK.viewer.ukurUlang(PK.tab), 20);
  }

  // ---------- thumbnail ----------
  function pasang(tab) {
    if (ioThumb) ioThumb.disconnect();
    if (tab) for (const k of [...teksCache.keys()]) if (k.startsWith(tab.id + ":")) teksCache.delete(k); // isi halaman bisa berubah setelah operasi
    PK.$$("img", thumbIsi).forEach(img => URL.revokeObjectURL(img.src));
    thumbIsi.innerHTML = ""; outlineIsi.innerHTML = ""; cariIsi.innerHTML = "";
    PK.$("#cari-ringkas").textContent = "";
    if (!tab) { PK.$("#thumb-jumlah").textContent = ""; return; }
    PK.$("#thumb-jumlah").textContent = `(${tab.pages.length} halaman)`;
    tab.thumbEl = [];
    if (!tab.pilih) tab.pilih = new Set();
    tab.pages.forEach((p, i) => {
      const d = document.createElement("div");
      d.className = "thumb" + (tab.pilih.has(i) ? " pilih" : ""); d.dataset.i = i;
      d.innerHTML = `<div class="gbr" style="--rasio:${p.w}/${p.h}"></div><div class="no">${i + 1}</div><span class="cek"><i class="bi bi-check-lg"></i></span>`;
      d.addEventListener("click", (e) => {
        if (d.dataset.baruSeret) { delete d.dataset.baruSeret; return; }
        // ketuk lingkaran centang = pilih banyak tanpa Ctrl (untuk layar sentuh)
        if (e.target.closest(".cek") || e.ctrlKey || e.metaKey) { if (tab.pilih.has(i)) tab.pilih.delete(i); else tab.pilih.add(i); tab.pilihJangkar = i; }
        else if (e.shiftKey && tab.pilihJangkar != null) { const a = Math.min(tab.pilihJangkar, i), b = Math.max(tab.pilihJangkar, i); for (let k = a; k <= b; k++) tab.pilih.add(k); }
        else { tab.pilih = new Set([i]); tab.pilihJangkar = i; PK.viewer.keHalaman(i); }
        gambarPilih(tab);
      });
      thumbIsi.appendChild(d);
      tab.thumbEl.push(d);
    });
    gambarPilih(tab);
    ioThumb = new IntersectionObserver(masuk => {
      for (const m of masuk) if (m.isIntersecting) renderThumb(tab, +m.target.dataset.i);
    }, { root: thumbIsi, rootMargin: "300px 0px" });
    tab.thumbEl.forEach(d => ioThumb.observe(d));
    tandaiThumb(tab.current);

    // outline
    if (!tab.outline || !tab.outline.length) outlineIsi.innerHTML = `<div class="kosong">Dokumen ini tidak punya bookmark.</div>`;
    else outlineIsi.appendChild(buatOutline(tab.outline));

    cariInput.value = tab.cari ? tab.cari.needle : "";
    if (tab.cari) tampilkanHasil(tab);
  }
  async function renderThumb(tab, i) {
    const d = tab.thumbEl && tab.thumbEl[i]; if (!d) return;
    const kunci = "t" + i + "v" + (tab.thumbVer[i] || 0);
    if (d.dataset.kunci === kunci) return;
    d.dataset.kunci = kunci;
    try {
      const p = tab.pages[i];
      const scale = (200 / Math.max(p.w, p.h)) * Math.min(2, PK.DPR());
      const h = await window.pdfku.doc.render({ id: tab.id, page: i, scale, rotate: 0, tanpaTinta: false });
      if (d.dataset.kunci !== kunci) return;
      const url = URL.createObjectURL(new Blob([h.png], { type: "image/png" }));
      const g = d.querySelector(".gbr");
      const lama = g.querySelector("img"); if (lama) URL.revokeObjectURL(lama.src);
      g.innerHTML = ""; const img = new Image(); img.src = url; g.appendChild(img);
    } catch (e) { console.error(e); }
  }
  const antrianSegarkan = new Map();
  function segarkanThumb(tab, i) {
    tab.thumbVer[i] = (tab.thumbVer[i] || 0) + 1;
    clearTimeout(antrianSegarkan.get(i));
    antrianSegarkan.set(i, setTimeout(() => { if (PK.tab === tab) renderThumb(tab, i); }, 700));
  }
  function tandaiThumb(i) {
    const tab = PK.tab; if (!tab || !tab.thumbEl) return;
    tab.thumbEl.forEach((d, k) => d.classList.toggle("aktif", k === i));
    if (panelAktif === "thumb") { const d = tab.thumbEl[i]; if (d) { const r = d.getBoundingClientRect(), rr = thumbIsi.getBoundingClientRect(); if (r.top < rr.top || r.bottom > rr.bottom) d.scrollIntoView({ block: "nearest" }); } }
  }

  // ---------- pilihan halaman ----------
  function gambarPilih(tab) {
    if (!tab.thumbEl) return;
    tab.thumbEl.forEach((d, i) => d.classList.toggle("pilih", tab.pilih.has(i)));
    const info = PK.$("#thumb-pilih-info");
    info.textContent = tab.pilih.size ? `${tab.pilih.size} halaman dipilih (${PK.atur.formatRentang([...tab.pilih])})` : "Klik = buka · lingkaran/Ctrl = pilih banyak · seret = pindah";
  }
  function pilihan() { const t = PK.tab; return t && t.pilih ? [...t.pilih].sort((a, b) => a - b) : []; }
  function setPilih(arr) { const t = PK.tab; if (!t) return; t.pilih = new Set(arr); gambarPilih(t); if (arr.length) PK.viewer.keHalaman(arr[0], true); }
  PK.$("#thumb-pilih-semua").addEventListener("click", () => { const t = PK.tab; if (t) { t.pilih = new Set(t.pages.keys()); gambarPilih(t); } });
  PK.$("#thumb-pilih-tidak").addEventListener("click", () => { const t = PK.tab; if (t) { t.pilih = new Set(); gambarPilih(t); } });

  // ---------- seret-lepas thumbnail (mouse, pena, sentuh dengan tahan) ----------
  let seret = null, garis = null;
  function thumbDari(target) { return target && target.closest ? target.closest(".thumb") : null; }
  function posisiSisip(clientY) {
    const t = PK.tab; if (!t) return 0;
    for (let i = 0; i < t.thumbEl.length; i++) { const r = t.thumbEl[i].getBoundingClientRect(); if (clientY < r.top + r.height / 2) return i; }
    return t.thumbEl.length;
  }
  function tampilkanGaris(ke) {
    const t = PK.tab; if (!t) return;
    if (!garis) { garis = document.createElement("div"); garis.className = "sisip-garis"; }
    thumbIsi.appendChild(garis);
    const el = t.thumbEl[Math.min(ke, t.thumbEl.length - 1)];
    const top = ke >= t.thumbEl.length ? el.offsetTop + el.offsetHeight + 2 : el.offsetTop - 6;
    garis.style.top = top + "px";
  }
  function sembunyikanGaris() { if (garis) garis.remove(); }
  thumbIsi.addEventListener("pointerdown", (e) => {
    const d = thumbDari(e.target); const t = PK.tab; if (!d || !t || e.button !== 0) return;
    const i = +d.dataset.i;
    seret = { i, x: e.clientX, y: e.clientY, id: e.pointerId, aktif: false, sentuh: e.pointerType === "touch" };
    if (seret.sentuh) seret.timer = setTimeout(() => mulaiSeret(e), 380);
  });
  function mulaiSeret(e) {
    const t = PK.tab; if (!seret || !t) return;
    seret.aktif = true;
    seret.daftar = t.pilih.has(seret.i) ? pilihan() : [seret.i];
    thumbIsi.setPointerCapture(seret.id);
    const hantu = document.createElement("div"); hantu.className = "seret-hantu";
    const img = t.thumbEl[seret.i].querySelector("img");
    hantu.innerHTML = (img ? `<img src="${img.src}">` : "") + (seret.daftar.length > 1 ? `<span class="jml">${seret.daftar.length}</span>` : "");
    document.body.appendChild(hantu); seret.hantu = hantu;
    seret.daftar.forEach(k => t.thumbEl[k].classList.add("seret-sumber"));
    gerakSeret(e);
  }
  function gerakSeret(e) {
    seret.hantu.style.left = e.clientX + "px"; seret.hantu.style.top = e.clientY + "px";
    seret.ke = posisiSisip(e.clientY); tampilkanGaris(seret.ke);
    const r = thumbIsi.getBoundingClientRect();
    if (e.clientY < r.top + 30) thumbIsi.scrollTop -= 8; else if (e.clientY > r.bottom - 30) thumbIsi.scrollTop += 8;
  }
  thumbIsi.addEventListener("pointermove", (e) => {
    if (!seret || e.pointerId !== seret.id) return;
    if (!seret.aktif) {
      const jauh = Math.hypot(e.clientX - seret.x, e.clientY - seret.y);
      if (seret.sentuh) { if (jauh > 10) { clearTimeout(seret.timer); seret = null; } return; }
      if (jauh > 8) mulaiSeret(e); else return;
    }
    e.preventDefault(); gerakSeret(e);
  });
  function akhirSeret(e, batal) {
    if (!seret || (e && e.pointerId !== seret.id)) return;
    clearTimeout(seret.timer);
    const s = seret; seret = null;
    if (!s.aktif) return;
    const t = PK.tab;
    s.hantu.remove(); sembunyikanGaris();
    if (t) { s.daftar.forEach(k => t.thumbEl[k] && t.thumbEl[k].classList.remove("seret-sumber")); t.thumbEl[s.i].dataset.baruSeret = "1"; setTimeout(() => { if (t.thumbEl[s.i]) delete t.thumbEl[s.i].dataset.baruSeret; }, 50); }
    if (!batal && t && s.ke != null) PK.atur.pindah(s.daftar, s.ke);
  }
  thumbIsi.addEventListener("pointerup", (e) => akhirSeret(e, false));
  thumbIsi.addEventListener("pointercancel", (e) => akhirSeret(e, true));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && seret && seret.aktif) akhirSeret({ pointerId: seret.id }, true); });

  // seret berkas PDF dari Explorer ke panel thumbnail = sisip di posisi itu
  thumbIsi.addEventListener("dragover", (e) => { if (!PK.tab) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; tampilkanGaris(posisiSisip(e.clientY)); });
  thumbIsi.addEventListener("dragleave", (e) => { if (!thumbIsi.contains(e.relatedTarget)) sembunyikanGaris(); });
  thumbIsi.addEventListener("drop", (e) => {
    if (!PK.tab) return;
    e.preventDefault(); e.stopPropagation(); sembunyikanGaris();
    PK.app.seretSelesai();
    const daftar = Array.from(e.dataTransfer.files).map(f => window.pdfku.jalurBerkas(f)).filter(p => /\.pdf$/i.test(p));
    if (daftar.length) PK.atur.sisipBerkas(daftar, posisiSisip(e.clientY)); else PK.toast("Hanya berkas PDF yang bisa disisipkan", "galat");
  });

  // ---------- outline ----------
  function buatOutline(items) {
    const wadah = document.createElement("div");
    for (const it of items) {
      const baris = document.createElement("div");
      baris.className = "outline-item";
      const adaAnak = it.down && it.down.length;
      baris.innerHTML = `<span class="lipat">${adaAnak ? '<i class="bi bi-caret-down-fill"></i>' : ""}</span><span class="judul" title="${aman(it.title).replace(/"/g, "&quot;")}">${aman(it.title)}</span><span class="hal">${it.page >= 0 ? it.page + 1 : ""}</span>`;
      wadah.appendChild(baris);
      let anak = null;
      if (adaAnak) { anak = buatOutline(it.down); anak.className = "outline-anak"; wadah.appendChild(anak); }
      baris.querySelector(".lipat").addEventListener("click", (e) => { e.stopPropagation(); if (anak) { anak.classList.toggle("tutup"); baris.querySelector(".lipat i").className = anak.classList.contains("tutup") ? "bi bi-caret-right-fill" : "bi bi-caret-down-fill"; } });
      baris.addEventListener("click", () => { if (it.page >= 0) PK.viewer.keHalaman(it.page); });
    }
    return wadah;
  }

  // ---------- pencarian ----------
  const teksCache = new Map();
  async function cari(needle) {
    const tab = PK.tab; if (!tab) return;
    needle = (needle || "").trim();
    if (!needle) { tab.cari = null; cariIsi.innerHTML = ""; PK.$("#cari-ringkas").textContent = ""; tab.el.forEach((_, i) => PK.viewer.gambarTanda(tab, i)); return; }
    buka("cari", true);
    cariInput.value = needle;
    PK.$("#cari-ringkas").textContent = "Mencari…";
    const { hasil } = await window.pdfku.doc.cari({ id: tab.id, needle });
    if (PK.tab !== tab) return;
    tab.cari = { needle, hasil, idx: hasil.length ? 0 : -1 };
    await tampilkanHasil(tab);
    tab.el.forEach((_, i) => PK.viewer.gambarTanda(tab, i));
    if (hasil.length) PK.viewer.keTanda(tab, 0);
    else PK.toast(`"${needle}" tidak ditemukan`, "perlu");
  }
  async function tampilkanHasil(tab) {
    const { needle, hasil } = tab.cari;
    PK.$("#cari-ringkas").textContent = hasil.length ? `${hasil.length} hasil untuk "${needle}"` : `Tidak ada hasil untuk "${needle}"`;
    cariIsi.innerHTML = "";
    const halaman = [...new Set(hasil.map(h => h.page))];
    const teks = {};
    for (const p of halaman.slice(0, 60)) {
      const k = tab.id + ":" + p;
      if (!teksCache.has(k)) { try { teksCache.set(k, (await window.pdfku.doc.teks({ id: tab.id, page: p })).teks); } catch { teksCache.set(k, ""); } }
      teks[p] = teksCache.get(k);
    }
    const posisi = {};
    // sama dengan mesin: huruf besar/kecil & tanda aksen diabaikan, spasi/ganti baris di antara kata boleh berapa saja
    const pola = new RegExp(needle.normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "gi");
    hasil.forEach((h, k) => {
      const d = document.createElement("div");
      d.className = "cari-item" + (k === tab.cari.idx ? " aktif" : "");
      d.dataset.k = k;
      const t = teks[h.page] || "", tPolos = t.normalize("NFD").replace(/[̀-ͯ]/g, "");
      pola.lastIndex = posisi[h.page] || 0;
      const m = tPolos.length === t.length ? pola.exec(tPolos) : null; // panjang berubah (huruf beraksen) = cuplikan dilewati agar posisi tidak meleset
      let cuplikan = "";
      if (m) {
        const mulai = m.index, akhir = mulai + m[0].length;
        posisi[h.page] = akhir;
        const a = Math.max(0, mulai - 30), b = Math.min(t.length, akhir + 40);
        cuplikan = (a > 0 ? "…" : "") + aman(t.slice(a, mulai)) + "<mark>" + aman(t.slice(mulai, akhir)) + "</mark>" + aman(t.slice(akhir, b)) + (b < t.length ? "…" : "");
      }
      d.innerHTML = `<span class="hal">Hal. ${h.page + 1}</span>${cuplikan.replace(/\n/g, " ")}`;
      d.addEventListener("click", () => keHasil(k));
      cariIsi.appendChild(d);
    });
  }
  function aman(s) { return s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])); }
  function keHasil(k) {
    const tab = PK.tab; if (!tab || !tab.cari || !tab.cari.hasil.length) return;
    const n = tab.cari.hasil.length;
    k = ((k % n) + n) % n;
    PK.viewer.keTanda(tab, k);
    PK.$$(".cari-item", cariIsi).forEach(d => d.classList.toggle("aktif", +d.dataset.k === k));
    const aktif = cariIsi.querySelector(".cari-item.aktif"); if (aktif) aktif.scrollIntoView({ block: "nearest" });
  }
  function hasilBerikut(arah) { const tab = PK.tab; if (!tab || !tab.cari) return; keHasil(tab.cari.idx + arah); }

  cariInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { if (cariInput.value.trim() === (PK.tab && PK.tab.cari ? PK.tab.cari.needle : null)) hasilBerikut(e.shiftKey ? -1 : 1); else cari(cariInput.value); } });
  cariInput.addEventListener("input", () => { if (!cariInput.value) { cari(""); PK.$("#cari-cepat").value = ""; } }); // tombol × = sorotan ikut hilang
  PK.$("#cari-sebelum").addEventListener("click", () => hasilBerikut(-1));
  PK.$("#cari-sesudah").addEventListener("click", () => hasilBerikut(1));

  return { buka, tutup, pasang, segarkanThumb, tandaiThumb, cari, hasilBerikut, pilihan, setPilih, gambarPilih, panelAktif: () => panelAktif };
})();
