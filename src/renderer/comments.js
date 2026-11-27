// Komentar & markup: typewriter, catatan tempel, highlight/garis bawah/coret, bentuk, stempel, tanda tangan, daftar komentar.
PK.komen = (() => {
  const api = window.pdfku;
  const $ = PK.$, $$ = PK.$$;
  const V = PK.viewer;
  const penampil = V.penampil;
  const ALAT = new Set(["pilih", "seleksi", "typewriter", "catatan", "highlight", "underline", "strikeout", "kotak", "lingkaran", "garis", "panah", "stempel", "ttd"]);
  const JENIS = { highlight: "Highlight", underline: "Underline", strikeout: "StrikeOut", kotak: "Square", lingkaran: "Circle", garis: "Line", panah: "Line" };
  const LABEL = { FreeText: "Typewriter", Text: "Catatan", Highlight: "Highlight", Underline: "Garis bawah", StrikeOut: "Coret", Squiggly: "Bergelombang", Square: "Kotak", Circle: "Lingkaran", Line: "Garis", Stamp: "Stempel", Polygon: "Poligon", PolyLine: "Garis patah", FreeTextCallout: "Callout", Caret: "Sisipan", FileAttachment: "Lampiran" };
  const IKON = { FreeText: "bi-cursor-text", Text: "bi-sticky", Highlight: "bi-highlighter", Underline: "bi-type-underline", StrikeOut: "bi-type-strikethrough", Square: "bi-square", Circle: "bi-circle", Line: "bi-arrow-up-right", Stamp: "bi-patch-check" };
  let stempelDipilih = null, ttdDipilih = null;

  function gaya() {
    const g = PK.pengaturan.komen;
    return { color: PK.hexKeRgb(g.warna), interior: g.isiAktif ? PK.hexKeRgb(g.isi) : null, borderWidth: g.tebal, opacity: g.opasitas, size: g.ukuran };
  }
  function penulis() { return PK.pengaturan.penulis || PK.info.penulis || "Pengguna"; }

  // ---------- lapisan anotasi per halaman ----------
  async function muatLapisan(tab, i, paksa) {
    if (!tab.anot) tab.anot = {};
    if (!paksa && tab.anot[i]) { gambarLapisan(tab, i); return; }
    try { const { daftar } = await PK.op("anotasiBaca", { id: tab.id, page: i }); if (PK.tab === tab) { tab.anot[i] = daftar; gambarLapisan(tab, i); } } catch (e) { console.error(e); }
  }
  function kotakTampil(tab, i, rect) {
    const [ax, ay] = V.halamanKeTampil(tab, i, rect[0], rect[1]), [bx, by] = V.halamanKeTampil(tab, i, rect[2], rect[3]);
    const z = tab.zoom;
    return { x: Math.min(ax, bx) * z, y: Math.min(ay, by) * z, w: Math.abs(bx - ax) * z, h: Math.abs(by - ay) * z };
  }
  function gambarLapisan(tab, i) {
    const el = tab.el && tab.el[i]; if (!el) return;
    const lap = el.querySelector(".anot-lapisan"); if (!lap) return;
    // kotak ketik yang sedang terbuka tetap di tempatnya: bila dicabut lalu dipasang lagi, fokusnya hilang dan ketikan tak masuk
    for (const c of [...lap.children]) if (!c.classList.contains("anot-editor")) c.remove();
    for (const a of (tab.anot && tab.anot[i]) || []) {
      const k = kotakTampil(tab, i, a.rect);
      const d = document.createElement("div");
      d.className = `anot-kotak jenis-${a.type}` + (tab.anotTerpilih && tab.anotTerpilih.ref === a.ref && tab.anotTerpilih.page === i ? " pilih" : "");
      d.dataset.ref = a.ref; d.title = (LABEL[a.type] || a.type) + (a.teks ? ": " + a.teks.slice(0, 80) : "");
      Object.assign(d.style, { left: k.x - 2 + "px", top: k.y - 2 + "px", width: k.w + 4 + "px", height: k.h + 4 + "px" });
      if (d.classList.contains("pilih") && ["FreeText", "Square", "Circle", "Stamp"].includes(a.type)) d.innerHTML = ["nw", "ne", "sw", "se"].map(p => `<span class="pegangan ${p}" data-p="${p}"></span>`).join("");
      lap.appendChild(d);
    }
    if (g && g.kotak && g.tab === tab && g.i === i && g.a) g.kotak = lap.querySelector(`.anot-kotak[data-ref="${g.a.ref}"]`) || g.kotak; // halaman selesai digambar saat sedang menyeret
    if (popupUntuk && popupUntuk.tab === tab && popupUntuk.i === i) posisikanPopup(); // zoom/putar: kotak & garis ikut
  }
  function pilih(tab, page, ref) {
    const lama = tab.anotTerpilih;
    tab.anotTerpilih = ref == null ? null : { page, ref };
    if (lama && lama.page !== page) gambarLapisan(tab, lama.page);
    gambarLapisan(tab, page);
    tampilkanGaya(ref == null ? null : anotDari(tab, page, ref));
    $$(".komen-item").forEach(d => d.classList.toggle("pilih", ref != null && +d.dataset.ref === ref && +d.dataset.page === page));
  }
  function anotDari(tab, page, ref) { return ((tab.anot && tab.anot[page]) || []).find(a => a.ref === ref); }

  async function setelahUbah(tab, i, pilihRef) {
    await muatLapisan(tab, i, true);
    if (pilihRef != null) pilih(tab, i, pilihRef);
    V.segarkanHalaman(tab, i);
    PK.setKotor(tab, true);
    segarkanDaftar();
  }
  async function buat(tab, i, spec) {
    try {
      const { anot } = await PK.op("anotasiBuat", { id: tab.id, page: i, penulis: penulis(), ...spec });
      await setelahUbah(tab, i, anot.ref);
      return anot;
    } catch (e) { PK.toast("Gagal membuat anotasi: " + e.message, "galat", 4000); return null; }
  }
  async function ubah(tab, i, ref, perubahan) {
    try { const { anot } = await PK.op("anotasiUbah", { id: tab.id, page: i, ref, ubah: perubahan }); await setelahUbah(tab, i, ref); return anot; }
    catch (e) { PK.toast("Gagal mengubah anotasi: " + e.message, "galat", 4000); return null; }
  }
  async function hapus(tab, i, ref) {
    try { await PK.op("anotasiHapus", { id: tab.id, page: i, ref }); if (tab.anotTerpilih && tab.anotTerpilih.ref === ref) tab.anotTerpilih = null; tutupPopup(); await setelahUbah(tab, i, null); }
    catch (e) { PK.toast("Gagal menghapus: " + e.message, "galat", 4000); }
  }
  async function hapusTerpilih() {
    const t = PK.tab; if (!t || !t.anotTerpilih) { PK.toast("Pilih komentarnya dulu dengan alat Pilih", "perlu"); return; }
    await hapus(t, t.anotTerpilih.page, t.anotTerpilih.ref);
  }

  // ---------- gestur ----------
  let g = null;
  const lerpRect = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  function pratinjau(el, html) { let p = el.querySelector(".anot-lapisan .anot-pratinjau-wadah"); if (!p) { p = document.createElement("div"); p.className = "anot-pratinjau-wadah"; p.style.cssText = "position:absolute;inset:0;pointer-events:none"; el.querySelector(".anot-lapisan").appendChild(p); } p.innerHTML = html; return p; }
  function hapusPratinjau(el) { const p = el.querySelector(".anot-pratinjau-wadah"); if (p) p.remove(); }

  // ubah ukuran dihitung di ruang tampilan (sudut pegangan = sudut yang terlihat), lalu dipetakan balik ke ruang halaman — benar untuk halaman diputar
  function ubahUkuranRect(tab, i, rect0, p, dx, dy, jagaRasio) {
    const [ax, ay] = V.halamanKeTampil(tab, i, rect0[0], rect0[1]), [bx, by] = V.halamanKeTampil(tab, i, rect0[2], rect0[3]);
    let x0 = Math.min(ax, bx), y0 = Math.min(ay, by), x1 = Math.max(ax, bx), y1 = Math.max(ay, by);
    const rasio = (x1 - x0) / Math.max(1e-6, (y1 - y0));
    if (p.includes("w")) x0 += dx; if (p.includes("e")) x1 += dx; if (p.includes("n")) y0 += dy; if (p.includes("s")) y1 += dy;
    if (x1 - x0 < 8) { if (p.includes("w")) x0 = x1 - 8; else x1 = x0 + 8; } // ukuran terkecil: tepi seberang tetap diam
    if (jagaRasio) { const h = (x1 - x0) / rasio; if (p.includes("n")) y0 = y1 - h; else y1 = y0 + h; }
    if (y1 - y0 < 8) { if (p.includes("n")) y0 = y1 - 8; else y1 = y0 + 8; }
    const [px0, py0] = V.tampilKeHalaman(tab, i, x0, y0), [px1, py1] = V.tampilKeHalaman(tab, i, x1, y1);
    return lerpRect([px0, py0], [px1, py1]);
  }
  PK.ubahUkuranRect = ubahUkuranRect;
  function batalGestur() { if (g) { hapusPratinjau(g.el); try { penampil.releasePointerCapture(g.pid); } catch {} gambarLapisan(g.tab, g.i); g = null; } }

  penampil.addEventListener("pointerdown", (e) => {
    const tab = PK.tab; if (!tab) return;
    const alat = V.alatSekarang();
    // klik ikon catatan dengan alat Tangan: buka detail komentar di pinggir halaman
    if (alat === "tangan" && e.button === 0) {
      const ikon = e.target.closest(".anot-kotak.jenis-Text"), el = e.target.closest(".halaman");
      if (ikon && el) { const i = +el.dataset.i, a = anotDari(tab, i, +ikon.dataset.ref); if (a) { e.stopPropagation(); pilih(tab, i, a.ref); bukaPopup(tab, i, a); } }
      const tw = e.target.closest(".anot-kotak.jenis-FreeText");
      if (tw && el) {
        const i = +el.dataset.i, a = anotDari(tab, i, +tw.dataset.ref);
        if (a && klikGanda(a.ref, e)) { e.stopPropagation(); V.setAlat("pilih"); editorTeks(tab, i, a); }
      }
      return;
    }
    if (!ALAT.has(alat) || e.button !== 0) return;
    if (e.target.closest("input,textarea,select,button")) return; // kolom formulir, tombol, kotak ketik: bukan klik di halaman
    if (g) { batalGestur(); return; } // jari kedua: batalkan gestur, biarkan penampil menangani cubit
    const el = e.target.closest(".halaman"); if (!el) { if (alat === "pilih" && tab.anotTerpilih) { pilih(tab, tab.anotTerpilih.page, null); tutupPopup(); } return; }
    const i = +el.dataset.i;
    const pegangan = e.target.closest(".pegangan"), kotak = e.target.closest(".anot-kotak");
    const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY);
    const [tx, ty] = V.layarKeTampil(tab, i, el, e.clientX, e.clientY);
    if (document.activeElement && document.activeElement.classList.contains("anot-editor")) { e.stopPropagation(); document.activeElement.blur(); return; } // klik di luar kotak ketik = selesai saja, seperti Edit teks

    if (pegangan && kotak) {
      const a = anotDari(tab, i, +kotak.dataset.ref); if (!a) return;
      g = { jenis: "ubahUkuran", pid: e.pointerId, tab, i, el, a, p: pegangan.dataset.p, rect0: a.rect.slice(), x0: x, y0: y, tx0: tx, ty0: ty, kotak };
      e.stopPropagation(); penampil.setPointerCapture(e.pointerId); return;
    }
    if (kotak) {
      const ref = +kotak.dataset.ref; const a = anotDari(tab, i, ref); if (!a) return;
      const sudahTerpilih = !!(tab.anotTerpilih && tab.anotTerpilih.page === i && tab.anotTerpilih.ref === ref);
      pilih(tab, i, ref);
      const kotakBaru = el.querySelector(`.anot-kotak[data-ref="${ref}"]`) || kotak; // gambarLapisan membangun ulang elemen
      if (a.type === "Text") { bukaPopup(tab, i, a, e.clientX, e.clientY); e.stopPropagation(); return; }
      g = { jenis: "geser", pid: e.pointerId, tab, i, el, a, rect0: a.rect.slice(), line0: a.line ? a.line.map(p => p.slice()) : null, x0: x, y0: y, kotak: kotakBaru, gerak: 0, cx: e.clientX, cy: e.clientY, sudahTerpilih, alat };
      e.stopPropagation(); penampil.setPointerCapture(e.pointerId); return;
    }
    if (alat === "pilih") { if (tab.anotTerpilih) { pilih(tab, tab.anotTerpilih.page, null); tutupPopup(); } return; }
    e.stopPropagation();
    penampil.setPointerCapture(e.pointerId);
    if (alat === "seleksi") { hapusSeleksi(tab); g = { jenis: "seleksi", pid: e.pointerId, tab, i, el, x0: x, y0: y, x, y, t: 0 }; return; }
    if (alat === "typewriter") { g = null; buatTypewriter(tab, i, x, y); return; }
    if (alat === "catatan") { g = null; buatCatatan(tab, i, x, y, e.clientX, e.clientY); return; }
    if (alat === "stempel") { g = null; tempelGambar(tab, i, x, y, "stempel"); return; }
    if (alat === "ttd") { g = null; tempelGambar(tab, i, x, y, "ttd"); return; }
    g = { jenis: alat, pid: e.pointerId, tab, i, el, x0: x, y0: y, x, y, t: 0 };
  }, { capture: true });
  // Klik ganda dihitung sendiri: pointer capture membuat event dblclick tidak pernah sampai ke kotak komentar.
  let klikLalu = null;
  function klikGanda(ref, e) {
    const dua = klikLalu && klikLalu.ref === ref && e.timeStamp - klikLalu.t < 500 && Math.abs(e.clientX - klikLalu.x) + Math.abs(e.clientY - klikLalu.y) < 8;
    klikLalu = dua ? null : { ref, t: e.timeStamp, x: e.clientX, y: e.clientY };
    return dua;
  }

  penampil.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.pid) return;
    const { tab, i, el } = g;
    const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY);
    g.x = x; g.y = y;
    e.stopPropagation();
    if (g.jenis === "geser") {
      g.gerak += Math.abs(e.clientX - g.cx) + Math.abs(e.clientY - g.cy); g.cx = e.clientX; g.cy = e.clientY; if (g.gerak < 3) return; // mouse diam bukan seretan
      const dx = x - g.x0, dy = y - g.y0;
      const r = [g.rect0[0] + dx, g.rect0[1] + dy, g.rect0[2] + dx, g.rect0[3] + dy];
      const k = kotakTampil(tab, i, r); Object.assign(g.kotak.style, { left: k.x - 2 + "px", top: k.y - 2 + "px" });
      g.rectBaru = r; return;
    }
    if (g.jenis === "ubahUkuran") {
      const [tx, ty] = V.layarKeTampil(tab, i, el, e.clientX, e.clientY);
      const rr = ubahUkuranRect(tab, i, g.rect0, g.p, tx - g.tx0, ty - g.ty0, g.a.type === "Stamp" && !e.shiftKey);
      const k = kotakTampil(tab, i, rr); Object.assign(g.kotak.style, { left: k.x - 2 + "px", top: k.y - 2 + "px", width: k.w + 4 + "px", height: k.h + 4 + "px" });
      g.rectBaru = rr; return;
    }
    const z = tab.zoom;
    if (g.jenis === "kotak" || g.jenis === "lingkaran") {
      const k = kotakTampil(tab, i, lerpRect([g.x0, g.y0], [x, y]));
      pratinjau(el, `<div class="anot-pratinjau ${g.jenis}" style="left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px;border-color:${PK.pengaturan.komen.warna};border-width:${Math.max(1, PK.pengaturan.komen.tebal * z)}px;${PK.pengaturan.komen.isiAktif ? "background:" + PK.pengaturan.komen.isi : ""}"></div>`);
    } else if (g.jenis === "garis" || g.jenis === "panah") {
      const [ax, ay] = V.halamanKeTampil(tab, i, g.x0, g.y0), [bx, by] = V.halamanKeTampil(tab, i, x, y);
      const w = PK.pengaturan.komen.warna, lw = Math.max(1, PK.pengaturan.komen.tebal * z);
      let ujung = "";
      if (g.jenis === "panah") { const ang = Math.atan2(by - ay, bx - ax), L = 10 * z; ujung = `<path d="M${bx * z - L * Math.cos(ang - 0.45)} ${by * z - L * Math.sin(ang - 0.45)} L${bx * z} ${by * z} L${bx * z - L * Math.cos(ang + 0.45)} ${by * z - L * Math.sin(ang + 0.45)}" fill="none" stroke="${w}" stroke-width="${lw}"/>`; }
      pratinjau(el, `<div class="anot-pratinjau" style="inset:0;border:0"><svg><line x1="${ax * z}" y1="${ay * z}" x2="${bx * z}" y2="${by * z}" stroke="${w}" stroke-width="${lw}"/>${ujung}</svg></div>`);
    } else if (g.jenis === "highlight" || g.jenis === "underline" || g.jenis === "strikeout" || g.jenis === "seleksi") {
      const kini = Date.now(); if (kini - g.t < 45) return; g.t = kini;
      const tok = ++g.tok || (g.tok = 1);
      PK.op("pilihTeks", { id: tab.id, page: i, a: [g.x0, g.y0], b: [x, y] }).then(r => {
        if (!g || g.tok !== tok) return;
        g.quads = r.quads; g.teks = r.teks;
        pratinjau(el, r.quads.map(q => { const k = kotakTampil(tab, i, [Math.min(q[0], q[4]), Math.min(q[1], q[3]), Math.max(q[2], q[6]), Math.max(q[5], q[7])]); return `<div class="anot-pratinjau seleksi" style="left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px"></div>`; }).join(""));
      }).catch(() => {});
    }
  }, { capture: true });

  // ---------- kata di halaman (untuk klik 2x/3x dan saran Pilih teks) ----------
  async function kataHalaman(tab, i) {
    tab._kataSel = tab._kataSel || {};
    if (!tab._kataSel[i]) tab._kataSel[i] = PK.op("teksKata", { id: tab.id, page: i }).then(r => (r.lines || []).filter(l => l.kata && l.kata.length)).catch(() => { delete tab._kataSel[i]; return []; }); // gagal: coba lagi lain kali
    return tab._kataSel[i];
  }
  const kena = (b, x, y, m) => x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m;
  const quadDari = b => [b[0], b[1], b[2], b[1], b[0], b[3], b[2], b[3]];
  // n = 2: satu kata; n = 3: satu kalimat (sampai tanda . ! ?), boleh melewati baris dalam paragraf yang sama
  async function bagianDi(tab, i, x, y, n) {
    const lines = await kataHalaman(tab, i);
    const li = lines.findIndex(l => kena(l.bbox, x, y, 1.5)); if (li < 0) return null;
    const l = lines[li];
    let wi = l.kata.findIndex(k => kena(k.bbox, x, y, 1));
    if (wi < 0) wi = l.kata.reduce((t, k, j) => Math.abs((k.bbox[0] + k.bbox[2]) / 2 - x) < Math.abs((l.kata[t].bbox[0] + l.kata[t].bbox[2]) / 2 - x) ? j : t, 0);
    if (n === 2) { const k = l.kata[wi]; return { quads: [quadDari(k.bbox)], teks: k.teks.trim() }; }
    // baris-baris sepembaca: jarak antarbaris kecil dan tumpang tindih mendatar
    const tinggi = b => b[3] - b[1], dekatBaris = (a, b) => b.bbox[1] - a.bbox[3] < Math.max(tinggi(a.bbox), tinggi(b.bbox)) * 0.9 && b.bbox[1] > a.bbox[1] && Math.min(a.bbox[2], b.bbox[2]) > Math.max(a.bbox[0], b.bbox[0]);
    let awal = li, akhir = li;
    while (awal > 0 && dekatBaris(lines[awal - 1], lines[awal])) awal--;
    while (akhir < lines.length - 1 && dekatBaris(lines[akhir], lines[akhir + 1])) akhir++;
    const kata = [];
    for (let k = awal; k <= akhir; k++) lines[k].kata.forEach((w, j) => kata.push({ w, baris: k, sini: k === li && j === wi }));
    const SINGKAT = /^(dr|drs|dra|ir|prof|no|nomor|dll|dsb|dst|pt|cv|tbk|jl|jln|bpk|hlm|hal|tgl|tsb|yth|kab|kec|kel|st|s\.t|mt|se|sh|sp|spd|skm|h|hj|kh|m|mr|mrs|ms|vs|etc|e\.g|i\.e)\.$/i;
    const akhirKal = t => { t = t.trim(); return /[.!?]["')\]]?$/.test(t) && !SINGKAT.test(t) && !/^\d+(\.\d+)*\.$/.test(t) && !/^[A-Za-z]\.$/.test(t); }; // "Dr.", "No.", "1.", "A." bukan akhir kalimat
    const p = kata.findIndex(o => o.sini);
    let a = p; while (a > 0 && !akhirKal(kata[a - 1].w.teks)) a--;
    let b = p; while (b < kata.length - 1 && !akhirKal(kata[b].w.teks)) b++;
    const pilih = kata.slice(a, b + 1), perBaris = new Map();
    for (const o of pilih) { const bb = perBaris.get(o.baris); perBaris.set(o.baris, bb ? [Math.min(bb[0], o.w.bbox[0]), Math.min(bb[1], o.w.bbox[1]), Math.max(bb[2], o.w.bbox[2]), Math.max(bb[3], o.w.bbox[3])] : o.w.bbox.slice()); }
    return { quads: [...perBaris.values()].map(quadDari), teks: pilih.map(o => o.w.teks.trim()).join(" ") };
  }
  let klikSel = null, tiketSel = 0;
  function hitungKlik(i, e) {
    const lanjut = klikSel && klikSel.i === i && e.timeStamp - klikSel.t < 500 && Math.abs(e.clientX - klikSel.x) + Math.abs(e.clientY - klikSel.y) < 8;
    klikSel = { i, t: e.timeStamp, x: e.clientX, y: e.clientY, n: lanjut ? (klikSel.n % 3) + 1 : 1 };
    return klikSel.n;
  }
  // alat Tangan menekan teks: tawarkan alat Pilih teks (paling sering 20 detik sekali)
  let saranTerakhir = 0, saranTimer = null;
  async function saranPilihTeks(tab, i, x, y) {
    if (Date.now() - saranTerakhir < 20000) return;
    const lines = await kataHalaman(tab, i);
    if (V.alatSekarang() !== "tangan" || !lines.some(l => kena(l.bbox, x, y, 2))) return;
    saranTerakhir = Date.now();
    const s = $("#saran-teks"); s.hidden = false;
    clearTimeout(saranTimer); saranTimer = setTimeout(() => { if (!s.matches(":hover")) s.hidden = true; }, 6000);
  }
  $("#saran-teks-ya").addEventListener("click", () => { $("#saran-teks").hidden = true; V.setAlat("seleksi"); });
  $("#saran-teks-tutup").addEventListener("click", () => { $("#saran-teks").hidden = true; });
  $("#saran-teks").addEventListener("mouseleave", () => { clearTimeout(saranTimer); saranTimer = setTimeout(() => { $("#saran-teks").hidden = true; }, 2500); });

  async function selesai(e) {
    if (!g || e.pointerId !== g.pid) return;
    const s = g; g = null;
    e.stopPropagation();
    const { tab, i, el } = s;
    if (s.jenis === "seleksi") {
      let quads = s.quads, teks = s.teks;
      const diam = Math.abs(s.x - s.x0) + Math.abs(s.y - s.y0) < 2, n = diam ? hitungKlik(i, e) : 1, tiket = ++tiketSel;
      if (n >= 2) { const b = await bagianDi(tab, i, s.x0, s.y0, n); if (b) { quads = b.quads; teks = b.teks; } } // klik 2x = kata, 3x = kalimat
      // dihitung ulang di posisi akhir: hasil terakhir saat menyeret bisa tertinggal bila tombol dilepas cepat
      else { try { const r = await PK.op("pilihTeks", { id: tab.id, page: i, a: [s.x0, s.y0], b: [s.x, s.y] }); quads = r.quads; teks = r.teks; } catch {} }
      if (tiket !== tiketSel) return; // klik berikutnya (2x/3x) sudah lebih dulu selesai: hasil klik ini usang
      hapusPratinjau(el);
      if (!quads || !quads.length) { tab.seleksi = null; return; }
      tab.seleksi = { page: i, teks };
      pratinjau(el, quads.map(q => { const k = kotakTampil(tab, i, [Math.min(q[0], q[4]), Math.min(q[1], q[3]), Math.max(q[2], q[6]), Math.max(q[5], q[7])]); return `<div class="anot-pratinjau seleksi tetap" style="left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px"></div>`; }).join(""));
      return;
    }
    hapusPratinjau(el);
    const st = gaya();
    if (s.jenis === "geser") {
      if (s.gerak < 3 || !s.rectBaru) {
        gambarLapisan(tab, i);
        // klik tanpa menyeret. Teks Typewriter: alat Typewriter langsung mengubah; alat Pilih mengubah pada klik kedua.
        if (s.a.type === "FreeText") { if (s.sudahTerpilih || s.alat === "typewriter") editorTeks(tab, i, s.a); }
        else if (klikGanda(s.a.ref, e)) bukaPopup(tab, i, s.a, e.clientX, e.clientY); // klik ganda: kotak detail komentar
        return;
      }
      const dx = s.rectBaru[0] - s.rect0[0], dy = s.rectBaru[1] - s.rect0[1];
      const perubahan = { rect: s.rectBaru };
      if (s.line0) perubahan.line = s.line0.map(p => [p[0] + dx, p[1] + dy]);
      await ubah(tab, i, s.a.ref, perubahan); return;
    }
    if (s.jenis === "ubahUkuran") { if (s.rectBaru) await ubah(tab, i, s.a.ref, { rect: s.rectBaru }); else gambarLapisan(tab, i); return; }
    const rect = lerpRect([s.x0, s.y0], [s.x, s.y]);
    const kecil = rect[2] - rect[0] < 3 && rect[3] - rect[1] < 3;
    if (s.jenis === "kotak" || s.jenis === "lingkaran") {
      if (kecil) return;
      await buat(tab, i, { jenis: JENIS[s.jenis], rect, color: st.color, interior: st.interior, borderWidth: st.borderWidth, opacity: st.opacity });
    } else if (s.jenis === "garis" || s.jenis === "panah") {
      if (kecil) return;
      await buat(tab, i, { jenis: "Line", line: [[s.x0, s.y0], [s.x, s.y]], color: st.color, borderWidth: st.borderWidth, opacity: st.opacity, panah: s.jenis === "panah" });
    } else if (s.jenis === "highlight" || s.jenis === "underline" || s.jenis === "strikeout") {
      let quads = s.quads, teks = s.teks;
      // posisi akhir mouse dihitung ulang (hasil terakhir saat menyeret bisa tertinggal)
      try { const r = await PK.op("pilihTeks", { id: tab.id, page: i, a: [s.x0, s.y0], b: [s.x, s.y] }); quads = r.quads; teks = r.teks; } catch {}
      if (!quads || !quads.length) { PK.toast("Seret melewati teks yang ingin ditandai", "perlu"); return; }
      const warna = s.jenis === "highlight" && PK.pengaturan.komen.warna === "#e11d48" ? [1, 0.9, 0.2] : st.color;
      await buat(tab, i, { jenis: JENIS[s.jenis], quads, color: warna, opacity: st.opacity, teks: "" });
    }
  }
  penampil.addEventListener("pointerup", selesai, { capture: true });
  function hapusSeleksi(tab) { if (tab && tab.seleksi) { const el = tab.el && tab.el[tab.seleksi.page]; if (el) hapusPratinjau(el); tab.seleksi = null; } }
  async function salinSeleksi() {
    const t = PK.tab; if (!t || !t.seleksi || !t.seleksi.teks) return false;
    try { await navigator.clipboard.writeText(t.seleksi.teks); PK.toast(`Disalin: ${t.seleksi.teks.length} karakter`); } catch { PK.toast("Gagal menyalin ke papan klip", "galat"); }
    return true;
  }
  penampil.addEventListener("pointercancel", (e) => { if (g && e.pointerId === g.pid) batalGestur(); }, { capture: true });

  // ---------- typewriter & editor teks ----------
  // Anotasinya baru dibuat saat selesai mengetik: batal tidak meninggalkan apa pun, dan satu tulisan = satu langkah Urungkan.
  function buatTypewriter(tab, i, x, y) {
    const st = gaya(); const p = tab.pages[i];
    const w = Math.min(Math.max(240, st.size * 12), p.w - x - 4), h = st.size * 1.5;
    editorTeks(tab, i, { baru: true, rect: [x, y, x + Math.max(60, w), y + h], teks: "", size: st.size, color: st.color, opacity: st.opacity });
  }
  // perkiraan tinggi teks dengan lebar tertentu (lipatan baris), untuk membesarkan kotak saat ukuran huruf dinaikkan
  function tinggiTeks(teks, size, lebar) {
    const c = tinggiTeks.c || (tinggiTeks.c = document.createElement("canvas").getContext("2d"));
    c.font = size + "px Helvetica, Arial, sans-serif";
    let baris = 0;
    for (const par of String(teks || "").split("\n")) {
      let n = 1, x = 0;
      for (const kata of par.split(" ")) { const k = c.measureText(kata + " ").width; if (x + k > lebar && x > 0) { n++; x = 0; } x += k; }
      baris += n;
    }
    return baris * size * 1.4;
  }
  let janjiEditor = null;
  // kotak ketik yang masih terbuka disimpan dulu (sebelum Urungkan/Ulangi)
  async function selesaikan() { const ta = document.querySelector(".anot-editor"); if (ta) ta.blur(); if (janjiEditor) await janjiEditor; }
  function editorTeks(tab, i, a) {
    const el = tab.el[i]; const lap = el.querySelector(".anot-lapisan");
    const lama = lap.querySelector(".anot-editor"); if (lama) lama.remove();
    const k = kotakTampil(tab, i, a.rect);
    const ta = document.createElement("textarea");
    ta.className = "anot-editor"; ta.value = a.teks || "";
    const z = tab.zoom;
    Object.assign(ta.style, { left: k.x + "px", top: k.y + "px", width: Math.max(k.w, 60 * z) + "px", height: Math.max(k.h, a.size * 1.4 * z) + "px", fontSize: a.size * z + "px", color: a.color ? PK.rgbKeCss(a.color) : "#000" });
    lap.appendChild(ta);
    const sesuaikan = () => { ta.style.height = "auto"; ta.style.height = Math.max(a.size * 1.4 * z, ta.scrollHeight) + "px"; };
    ta.addEventListener("input", sesuaikan);
    let selesaiSudah = false;
    if (!a.baru && tab.anotTerpilih) pilih(tab, i, null); // bingkai & pegangan tidak menghalangi saat mengetik
    const commit = () => {
      if (selesaiSudah) return; selesaiSudah = true;
      const teks = ta.value.replace(/\s+$/, "");
      const tinggi = ta.scrollHeight / z, rect = [a.rect[0], a.rect[1], a.rect[2], a.rect[1] + Math.max(a.size * 1.4, tinggi)];
      ta.remove();
      janjiEditor = (async () => {
        if (a.baru) { if (teks.trim()) await buat(tab, i, { jenis: "FreeText", rect, teks, size: a.size, color: a.color, opacity: a.opacity }); return; }
        if (!teks.trim()) { await hapus(tab, i, a.ref); return; }
        if (teks === (a.teks || "") && Math.abs(rect[3] - a.rect[3]) < 0.5) { pilih(tab, i, a.ref); return; } // tidak berubah: bukan langkah Urungkan
        await ubah(tab, i, a.ref, { teks, rect });
      })().finally(() => { janjiEditor = null; });
    };
    ta.addEventListener("blur", commit);
    ta.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") { ta.blur(); } });
    ta.addEventListener("pointerdown", (e) => e.stopPropagation());
    setTimeout(() => { ta.focus(); sesuaikan(); }, 0);
  }

  // ---------- catatan tempel & popup ----------
  const popup = $("#komen-popup");
  let popupUntuk = null;
  async function buatCatatan(tab, i, x, y, cx, cy) {
    const st = gaya();
    const a = await buat(tab, i, { jenis: "Text", rect: [x - 10, y - 10, x + 10, y + 10], teks: "", icon: "Comment", color: PK.pengaturan.komen.warna === "#e11d48" ? [1, 0.85, 0.2] : st.color });
    if (a) bukaPopup(tab, i, a, cx, cy, true);
  }
  // kotak detail komentar di pinggir halaman (area abu-abu di luar halaman), dengan garis penunjuk ke lokasi komentar;
  // kartu kuning untuk catatan tempel, tinggi mengikuti isi
  const garis = $("#kp-garis");
  const tampilGaris = (ya) => garis.toggleAttribute("hidden", !ya); // SVG tidak punya properti .hidden
  function bukaPopup(tab, i, a, cx, cy, baru) {
    popupUntuk = { tab, i, ref: a.ref, baru, a };
    popup.classList.toggle("catatan", a.type === "Text");
    garis.classList.toggle("catatan", a.type === "Text");
    $("#kp-judul").innerHTML = `<i class="bi ${IKON[a.type] || "bi-chat"}"></i> ${LABEL[a.type] || a.type}`;
    $("#kp-meta").textContent = [a.penulis, a.tanggal ? new Date(a.tanggal).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : ""].filter(Boolean).join(" · ");
    const ta = $("#kp-teks"); ta.value = a.teks || "";
    popup.hidden = false;
    const sesuaikan = () => { ta.style.height = "auto"; ta.style.height = Math.min(240, Math.max(40, ta.scrollHeight + 2)) + "px"; posisikanPopup(); };
    ta.oninput = sesuaikan; sesuaikan();
    setTimeout(() => ta.focus({ preventScroll: true }), 0);
  }
  function posisikanPopup() {
    if (!popupUntuk || popup.hidden) { tampilGaris(false); return; }
    const { tab, i, ref } = popupUntuk;
    const el = tab.el && tab.el[i];
    if (PK.tab !== tab || !el) { tutupPopup(); return; }
    const a = anotDari(tab, i, ref) || popupUntuk.a;
    const hal = el.getBoundingClientRect(), pv = penampil.getBoundingClientRect();
    const k = kotakTampil(tab, i, a.rect);
    const w = popup.offsetWidth || 260, h = popup.offsetHeight || 160, jarak = 36;
    // utamakan kanan halaman, lalu kiri; bila halaman memenuhi layar, menempel di tepi kanan penampil
    let sisi, x;
    if (pv.right - hal.right >= w + jarak + 10) { sisi = "kanan"; x = hal.right + jarak; }
    else if (hal.left - pv.left >= w + jarak + 10) { sisi = "kiri"; x = hal.left - jarak - w; }
    else { sisi = "tepi"; x = pv.right - w - 16; }
    const ax = hal.left + (sisi === "kiri" ? k.x : k.x + k.w), ay = hal.top + k.y + Math.min(k.h / 2, 12);
    const y = Math.max(pv.top + 8, Math.min(pv.bottom - h - 8, ay - 24));
    popup.style.left = Math.round(x) + "px"; popup.style.top = Math.round(y) + "px";
    // garis penunjuk: dari lokasi komentar mendatar ke tepi halaman, lalu ke sisi kotak
    const tampak = ay >= pv.top && ay <= pv.bottom && ax >= pv.left - 2 && ax <= pv.right + 2;
    tampilGaris(tampak);
    if (!tampak) return;
    const px = sisi === "kiri" ? x + w : x, py = Math.max(y + 14, Math.min(y + h - 14, ay));
    const tepiHal = sisi === "kiri" ? hal.left - 10 : sisi === "kanan" ? hal.right + 10 : px - 14;
    $("#kp-garis-jalur").setAttribute("d", `M${ax},${ay} L${tepiHal},${ay} L${px},${py}`);
    $("#kp-garis-titik").setAttribute("cx", ax); $("#kp-garis-titik").setAttribute("cy", ay);
  }
  penampil.addEventListener("scroll", () => { if (popupUntuk) posisikanPopup(); }, { passive: true });
  window.addEventListener("resize", () => { if (popupUntuk) posisikanPopup(); });
  function tutupPopup() { popup.hidden = true; tampilGaris(false); popupUntuk = null; }
  async function simpanPopup() {
    if (!popupUntuk) return; const { tab, i, ref } = popupUntuk;
    const teks = $("#kp-teks").value;
    tutupPopup();
    await ubah(tab, i, ref, { teks });
  }
  $("#kp-simpan").addEventListener("click", simpanPopup);
  $("#kp-tutup").addEventListener("click", async () => { if (popupUntuk && popupUntuk.baru && !$("#kp-teks").value.trim()) { const { tab, i, ref } = popupUntuk; tutupPopup(); await hapus(tab, i, ref); } else tutupPopup(); });
  $("#kp-hapus").addEventListener("click", async () => { if (!popupUntuk) return; const { tab, i, ref } = popupUntuk; tutupPopup(); await hapus(tab, i, ref); });
  $("#kp-teks").addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") tutupPopup(); if (e.key === "Enter" && e.ctrlKey) simpanPopup(); });

  // ---------- stempel ----------
  const STEMPEL = [
    { teks: "DISETUJUI", warna: "#15803d" }, { teks: "DITOLAK", warna: "#b91c1c" }, { teks: "DITERIMA", warna: "#15803d" },
    { teks: "RAHASIA", warna: "#b91c1c" }, { teks: "TERBATAS", warna: "#c2410c" }, { teks: "DRAF", warna: "#6b7280" },
    { teks: "FINAL", warna: "#1d4ed8" }, { teks: "PERLU REVISI", warna: "#c2410c" }, { teks: "SUDAH DIBAYAR", warna: "#15803d" },
    { teks: "ASLI", warna: "#1d4ed8" }, { teks: "SALINAN", warna: "#6b7280" }, { teks: "SEGERA", warna: "#b91c1c" },
    { teks: "{tanggal}", warna: "#1d4ed8", sub: "" }, { teks: "{penulis}", warna: "#1d4ed8", sub: "{tanggal}" }, { teks: "DITERIMA", warna: "#15803d", sub: "{tanggal}" },
  ];
  function tanggalKini() { return new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }); }
  function isiTokenStempel(s) { return (s || "").replace(/\{tanggal\}/g, tanggalKini()).replace(/\{penulis\}/g, penulis()); }
  function kanvasStempel(def, skala = 1) {
    const teks = isiTokenStempel(def.teks), sub = isiTokenStempel(def.sub || "");
    const c = document.createElement("canvas"); const ctx = c.getContext("2d");
    const fontUtama = `bold ${72 * skala}px "Segoe UI", Arial, sans-serif`, fontSub = `${34 * skala}px "Segoe UI", Arial, sans-serif`;
    ctx.font = fontUtama; const wT = ctx.measureText(teks).width;
    ctx.font = fontSub; const wS = sub ? ctx.measureText(sub).width : 0;
    const pad = 40 * skala, W = Math.ceil(Math.max(wT, wS) + pad * 2), H = Math.ceil((sub ? 150 : 110) * skala + pad);
    c.width = W; c.height = H;
    ctx.strokeStyle = def.warna; ctx.fillStyle = def.warna; ctx.lineWidth = 8 * skala;
    const r = 18 * skala;
    ctx.beginPath(); ctx.roundRect(8 * skala, 8 * skala, W - 16 * skala, H - 16 * skala, r); ctx.stroke();
    ctx.lineWidth = 3 * skala; ctx.beginPath(); ctx.roundRect(22 * skala, 22 * skala, W - 44 * skala, H - 44 * skala, r * 0.7); ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = fontUtama; ctx.fillText(teks, W / 2, sub ? H / 2 - 22 * skala : H / 2);
    if (sub) { ctx.font = fontSub; ctx.fillText(sub, W / 2, H / 2 + 42 * skala); }
    return c;
  }
  function kanvasKePng(c) { return new Promise(res => c.toBlob(b => b.arrayBuffer().then(res), "image/png")); }
  function gambarGaleriStempel() {
    const wadah = $("#stempel-galeri"); wadah.innerHTML = "";
    const semua = [...STEMPEL, ...(PK.pengaturan.stempelKustom || []).map(s => ({ ...s, kustom: true }))];
    semua.forEach((def, k) => {
      const d = document.createElement("div"); d.className = "galeri-item" + (stempelDipilih === k ? " aktif" : "");
      d.appendChild(kanvasStempel(def, 0.5));
      if (def.kustom) { const h = document.createElement("button"); h.className = "hapus"; h.innerHTML = '<i class="bi bi-x"></i>'; h.title = "Hapus stempel ini"; h.onclick = (e) => { e.stopPropagation(); PK.pengaturan.stempelKustom.splice(k - STEMPEL.length, 1); PK.simpanPengaturan({ stempelKustom: PK.pengaturan.stempelKustom }); if (stempelDipilih === k) stempelDipilih = null; else if (stempelDipilih > k) stempelDipilih--; gambarGaleriStempel(); }; d.appendChild(h); }
      d.addEventListener("click", () => { stempelDipilih = k; $("#pop-stempel").hidden = true; V.setAlat("stempel"); PK.toast("Klik di halaman untuk menempel stempel"); });
      wadah.appendChild(d);
    });
  }
  function defStempelDipilih() { const semua = [...STEMPEL, ...(PK.pengaturan.stempelKustom || [])]; return semua[stempelDipilih] || semua[0]; }
  async function stempelKustom() {
    const v = await PK.atur.form({ judul: "Stempel teks sendiri", ikon: "bi-patch-check", tombolOk: "Simpan", isi: [
      { jenis: "teks", nama: "teks", label: "Teks utama", nilai: "", placeholder: "mis. DIPERIKSA" },
      { jenis: "teks", nama: "sub", label: "Baris kedua", nilai: "", placeholder: "boleh kosong; token {tanggal}, {penulis}" },
      { jenis: "warna", nama: "warna", label: "Warna", nilai: "#1d4ed8" },
    ], validasi: v => v.teks.trim() ? "" : "Isi teks utama." });
    if (!v) return;
    PK.pengaturan.stempelKustom = PK.pengaturan.stempelKustom || [];
    PK.pengaturan.stempelKustom.push({ teks: v.teks.trim(), sub: v.sub.trim(), warna: v.warna });
    PK.simpanPengaturan({ stempelKustom: PK.pengaturan.stempelKustom });
    stempelDipilih = STEMPEL.length + PK.pengaturan.stempelKustom.length - 1;
    gambarGaleriStempel();
    $("#pop-stempel").hidden = true; V.setAlat("stempel"); PK.toast("Stempel tersimpan — klik di halaman untuk menempelkannya");
  }

  // ---------- tanda tangan ----------
  function gambarGaleriTtd() {
    const wadah = $("#ttd-galeri"); wadah.innerHTML = "";
    const daftar = PK.pengaturan.ttd || [];
    if (!daftar.length) { wadah.innerHTML = `<div class="kosong" style="grid-column:1/-1">Belum ada tanda tangan tersimpan.</div>`; return; }
    daftar.forEach((s, k) => {
      const d = document.createElement("div"); d.className = "galeri-item" + (ttdDipilih === k ? " aktif" : ""); d.title = s.nama;
      d.innerHTML = `<img src="${s.png}" alt="${s.nama}"><button class="hapus" title="Hapus"><i class="bi bi-x"></i></button>`;
      d.querySelector(".hapus").onclick = (e) => { e.stopPropagation(); daftar.splice(k, 1); PK.simpanPengaturan({ ttd: daftar }); if (ttdDipilih === k) ttdDipilih = null; gambarGaleriTtd(); };
      d.addEventListener("click", () => { ttdDipilih = k; $("#pop-ttd").hidden = true; V.setAlat("ttd"); PK.toast("Klik di halaman untuk menempel tanda tangan"); });
      wadah.appendChild(d);
    });
  }
  const kanvasTtd = $("#ttd-kanvas");
  let ttdGoresan = null, ttdAdaIsi = false;
  function ttdBersih() { const ctx = kanvasTtd.getContext("2d"); ctx.clearRect(0, 0, kanvasTtd.width, kanvasTtd.height); ttdAdaIsi = false; }
  function ttdTitik(e) { const r = kanvasTtd.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * kanvasTtd.width, (e.clientY - r.top) / r.height * kanvasTtd.height, e.pressure || 0.5]; }
  kanvasTtd.addEventListener("pointerdown", (e) => { kanvasTtd.setPointerCapture(e.pointerId); ttdGoresan = [ttdTitik(e)]; });
  kanvasTtd.addEventListener("pointermove", (e) => {
    if (!ttdGoresan) return;
    const ctx = kanvasTtd.getContext("2d");
    const daftar = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of daftar) {
      const p = ttdTitik(ev), q = ttdGoresan[ttdGoresan.length - 1];
      const tebal = +$("#ttd-tebal").value * 2 * (e.pointerType === "pen" ? 0.5 + p[2] : 1);
      ctx.strokeStyle = $("#ttd-warna").value; ctx.lineWidth = tebal; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      ttdGoresan.push(p); ttdAdaIsi = true;
    }
  });
  const ttdSelesai = () => { ttdGoresan = null; };
  kanvasTtd.addEventListener("pointerup", ttdSelesai); kanvasTtd.addEventListener("pointercancel", ttdSelesai);
  $("#ttd-bersih").addEventListener("click", ttdBersih);
  function potongTransparan(c) {
    const ctx = c.getContext("2d"); const { width: w, height: h } = c; const d = ctx.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const pad = 12; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const out = document.createElement("canvas"); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
    out.getContext("2d").drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }
  function ttdBaru() {
    const dlg = $("#dlg-ttd"); ttdBersih(); $("#ttd-nama").value = "";
    $("#ttd-batal").onclick = () => dlg.close();
    dlg.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      if (!ttdAdaIsi) { PK.toast("Gambar tanda tangan dulu", "galat"); return; }
      const c = potongTransparan(kanvasTtd); if (!c) return;
      const nama = $("#ttd-nama").value.trim() || `TTD ${(PK.pengaturan.ttd || []).length + 1}`;
      PK.pengaturan.ttd = PK.pengaturan.ttd || []; PK.pengaturan.ttd.push({ nama, png: c.toDataURL("image/png"), w: c.width, h: c.height });
      PK.simpanPengaturan({ ttd: PK.pengaturan.ttd }); ttdDipilih = PK.pengaturan.ttd.length - 1;
      dlg.close(); gambarGaleriTtd(); siapTempelTtd();
    };
    dlg.showModal();
  }
  async function ttdImpor() {
    const f = await api.berkas.pilihGambar("Pilih gambar tanda tangan (PNG transparan disarankan)"); if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); const skala = Math.min(1, 1200 / img.width); c.width = Math.round(img.width * skala); c.height = Math.round(img.height * skala);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      PK.pengaturan.ttd = PK.pengaturan.ttd || []; PK.pengaturan.ttd.push({ nama: f.nama, png: c.toDataURL("image/png"), w: c.width, h: c.height });
      PK.simpanPengaturan({ ttd: PK.pengaturan.ttd }); ttdDipilih = PK.pengaturan.ttd.length - 1; gambarGaleriTtd(); siapTempelTtd();
    };
    img.src = URL.createObjectURL(new Blob([f.bytes], { type: f.mime }));
  }
  // setelah TTD baru dibuat/diimpor: langsung siap ditempel (tanpa memilih lagi di galeri)
  function siapTempelTtd() { $("#pop-ttd").hidden = true; V.setAlat("ttd"); PK.toast("Klik di tempat tanda tangan pada halaman", "info", 3000); }
  async function tempelGambar(tab, i, x, y, jenis) {
    let png, w, h, teks;
    if (jenis === "stempel") {
      const def = defStempelDipilih(); const c = kanvasStempel(def, 1); png = await kanvasKePng(c); w = c.width; h = c.height; teks = "Stempel: " + isiTokenStempel(def.teks) + (def.sub ? " " + isiTokenStempel(def.sub) : "");
    } else {
      const s = (PK.pengaturan.ttd || [])[ttdDipilih == null ? 0 : ttdDipilih]; if (!s) { PK.toast("Buat tanda tangan dulu", "galat"); bukaGaleri("ttd"); return; }
      try { const bin = atob(String(s.png).split(",")[1] || ""); png = Uint8Array.from(bin, c => c.charCodeAt(0)).buffer; }
      catch { PK.toast("Data tanda tangan rusak; buat ulang", "galat"); return; }
      w = s.w; h = s.h; teks = "Tanda tangan: " + s.nama;
    }
    const p = tab.pages[i];
    const lebar = Math.min(jenis === "stempel" ? 170 : 150, p.w * 0.6), tinggi = lebar * h / w;
    let x0 = Math.max(0, Math.min(p.w - lebar, x - lebar / 2)), y0 = Math.max(0, Math.min(p.h - tinggi, y - tinggi / 2));
    const a = await buat(tab, i, { jenis: "Stamp", rect: [x0, y0, x0 + lebar, y0 + tinggi], png, teks });
    if (a) { V.setAlat("pilih"); PK.toast((jenis === "stempel" ? "Stempel" : "Tanda tangan") + " ditempel — seret untuk memindah, pegangan sudut untuk ubah ukuran", "info", 3200); }
  }
  function bukaGaleri(jenis) {
    const pop = jenis === "stempel" ? $("#pop-stempel") : $("#pop-ttd");
    const lain = jenis === "stempel" ? $("#pop-ttd") : $("#pop-stempel"); lain.hidden = true;
    if (!pop.hidden) { pop.hidden = true; return; }
    if (jenis === "stempel") gambarGaleriStempel(); else gambarGaleriTtd();
    pop.hidden = false;
  }
  $("#stempel-kustom").addEventListener("click", stempelKustom);
  $("#ttd-baru").addEventListener("click", () => { $("#pop-ttd").hidden = true; ttdBaru(); });
  $("#ttd-impor").addEventListener("click", ttdImpor);
  document.addEventListener("click", (e) => { if (e.target.closest("dialog")) return; for (const id of ["pop-stempel", "pop-ttd"]) { const p = $("#" + id); if (!p.hidden && !e.target.closest("#" + id) && !e.target.closest("#btn-stempel") && !e.target.closest("#btn-ttd") && !e.target.closest('[data-aksi="komen-ttd"]')) p.hidden = true; } });

  // ---------- panel daftar komentar ----------
  const komenIsi = $("#komen-daftar");
  const segarkanDaftar = PK.debounce(async () => {
    const tab = PK.tab; if (!tab) { komenIsi.innerHTML = ""; $("#komen-jumlah").textContent = ""; return; }
    let daftar = [];
    try { daftar = (await PK.op("anotasiSemua", { id: tab.id })).daftar; } catch {}
    if (PK.tab !== tab) return;
    $("#komen-jumlah").textContent = `(${daftar.length})`;
    komenIsi.innerHTML = "";
    if (!daftar.length) { komenIsi.innerHTML = `<div class="kosong">Belum ada komentar. Pakai alat di pita Komentar.</div>`; return; }
    let halTerakhir = -1;
    for (const a of daftar) {
      if (a.page !== halTerakhir) { halTerakhir = a.page; const h = document.createElement("div"); h.className = "komen-hal"; h.textContent = "Halaman " + (a.page + 1); komenIsi.appendChild(h); }
      const d = document.createElement("div");
      d.className = "komen-item" + (tab.anotTerpilih && tab.anotTerpilih.ref === a.ref && tab.anotTerpilih.page === a.page ? " pilih" : "");
      d.dataset.ref = a.ref; d.dataset.page = a.page;
      const warna = a.color ? PK.rgbKeCss(a.color) : "var(--aksen)";
      d.innerHTML = `<div class="ki-ikon" style="background:${warna}"><i class="bi ${IKON[a.type] || "bi-chat"}"></i></div><div class="ki-isi"><div class="ki-judul"><b>${LABEL[a.type] || a.type}</b></div><div class="ki-meta">${[a.penulis, a.tanggal ? new Date(a.tanggal).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : ""].filter(Boolean).map(s => String(s).replace(/</g, "&lt;")).join(" · ")}</div>${a.teks ? `<div class="ki-teks">${a.teks.replace(/</g, "&lt;")}</div>` : ""}</div><div class="ki-aksi"><button title="Ubah komentar" data-g="ubah"><i class="bi bi-pencil"></i></button><button title="Hapus" data-g="hapus"><i class="bi bi-trash3"></i></button></div>`;
      d.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-g]");
        if (b && b.dataset.g === "hapus") { hapus(tab, a.page, a.ref); return; }
        V.keHalaman(a.page, true);
        setTimeout(() => { pilih(tab, a.page, a.ref); const t2 = anotDari(tab, a.page, a.ref) || a; if (b && b.dataset.g === "ubah") bukaPopup(tab, a.page, t2, window.innerWidth / 2 - 150, 200); }, 60);
      });
      komenIsi.appendChild(d);
    }
  }, 150);
  $("#komen-segarkan").addEventListener("click", () => segarkanDaftar());

  async function aturPenulis() {
    const v = await PK.atur.form({ judul: "Nama penulis komentar", ikon: "bi-person-badge", tombolOk: "Simpan", isi: [{ jenis: "teks", nama: "nama", label: "Nama", nilai: penulis() }], validasi: v => v.nama.trim() ? "" : "Isi nama." });
    if (v) { PK.simpanPengaturan({ penulis: v.nama.trim() }); PK.toast("Nama penulis: " + v.nama.trim()); }
  }

  // gaya dari pita -> pengaturan + anotasi terpilih
  function gayaBerubah(perubahan) {
    PK.simpanPengaturan({ komen: { ...PK.pengaturan.komen, ...perubahan } });
    const t = PK.tab; if (!t || !t.anotTerpilih || !ALAT.has(V.alatSekarang())) return; // pilihan tersembunyi (alat Tangan dll.) tidak ikut berubah
    const a = anotDari(t, t.anotTerpilih.page, t.anotTerpilih.ref); if (!a || a.type === "Stamp") return;
    const st = gaya(); const u = {};
    if ("warna" in perubahan) u.color = st.color;
    if (("isi" in perubahan || "isiAktif" in perubahan) && (a.type === "Square" || a.type === "Circle")) u.interior = st.interior || null; // null = hapus warna isi
    if ("tebal" in perubahan && ["Square", "Circle", "Line"].includes(a.type)) u.borderWidth = st.borderWidth;
    if ("opasitas" in perubahan) u.opacity = st.opacity;
    if ("ukuran" in perubahan && a.type === "FreeText") {
      u.size = st.size;
      const h = tinggiTeks(a.teks, st.size, a.rect[2] - a.rect[0]); // kotak ikut membesar agar tulisan tidak terpotong
      if (h > a.rect[3] - a.rect[1]) u.rect = [a.rect[0], a.rect[1], a.rect[2], a.rect[1] + h];
    }
    if (Object.keys(u).length) ubah(t, t.anotTerpilih.page, t.anotTerpilih.ref, u);
  }
  // pita menampilkan gaya komentar yang sedang dipilih; tanpa pilihan kembali ke gaya untuk komentar baru
  const keHex = c => "#" + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
  function tampilkanGaya(a) {
    pasangGaya();
    if (!a || a.type === "Stamp") return;
    if (a.color && a.color.length === 3) $("#komen-warna").value = keHex(a.color);
    if (a.opacity != null) $("#komen-opasitas").value = Math.round(a.opacity * 100);
    if (a.type === "FreeText" && a.size) {
      const uk = $("#komen-ukuran"), s = String(Math.round(a.size));
      if (![...uk.options].some(o => o.value === s)) { const o = document.createElement("option"); o.textContent = s; uk.appendChild(o); }
      uk.value = s;
    }
    if (["Square", "Circle", "Line"].includes(a.type) && a.borderWidth) $("#komen-tebal").value = String(a.borderWidth);
  }
  function pasangGaya() {
    const g = PK.pengaturan.komen;
    $("#komen-warna").value = g.warna; $("#komen-isi").value = g.isi; $("#komen-isi-aktif").checked = !!g.isiAktif; $("#komen-tebal").value = g.tebal; $("#komen-ukuran").value = g.ukuran; $("#komen-opasitas").value = Math.round(g.opasitas * 100);
    document.documentElement.style.setProperty("--warna-komen", g.warna);
  }
  // "input" menembak terus saat menyeret di pemilih warna → hanya pratinjau; perubahan nyata saat "change"
  $("#komen-warna").addEventListener("input", e => document.documentElement.style.setProperty("--warna-komen", e.target.value));
  $("#komen-warna").addEventListener("change", e => { gayaBerubah({ warna: e.target.value }); pasangGaya(); });
  $("#komen-isi").addEventListener("change", e => { gayaBerubah({ isi: e.target.value, isiAktif: true }); pasangGaya(); });
  $("#komen-isi-aktif").addEventListener("change", e => gayaBerubah({ isiAktif: e.target.checked }));
  $("#komen-tebal").addEventListener("change", e => gayaBerubah({ tebal: +e.target.value }));
  $("#komen-ukuran").addEventListener("change", e => gayaBerubah({ ukuran: +e.target.value }));
  $("#komen-opasitas").addEventListener("change", e => gayaBerubah({ opasitas: +e.target.value / 100 }));

  function pasang(tab) { tutupPopup(); if (tab) { tab.anot = tab.anot || {}; } segarkanDaftar(); }

  return { ALAT, saranPilihTeks, selesaikan, pasang, muatLapisan, gambarLapisan, pilih, buat, ubah, hapus, hapusTerpilih, bukaGaleri, pasangGaya, aturPenulis, segarkanDaftar, kanvasStempel, kanvasKePng, STEMPEL, tempelGambar, salinSeleksi, hapusSeleksi, setStempel: (k) => { stempelDipilih = k; } };
})();
