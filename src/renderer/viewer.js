// Penampil halaman: tata letak, render malas, zoom, gulir, sentuh/pena/mouse, lapisan tinta.
PK.viewer = (() => {
  const PX_PER_PT = 96 / 72; // 100% = ukuran cetak di layar 96 dpi
  const penampil = PK.$("#penampil");
  const wadah = PK.$("#halaman-wadah");
  const kursorHapus = PK.$("#kursor-hapus");
  let alat = "tangan";
  let io = null;
  const antrian = new Set();
  let sedangRender = 0;
  let tandaUji = false;

  // ---------- geometri ----------
  function ukuranTampil(tab, i) {
    const p = tab.pages[i];
    const putar = tab.rot % 180 !== 0;
    return { W: putar ? p.h : p.w, H: putar ? p.w : p.h };
  }
  function halamanKeTampil(tab, i, x, y) {
    const { w, h } = tab.pages[i];
    switch (tab.rot) {
      case 90: return [h - y, x];
      case 180: return [w - x, h - y];
      case 270: return [y, w - x];
      default: return [x, y];
    }
  }
  function tampilKeHalaman(tab, i, dx, dy) {
    const { w, h } = tab.pages[i];
    switch (tab.rot) {
      case 90: return [dy, h - dx];
      case 180: return [w - dx, h - dy];
      case 270: return [w - dy, dx];
      default: return [dx, dy];
    }
  }
  // titik layar -> koordinat tampilan (pt, sudah berputar) / koordinat halaman
  function layarKeTampil(tab, i, el, cx, cy) {
    const r = el.getBoundingClientRect();
    return [(cx - r.left) / tab.zoom, (cy - r.top) / tab.zoom];
  }
  function layarKeHalaman(tab, i, el, cx, cy) {
    const [dx, dy] = layarKeTampil(tab, i, el, cx, cy);
    return tampilKeHalaman(tab, i, dx, dy);
  }

  // ---------- tata letak ----------
  function pasang(tab) {
    wadah.innerHTML = "";
    if (io) io.disconnect();
    antrian.clear();
    if (!tab) { penampil.classList.remove("tampil"); return; }
    penampil.classList.add("tampil");
    tab.el = [];
    for (let i = 0; i < tab.pages.length; i++) {
      const el = document.createElement("div");
      el.className = "halaman";
      el.dataset.i = i;
      el.innerHTML = `<div class="memuat"><i class="bi bi-hourglass-split"></i></div><img alt=""><canvas class="tinta"></canvas><div class="tanda"></div><div class="anot-lapisan"></div><div class="edit-lapisan"></div><div class="form-lapisan"></div>`;
      wadah.appendChild(el);
      tab.el.push(el);
    }
    io = new IntersectionObserver(masuk => {
      for (const m of masuk) {
        const i = +m.target.dataset.i;
        if (m.isIntersecting) { antrian.add(i); if (m.target.dataset.lapisanBasi) { delete m.target.dataset.lapisanBasi; gambarLapisanHalaman(tab, i); } }
        else antrian.delete(i);
      }
      pompa();
    }, { root: penampil, rootMargin: "500px 0px" });
    tab.el.forEach(el => io.observe(el));
    terapkanMode(tab);
    ukurUlang(tab, true);
    penampil.classList.toggle("malam", !!PK.pengaturan.malam);
    setAlat(alat);
    requestAnimationFrame(() => keHalaman(tab.current || 0, true));
  }

  function terapkanMode(tab) {
    wadah.classList.toggle("satu", tab.mode === "satu");
    wadah.classList.toggle("dua", tab.mode === "dua");
    if (tab.mode === "satu") tab.el.forEach((el, i) => el.classList.toggle("sekarang", i === tab.current));
    PK.$$(".mode").forEach(b => b.classList.toggle("aktif", b.dataset.mode === tab.mode));
  }

  function zoomMuat(tab, jenis) {
    const i = tab.current || 0;
    let { W, H } = ukuranTampil(tab, i);
    // gulir terus / dua halaman: ikuti halaman terlebar agar tidak ada gulir mendatar
    if (tab.mode !== "satu") for (let k = 0; k < tab.pages.length; k++) W = Math.max(W, ukuranTampil(tab, k).W);
    const tepi = tab.mode === "satu" ? 24 : 44; // satu halaman: tepi tipis agar "Pas halaman" sebesar mungkin
    const lebarTersedia = penampil.clientWidth - tepi - (tab.mode === "dua" ? 16 : 0);
    const tinggiTersedia = penampil.clientHeight - tepi;
    const perLebar = lebarTersedia / (tab.mode === "dua" ? W * 2 : W);
    if (jenis === "halaman") return Math.max(0.1, Math.min(perLebar, tinggiTersedia / H));
    return Math.max(0.1, perLebar);
  }

  function ukurUlang(tab, awal) {
    if (!tab || !tab.el) return;
    if (tab.zoomMode) tab.zoom = zoomMuat(tab, tab.zoomMode);
    tab.el.forEach((el, i) => {
      const { W, H } = ukuranTampil(tab, i);
      el.style.width = Math.round(W * tab.zoom) + "px";
      el.style.height = Math.round(H * tab.zoom) + "px";
      // lapisan (tinta, tanda, komentar) hanya digambar untuk halaman yang terlihat; sisanya saat masuk layar — zoom tetap ringan di dokumen besar
      if (tab.mode === "satu" ? i !== tab.current : !antrian.has(i)) { el.dataset.lapisanBasi = "1"; return; }
      delete el.dataset.lapisanBasi;
      gambarLapisanHalaman(tab, i);
    });
    tab.gen = (tab.gen || 0) + 1;
    kursorHapus.style.width = kursorHapus.style.height = (PK.pengaturan.penghapus * tab.zoom * 2) + "px";
    if (!awal) jadwalRender();
    perbaruiStatus(tab);
  }
  function gambarLapisanHalaman(tab, i) {
    const el = tab.el[i]; const { W, H } = ukuranTampil(tab, i);
    const kanvas = el.querySelector("canvas.tinta");
    kanvas.width = Math.round(W * tab.zoom * PK.DPR());
    kanvas.height = Math.round(H * tab.zoom * PK.DPR());
    gambarTinta(tab, i);
    gambarTanda(tab, i);
    if (PK.komen) PK.komen.gambarLapisan(tab, i);
    if (PK.edit) PK.edit.gambarLapisan(tab, i);
  }
  const jadwalRender = PK.debounce(() => { antrian.forEach(i => { const t = PK.tab; if (t) t.el[i].dataset.perluRender = "1"; }); pompa(); }, 160);

  // ---------- render ----------
  function kunciRender(tab, i) { return `${i}@${tab.zoom.toFixed(3)}r${tab.rot}d${PK.DPR().toFixed(2)}${PK.pengaturan.malam ? "m" : ""}`; }
  async function pompa() {
    const tab = PK.tab;
    if (!tab) return;
    while (sedangRender < 2) {
      const i = pilihBerikut(tab);
      if (i == null) return;
      sedangRender++;
      renderHalaman(tab, i).finally(() => { sedangRender--; pompa(); });
    }
  }
  function pilihBerikut(tab) {
    let terbaik = null, jarakMin = Infinity;
    for (const i of antrian) {
      const el = tab.el[i];
      if (el.dataset.kunci === kunciRender(tab, i) && !el.dataset.perluRender) continue;
      if (el.dataset.sibuk) continue;
      const d = Math.abs(i - tab.current);
      if (d < jarakMin) { jarakMin = d; terbaik = i; }
    }
    return terbaik;
  }
  async function renderHalaman(tab, i) {
    const el = tab.el[i];
    const kunci = kunciRender(tab, i);
    el.dataset.sibuk = "1";
    delete el.dataset.perluRender;
    try {
      let url = tab.cache.get(kunci);
      if (!url) {
        const gen0 = tab.gen, id0 = tab.id;
        const h = await window.pdfku.doc.render({ id: tab.id, page: i, scale: tab.zoom * PK.DPR(), rotate: tab.rot, tanpaTinta: true, malam: !!PK.pengaturan.malam });
        if (tab.gen !== gen0 || tab.id !== id0 || tab.el[i] !== el) { el.dataset.perluRender = "1"; return; } // dokumen/tata letak berubah saat render: buang hasil basi
        url = URL.createObjectURL(new Blob([h.png], { type: "image/png" }));
        tab.cache.set(kunci, url);
        if (tab.cache.size > 60) { const k0 = tab.cache.keys().next().value; URL.revokeObjectURL(tab.cache.get(k0)); tab.cache.delete(k0); }
      }
      if (PK.tab !== tab) return;
      const img = el.querySelector("img");
      img.src = url;
      if (el._tungguRender) { await img.decode().catch(() => {}); el._tungguRender(); el._tungguRender = null; }
      el.dataset.kunci = kunci;
      el.classList.add("siap");
      if (PK.komen) PK.komen.muatLapisan(tab, i);
      if (PK.edit) PK.edit.muatLapisan(tab, i);
      if (!tab.inkDimuat.has(i)) {
        tab.inkDimuat.add(i);
        const { strokes } = await window.pdfku.doc.tintaBaca({ id: tab.id, page: i });
        if (!tab.ink[i] || !tab.ink[i].length) tab.ink[i] = strokes;
        gambarTinta(tab, i);
      }
      if (PK.info.uji && !tandaUji && i === 0) { tandaUji = true; PK.onRenderPertama && PK.onRenderPertama(); }
    } catch (e) {
      console.error(e);
      el.querySelector(".memuat").innerHTML = `<i class="bi bi-exclamation-triangle"></i>`;
    } finally { delete el.dataset.sibuk; }
  }

  // ---------- navigasi ----------
  function keHalaman(i, tanpaAnimasi) {
    const tab = PK.tab; if (!tab) return;
    i = Math.max(0, Math.min(tab.pages.length - 1, i | 0));
    tab.current = i;
    if (tab.mode === "satu") {
      terapkanMode(tab);
      if (tab.zoomMode) ukurUlang(tab);
      if (tab.el[i].dataset.lapisanBasi) { delete tab.el[i].dataset.lapisanBasi; gambarLapisanHalaman(tab, i); }
      penampil.scrollTop = 0;
      tab.el[i].dataset.perluRender = tab.el[i].dataset.kunci === kunciRender(tab, i) ? "" : "1";
      antrian.add(i); pompa();
    } else {
      const el = tab.el[i];
      penampil.scrollTo({ top: el.offsetTop - 12, behavior: tanpaAnimasi ? "auto" : "auto" });
    }
    perbaruiStatus(tab);
  }
  function halamanDariGulir(tab) {
    if (tab.mode === "satu") return tab.current;
    // ujung dokumen: halaman di layar bisa lebih dari satu, jadi "halaman di tengah layar" tidak pernah mencapai halaman pertama/terakhir
    if (penampil.scrollTop <= 1) return 0;
    if (penampil.scrollTop + penampil.clientHeight >= penampil.scrollHeight - 2) return tab.el.length - 1;
    const tengah = penampil.scrollTop + penampil.clientHeight / 2;
    let terbaik = 0, jarak = Infinity;
    for (let i = 0; i < tab.el.length; i++) {
      const el = tab.el[i];
      const c = el.offsetTop + el.offsetHeight / 2;
      const d = Math.abs(c - tengah);
      if (d < jarak) { jarak = d; terbaik = i; }
    }
    return terbaik;
  }
  penampil.addEventListener("scroll", () => {
    const tab = PK.tab; if (!tab) return;
    const i = halamanDariGulir(tab);
    if (i !== tab.current) { tab.current = i; perbaruiStatus(tab); }
  }, { passive: true });

  function perbaruiStatus(tab) {
    if (PK.slide) PK.slide.perbarui();
    PK.$("#hal-input").value = tab.current + 1;
    PK.$("#hal-total").textContent = tab.pages.length;
    const sel = PK.$("#zoom-pilih");
    const persen = Math.round(tab.zoom / PX_PER_PT * 100);
    if (tab.zoomMode) sel.value = tab.zoomMode;
    else {
      let opt = sel.querySelector('option[data-bebas]');
      if (!opt) { opt = document.createElement("option"); opt.dataset.bebas = "1"; sel.appendChild(opt); }
      opt.value = String(tab.zoom / PX_PER_PT); opt.textContent = persen + "%"; sel.value = opt.value;
    }
    PK.$("#status-info").textContent = `${persen}%` + (tab.rot ? ` · putar ${tab.rot}°` : "");
    PK.panels && PK.panels.tandaiThumb(tab.current);
  }

  // ---------- zoom ----------
  const ZOOM_MIN = 0.25 * PX_PER_PT, ZOOM_MAKS = 6 * PX_PER_PT; // 25%–600%
  function setZoom(z, fokus, mode = null) {
    const tab = PK.tab; if (!tab) return;
    z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAKS, z));
    const r = penampil.getBoundingClientRect();
    const x = fokus ? fokus.x : r.left + penampil.clientWidth / 2, y = fokus ? fokus.y : r.top + penampil.clientHeight / 2;
    // titik halaman di bawah fokus tetap di bawah fokus sesudah zoom. Dihitung relatif terhadap halamannya, bukan ke
    // tepi kiri isi, karena halaman yang lebih sempit dari layar diletakkan di tengah (dulu halaman meloncat ke samping)
    const el = halamanDiTitik(tab, y), a = el && el.getBoundingClientRect();
    const px = a ? (x - a.left) / a.width : 0, py = a ? (y - a.top) / a.height : 0;
    tab.zoomMode = mode; tab.zoom = z;
    ukurUlang(tab);
    if (el) {
      const b = el.getBoundingClientRect();
      penampil.scrollLeft += b.left + px * b.width - x;
      penampil.scrollTop += b.top + py * b.height - y;
    }
    if (mode) PK.simpanPengaturan({ zoom: mode });
  }
  // halaman yang terlihat paling dekat (vertikal) dengan titik layar y
  function halamanDiTitik(tab, y) {
    if (!tab.el || !tab.el.length) return null;
    if (tab.mode === "satu") return tab.el[tab.current];
    let terbaik = null, jarak = Infinity;
    for (const el of tab.el) {
      const b = el.getBoundingClientRect(); if (!b.height) continue;
      const d = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
      if (d < jarak) { jarak = d; terbaik = el; if (!d) break; }
    }
    return terbaik;
  }
  function zoomLangkah(arah, fokus) {
    const tab = PK.tab; if (!tab) return;
    const langkah = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6].map(v => v * PX_PER_PT);
    const z = tab.zoom;
    const target = arah > 0 ? langkah.find(v => v > z * 1.01) : [...langkah].reverse().find(v => v < z * 0.99);
    if (target) setZoom(target, fokus);
  }
  function setZoomMode(mode) { const tab = PK.tab; if (!tab) return; tab.zoomMode = mode; ukurUlang(tab); if (tab.mode === "satu") penampil.scrollTop = 0; PK.simpanPengaturan({ zoom: mode }); }
  function setZoomPersen(p) { setZoom(p * PX_PER_PT); }

  function setMode(mode, tanpaSimpan) {
    const tab = PK.tab; if (!tab) return;
    tab.mode = mode; terapkanMode(tab); ukurUlang(tab); keHalaman(tab.current, true);
    if (!tanpaSimpan) PK.simpanPengaturan({ mode });
  }
  function putar(d) { const tab = PK.tab; if (!tab) return; tab.rot = ((tab.rot + d) % 360 + 360) % 360; ukurUlang(tab); keHalaman(tab.current, true); }
  // mode malam dirender ulang oleh mesin (warna asli dipertahankan), bukan filter CSS
  function setMalam(v) {
    penampil.classList.toggle("malam", v);
    const tab = PK.tab; if (!tab || !tab.el) return;
    tab.el.forEach(el => { el.dataset.perluRender = "1"; });
    pompa();
  }

  // ---------- zoom halus: pratinjau CSS saat cubit/roda, render sungguhan saat gestur selesai ----------
  let pratinjauZoom = null; // { zoom0, faktor, fokus, dx, dy }
  function mulaiPratinjauZoom(fokus) {
    const tab = PK.tab; if (!tab) return null;
    const r = wadah.getBoundingClientRect();
    wadah.style.transformOrigin = `${fokus.x - r.left}px ${fokus.y - r.top}px`;
    wadah.style.willChange = "transform";
    pratinjauZoom = { zoom0: tab.zoom, faktor: 1, fokus, dx: 0, dy: 0 };
    return pratinjauZoom;
  }
  function terapkanPratinjauZoom() {
    const p = pratinjauZoom; if (!p) return;
    const batas = Math.max(ZOOM_MIN / p.zoom0, Math.min(ZOOM_MAKS / p.zoom0, p.faktor));
    wadah.style.transform = `translate(${p.dx}px, ${p.dy}px) scale(${batas})`;
  }
  function selesaiPratinjauZoom() {
    const p = pratinjauZoom; if (!p) return;
    pratinjauZoom = null;
    wadah.style.transform = ""; wadah.style.willChange = "";
    setZoom(p.zoom0 * p.faktor, p.fokus);
    penampil.scrollLeft -= p.dx; penampil.scrollTop -= p.dy;
  }
  let rodaTimer = null;
  function zoomRoda(deltaY, fokus) {
    if (!pratinjauZoom) mulaiPratinjauZoom(fokus);
    const p = pratinjauZoom; if (!p) return;
    // fokus tetap titik awal (= transform-origin pratinjau), agar hasil akhir sama dengan pratinjau
    p.faktor = Math.max(ZOOM_MIN / p.zoom0, Math.min(ZOOM_MAKS / p.zoom0, p.faktor * Math.exp(-deltaY * 0.0022)));
    terapkanPratinjauZoom();
    clearTimeout(rodaTimer); rodaTimer = setTimeout(selesaiPratinjauZoom, 140);
  }

  // ---------- alat & masukan ----------
  function setAlat(a) {
    alat = a;
    penampil.className = penampil.className.replace(/\balat-\S+/g, "").trim();
    penampil.classList.add("alat-" + a);
    PK.$$(".alat").forEach(b => b.classList.toggle("aktif", b.dataset.alat === a));
    kursorHapus.style.width = kursorHapus.style.height = (PK.pengaturan.penghapus * (PK.tab ? PK.tab.zoom : 1) * 2) + "px";
    if (PK.edit && PK.tab) PK.edit.setelahAlat(a);
  }
  function alatSekarang() { return alat; }

  const pointers = new Map(); // id -> {x,y,type}
  let gestur = null; // {jenis:'pan'|'pinch'|'coret'|'hapus', ...}
  let penAktif = false, penTerakhir = 0;

  function gayaPena() {
    const p = PK.pengaturan.pena;
    if (alat === "stabilo") return { color: PK.hexKeRgb(p.warna), width: Math.max(8, p.lebar * 4), opacity: 0.35 };
    return { color: PK.hexKeRgb(p.warna), width: p.lebar, opacity: 1 };
  }
  function elHalamanDari(target) { return target && target.closest ? target.closest(".halaman") : null; }
  function penaMenghapus(e) { return e.pointerType === "pen" && ((e.buttons & 32) || (e.buttons & 2)); }

  penampil.addEventListener("pointerdown", (e) => {
    const tab = PK.tab; if (!tab) return;
    if (e.target.closest && e.target.closest("input,textarea,select,button,.anot-editor,.editor-teks")) return; // isian formulir / tombol di atas halaman / editor teks: jangan direbut, supaya klik sampai ke elemennya
    if (alat === "tangan" && e.target.closest && e.target.closest(".anot-kotak.jenis-Text")) return; // klik ikon catatan: buka detail (comments.js)
    if (e.pointerType === "touch" && (penAktif || Date.now() - penTerakhir < 800)) return; // tolak telapak tangan
    if (e.pointerType === "pen") {
      penAktif = true; penTerakhir = Date.now();
      // pena menyentuh saat alat Tangan: langsung jadi alat Pena (sekali beri tahu)
      if (alat === "tangan" && !penaMenghapus(e)) { setAlat("pena"); if (!penampil._penaInfo) { penampil._penaInfo = true; PK.toast("Pena aktif: coret langsung; tombol pena = penghapus; H kembali ke Tangan", "info", 3500); } }
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    penampil.setPointerCapture(e.pointerId);

    if (e.pointerType === "touch" && pointers.size === 2) {
      // dua jari: batalkan coretan yang sedang berjalan, mulai cubit
      if (gestur && gestur.jenis === "coret") batalCoret();
      const [a, b] = [...pointers.values()];
      const tengah0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (pratinjauZoom) { clearTimeout(rodaTimer); selesaiPratinjauZoom(); }
      gestur = { jenis: "pinch", jarak0: Math.hypot(a.x - b.x, a.y - b.y), tengah0 };
      mulaiPratinjauZoom(tengah0);
      return;
    }
    if (pointers.size > 1) return;

    const el = elHalamanDari(e.target);
    const menggambar = (alat === "pena" || alat === "stabilo") && (e.pointerType !== "touch" || PK.pengaturan.jariMenggambar);
    const menghapus = (alat === "penghapus" && (e.pointerType !== "touch" || PK.pengaturan.jariMenggambar)) || penaMenghapus(e);
    if (el && menghapus) {
      const i = +el.dataset.i;
      gestur = { jenis: "hapus", tab, i, el, sebelum: JSON.stringify(tab.ink[i] || []), berubah: false };
      hapusDi(tab, i, el, e.clientX, e.clientY);
      return;
    }
    if (el && menggambar && e.button === 0) {
      const i = +el.dataset.i;
      const [x, y] = layarKeHalaman(tab, i, el, e.clientX, e.clientY);
      gestur = { jenis: "coret", tab, i, el, points: [[x, y]], gaya: gayaPena(), sebelum: JSON.stringify(tab.ink[i] || []) };
      gambarTinta(tab, i, gestur);
      return;
    }
    if (e.pointerType === "touch" || alat === "tangan" || e.pointerType === "pen" || e.button === 1) {
      gestur = { jenis: "pan", x: e.clientX, y: e.clientY, sl: penampil.scrollLeft, st: penampil.scrollTop, gerak: 0, tangan: alat === "tangan" && e.pointerType === "mouse" && e.button === 0 };
      if (gestur.tangan && el) { gestur.i = +el.dataset.i; [gestur.hx, gestur.hy] = layarKeHalaman(tab, gestur.i, el, e.clientX, e.clientY); }
      penampil.classList.add("menyeret");
    }
  });

  penampil.addEventListener("pointermove", (e) => {
    const tab = PK.tab; if (!tab) return;
    if (alat === "penghapus") { kursorHapus.style.left = e.clientX + "px"; kursorHapus.style.top = e.clientY + "px"; }
    if (!pointers.has(e.pointerId) || !gestur) return;
    const p = pointers.get(e.pointerId); p.x = e.clientX; p.y = e.clientY;

    if (gestur.jenis === "pinch" && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const jarak = Math.hypot(a.x - b.x, a.y - b.y);
      const tengah = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // cubit: hanya pratinjau CSS (ringan) — render sungguhan saat jari dilepas
      if (pratinjauZoom && !gestur.raf) {
        gestur.raf = requestAnimationFrame(() => {
          if (!gestur || gestur.jenis !== "pinch" || !pratinjauZoom) return;
          gestur.raf = null;
          pratinjauZoom.faktor = jarak / gestur.jarak0;
          pratinjauZoom.dx = tengah.x - gestur.tengah0.x; pratinjauZoom.dy = tengah.y - gestur.tengah0.y;
          pratinjauZoom.fokus = tengah;
          terapkanPratinjauZoom();
        });
      }
      return;
    }
    if (gestur.jenis === "pan") {
      penampil.scrollLeft = gestur.sl - (e.clientX - gestur.x);
      penampil.scrollTop = gestur.st - (e.clientY - gestur.y);
      gestur.gerak += Math.abs(e.movementX) + Math.abs(e.movementY);
      return;
    }
    if (gestur.jenis === "coret") {
      const daftar = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of daftar) {
        const [x, y] = layarKeHalaman(tab, gestur.i, gestur.el, ev.clientX, ev.clientY);
        gestur.points.push([x, y]);
      }
      gambarTinta(tab, gestur.i, gestur);
      return;
    }
    if (gestur.jenis === "hapus") {
      const el = elHalamanDari(document.elementFromPoint(e.clientX, e.clientY)) || gestur.el;
      hapusDi(tab, +el.dataset.i, el, e.clientX, e.clientY);
    }
  });

  function selesai(e) {
    if (e.pointerType === "pen") { penAktif = false; penTerakhir = Date.now(); }
    pointers.delete(e.pointerId);
    if (!gestur) return;
    const tab = gestur.tab || PK.tab; // coretan ditulis ke dokumen tempat gestur dimulai, bukan tab yang kebetulan aktif
    if (gestur.tab && gestur.tab !== PK.tab) { gestur = null; return; }
    if (gestur.jenis === "pinch") { if (pointers.size < 2) { gestur = null; selesaiPratinjauZoom(); } return; }
    if (gestur.jenis === "coret" && tab) {
      const s = { ...gestur.gaya, points: PK.tinta.sederhanakan(gestur.points) };
      (tab.ink[gestur.i] = tab.ink[gestur.i] || []).push(s);
      catatUndo(tab, gestur.i, gestur.sebelum);
      gambarTinta(tab, gestur.i);
      simpanTinta(tab, gestur.i);
    } else if (gestur.jenis === "hapus" && tab) {
      if (gestur.berubah) { catatUndo(tab, gestur.i, gestur.sebelum); simpanTinta(tab, gestur.i); }
    } else if (gestur.jenis === "pan" && tab) {
      penampil.classList.remove("menyeret");
      if (gestur.gerak < 6 && penampil.classList.contains("slideshow")) {
        const r = penampil.getBoundingClientRect();
        keHalaman(tab.current + (e.clientX - r.left > r.width / 2 ? 1 : -1));
      } else if (gestur.tangan && gestur.hx != null && PK.komen) PK.komen.saranPilihTeks(tab, gestur.i, gestur.hx, gestur.hy); // klik/seret di teks dengan alat Tangan
    }
    gestur = null;
  }
  penampil.addEventListener("pointerup", selesai);
  penampil.addEventListener("pointercancel", selesai);
  penampil.addEventListener("pointerleave", (e) => { if (alat === "penghapus") kursorHapus.style.display = ""; });
  penampil.addEventListener("contextmenu", e => e.preventDefault());
  function batalCoret() { const tab = PK.tab; if (tab && gestur) gambarTinta(tab, gestur.i); gestur = null; }

  function hapusDi(tab, i, el, cx, cy) {
    if (i !== gestur.i) { // pindah halaman saat menghapus: tutup riwayat halaman lama
      if (gestur.berubah) { catatUndo(tab, gestur.i, gestur.sebelum); simpanTinta(tab, gestur.i); }
      gestur.i = i; gestur.el = el; gestur.sebelum = JSON.stringify(tab.ink[i] || []); gestur.berubah = false;
    }
    const [x, y] = layarKeHalaman(tab, i, el, cx, cy);
    const r = PK.pengaturan.penghapus;
    const { strokes, berubah } = PK.tinta.hapus(tab.ink[i] || [], x, y, r);
    if (berubah) { tab.ink[i] = strokes; gestur.berubah = true; gambarTinta(tab, i); }
  }

  const roda = { akhir: -1e9, balik: -1e9, sudah: false, kumpul: 0, lalu: 0, dorong: 0 };
  penampil.addEventListener("wheel", (e) => {
    const tab = PK.tab; if (!tab) return;
    if (e.ctrlKey) { e.preventDefault(); zoomRoda(e.deltaY, { x: e.clientX, y: e.clientY }); return; } // roda mouse & cubit touchpad: zoom halus
    if (tab.mode === "satu") {
      // Satu halaman: gulir melewati tepi = pindah halaman, satu halaman per gerakan. Gerakan baru dikenali dari:
      // jeda >180 ms, usapan baru saat luncuran belum habis (dorongan naik tajam), atau roda terus diputar (dorongan
      // tidak meluruh sesudah 700 ms). Waktu memakai e.timeStamp: kejadian yang tertahan saat halaman digambar tiba
      // sekaligus, dan bila dihitung saat tiba tiap kejadian terlihat seperti gerakan baru (halaman macet lalu melompat).
      const kini = e.timeStamp;
      const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * penampil.clientHeight : e.deltaY;
      const m = Math.abs(dy), sejakBalik = kini - roda.balik;
      if (kini - roda.akhir > 180 || (m >= 8 && m > roda.lalu * 1.5 && sejakBalik > 300) || (sejakBalik > 700 && m >= roda.dorong * 0.6)) { roda.sudah = false; roda.kumpul = 0; }
      roda.akhir = kini; roda.lalu = m;
      const diBawah = penampil.scrollTop + penampil.clientHeight >= penampil.scrollHeight - 2;
      const diAtas = penampil.scrollTop <= 1;
      if ((dy > 0 && diBawah) || (dy < 0 && diAtas)) {
        e.preventDefault();
        if (roda.sudah || sejakBalik < 300) return;
        roda.kumpul += m;
        if (roda.kumpul < 80) return; // sentuhan kecil di tepi belum membalik halaman
        const tujuan = tab.current + (dy > 0 ? 1 : -1);
        if (tujuan < 0 || tujuan >= tab.pages.length) return;
        roda.sudah = true; roda.balik = kini; roda.dorong = m;
        keHalaman(tujuan);
        if (dy < 0) { penampil.scrollTop = penampil.scrollHeight; requestAnimationFrame(() => { penampil.scrollTop = penampil.scrollHeight; }); } // naik: mulai dari bawah halaman sebelumnya
      } else { roda.kumpul = 0; if (sejakBalik > 300) roda.sudah = false; } // halaman lebih tinggi dari layar: boleh terus membaca sampai tepi berikutnya
    }
  }, { passive: false });

  // ---------- lapisan tinta & tanda ----------
  function gambarTinta(tab, i, aktif) {
    const el = tab.el && tab.el[i]; if (!el) return;
    const kanvas = el.querySelector("canvas.tinta");
    const ctx = kanvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, kanvas.width, kanvas.height);
    const k = tab.zoom * PK.DPR();
    const peta = (x, y) => { const [dx, dy] = halamanKeTampil(tab, i, x, y); return [dx * k, dy * k]; };
    const strokes = (tab.ink[i] || []).slice();
    if (aktif && aktif.jenis === "coret") strokes.push({ ...aktif.gaya, points: aktif.points });
    PK.tinta.gambar(ctx, strokes, peta, k);
  }
  function gambarTanda(tab, i) {
    const el = tab.el && tab.el[i]; if (!el) return;
    const lapisan = el.querySelector(".tanda");
    lapisan.innerHTML = "";
    if (!tab.cari || !tab.cari.hasil) return;
    tab.cari.hasil.forEach((h, k) => {
      if (h.page !== i) return;
      for (const kt of h.kotak) {
        const [x0, y0] = halamanKeTampil(tab, i, kt[0], kt[1]);
        const [x1, y1] = halamanKeTampil(tab, i, kt[2], kt[3]);
        const d = document.createElement("div");
        d.style.left = Math.min(x0, x1) * tab.zoom + "px"; d.style.top = Math.min(y0, y1) * tab.zoom + "px";
        d.style.width = Math.abs(x1 - x0) * tab.zoom + "px"; d.style.height = Math.abs(y1 - y0) * tab.zoom + "px";
        if (k === tab.cari.idx) d.classList.add("sekarang");
        lapisan.appendChild(d);
      }
    });
  }
  function keTanda(tab, k) {
    const h = tab.cari.hasil[k]; if (!h) return;
    tab.cari.idx = k;
    if (tab.mode === "satu" || true) keHalaman(h.page, true);
    tab.el.forEach((_, i) => gambarTanda(tab, i));
    const kt = h.kotak[0];
    const [x0, y0] = halamanKeTampil(tab, h.page, kt[0], kt[1]);
    const el = tab.el[h.page];
    const targetY = el.offsetTop + y0 * tab.zoom - penampil.clientHeight / 2;
    penampil.scrollTop = targetY;
  }

  // ---------- riwayat & sinkron ----------
  function catatUndo(tab, i, sebelum) {
    tab.undo.push({ i, sebelum, sesudah: JSON.stringify(tab.ink[i] || []) });
    if (tab.undo.length > 100) tab.undo.shift();
    tab.redo.length = 0;
  }
  // Urungkan/Ulangi: satu daftar per tab berisi langkah coretan pena (dipulihkan di sini) dan langkah perubahan
  // dokumen {jenis:"dok", token} (edit teks/gambar, komentar, halaman, formulir…) yang dipulihkan mesin dari potretnya
  let sibukRiwayat = false;
  async function langkahRiwayat(arah) {
    const tab = PK.tab; if (!tab || sibukRiwayat) return;
    const dari = arah < 0 ? tab.undo : tab.redo, ke = arah < 0 ? tab.redo : tab.undo;
    if (!dari.length) { PK.toast(arah < 0 ? "Tidak ada yang bisa diurungkan" : "Tidak ada yang bisa diulangi", "perlu"); return; }
    if (PK.komen) await PK.komen.selesaikan(); // tulisan Typewriter yang masih terbuka disimpan dulu
    if (PK.edit) await PK.edit.selesaikan(); // edit teks / geseran panah yang sedang berjalan disimpan dulu (jadi langkah tersendiri)
    if (!dari.length) return;
    const u = dari.pop();
    if (u.jenis === "dok") {
      sibukRiwayat = true;
      try {
        const h = await PK.op(arah < 0 ? "urung" : "ulang", { id: tab.id, token: u.token });
        ke.push(u);
        PK.app.muatUlangTab(tab, h, []); // tanpa keterangan: hasilnya langsung terlihat di halaman
      } catch (e) { PK.toast(PK.pesan(e), "galat", 4000); }
      finally { sibukRiwayat = false; }
      return;
    }
    tab.ink[u.i] = JSON.parse(arah < 0 ? u.sebelum : u.sesudah); ke.push(u); gambarTinta(tab, u.i); simpanTinta(tab, u.i);
  }
  const undo = () => langkahRiwayat(-1), redo = () => langkahRiwayat(1);
  async function bersihkanSemua() {
    const tab = PK.tab; if (!tab) return;
    const j = await window.pdfku.dialog.tanya({ message: "Hapus semua coretan pena di seluruh dokumen?", detail: "Komentar, stempel, dan tanda tangan tidak ikut dihapus. Bisa diurungkan dengan Ctrl+Z.", buttons: ["Hapus semua coretan", "Batal"], defaultId: 1, cancelId: 1 });
    if (j !== 0) return;
    try {
      const { jumlah } = await PK.op("tintaHapusSemua", { id: tab.id });
      tab.ink = {};
      tab.el.forEach((_, i) => gambarTinta(tab, i));
      PK.setKotor(tab, true);
      tab.pages.forEach((_, i) => PK.panels && PK.panels.segarkanThumb(tab, i));
      if (!jumlah) PK.toast("Tidak ada coretan pena di dokumen ini", "perlu");
    } catch (e) { PK.toast("Gagal menghapus coretan: " + e.message, "galat", 4000); }
  }
  function bersihkanHalaman() { const tab = PK.tab; if (!tab) return; const i = tab.current; if (!(tab.ink[i] || []).length) return; const sebelum = JSON.stringify(tab.ink[i]); tab.ink[i] = []; catatUndo(tab, i, sebelum); gambarTinta(tab, i); simpanTinta(tab, i); PK.toast("Coretan halaman " + (i + 1) + " dibersihkan"); }

  async function simpanTinta(tab, i) {
    try {
      await window.pdfku.doc.tintaTulis({ id: tab.id, page: i, strokes: tab.ink[i] || [] });
      PK.setKotor(tab, true);
      PK.panels && PK.panels.segarkanThumb(tab, i);
    } catch (e) { PK.toast("Gagal menyimpan coretan: " + e.message, "galat"); }
  }

  // render ulang satu halaman (setelah anotasi berubah)
  // mengembalikan janji yang selesai saat gambar halaman baru sudah tampil (paling lama 4 dtk)
  function segarkanHalaman(tab, i) {
    for (const k of [...tab.cache.keys()]) if (k.startsWith(i + "@")) { URL.revokeObjectURL(tab.cache.get(k)); tab.cache.delete(k); }
    const el = tab.el && tab.el[i]; if (!el) return Promise.resolve();
    const tunggu = new Promise(res => { el._tungguRender = res; setTimeout(res, 4000); });
    el.dataset.perluRender = "1"; antrian.add(i); pompa();
    PK.panels && PK.panels.segarkanThumb(tab, i);
    return tunggu;
  }

  window.addEventListener("resize", PK.debounce(() => { const t = PK.tab; if (t && t.zoomMode) ukurUlang(t); }, 120));

  return { pasang, keHalaman, setZoom, zoomLangkah, setZoomMode, setZoomPersen, setMode, putar, setMalam, setAlat, alatSekarang, undo, redo, bersihkanHalaman, bersihkanSemua, gambarTanda, keTanda, ukurUlang, perbaruiStatus, PX_PER_PT, penampil, ukuranTampil, layarKeHalaman, layarKeTampil, halamanKeTampil, tampilKeHalaman, segarkanHalaman };
})();
