// Edit isi PDF: ubah blok teks, pindah/ubah ukuran/hapus/tambah gambar, isi formulir, ratakan.
PK.edit = (() => {
  const api = window.pdfku;
  const $ = PK.$, $$ = PK.$$;
  const V = PK.viewer;
  const penampil = V.penampil;
  const ALAT = new Set(["edit-teks", "edit-objek"]);
  const FONT_CSS = { helvetica: "Helvetica, Arial, sans-serif", times: '"Times New Roman", Times, serif', courier: '"Courier New", Courier, monospace' };
  let g = null;

  function keluarga(font) {
    const p = $("#edit-font").value;
    if (p && p !== "otomatis") return p;
    return (font && font.ganti) || "helvetica";
  }
  // keluarga CSS editor: font Windows yang sama dengan font PDF (mis. "Arial"), lalu pengganti serupa
  function cssFont(font) {
    const ganti = FONT_CSS[keluarga(font)];
    return $("#edit-font").value === "otomatis" && font && font.css ? `"${font.css}", ${ganti}` : ganti;
  }
  // ascent/descent font per 1 px agar garis dasar editor tepat di garis dasar teks PDF
  const metrikCache = new Map();
  function metrik(font) {
    const kunci = cssFont(font) + (font && font.bold ? "b" : "") + (font && font.italic ? "i" : "");
    if (!metrikCache.has(kunci)) {
      const c = document.createElement("canvas").getContext("2d");
      c.font = `${font && font.italic ? "italic " : ""}${font && font.bold ? 700 : 400} 100px ${cssFont(font)}`;
      const m = c.measureText("Hg");
      metrikCache.set(kunci, { a: (m.fontBoundingBoxAscent || 90) / 100, d: (m.fontBoundingBoxDescent || 21) / 100 });
    }
    return metrikCache.get(kunci);
  }
  function kotakTampil(tab, i, rect) {
    const [ax, ay] = V.halamanKeTampil(tab, i, rect[0], rect[1]), [bx, by] = V.halamanKeTampil(tab, i, rect[2], rect[3]);
    const z = tab.zoom;
    return { x: Math.min(ax, bx) * z, y: Math.min(ay, by) * z, w: Math.abs(bx - ax) * z, h: Math.abs(by - ay) * z };
  }

  // ---------- lapisan ----------
  async function muatLapisan(tab, i, paksa) {
    const alat = V.alatSekarang();
    tab.teksBlok = tab.teksBlok || {}; tab.gambar = tab.gambar || {}; tab.form = tab.form || {}; tab.kata = tab.kata || {};
    try {
      if (alat === "edit-teks" && (paksa || !tab.teksBlok[i])) tab.teksBlok[i] = (await PK.op("teksBlok", { id: tab.id, page: i })).blocks;
      if (alat === "edit-objek" && (paksa || !tab.gambar[i])) tab.gambar[i] = (await PK.op("gambarDaftar", { id: tab.id, page: i })).daftar;
      if (alat === "edit-objek" && (paksa || !tab.kata[i])) tab.kata[i] = (await PK.op("teksKata", { id: tab.id, page: i })).lines;
      if (tab.modeFormulir && (paksa || !tab.form[i])) tab.form[i] = (await PK.op("formulirBaca", { id: tab.id, page: i })).daftar;
    } catch (e) { console.error(e); }
    if (PK.tab === tab) gambarLapisan(tab, i);
  }
  function gambarLapisan(tab, i) {
    const el = tab.el && tab.el[i]; if (!el) return;
    const lap = el.querySelector(".edit-lapisan"), fl = el.querySelector(".form-lapisan"); if (!lap) return;
    const alat = V.alatSekarang();
    const editor = lap.querySelector(".editor-teks");
    // editor teks & kotak potong tetap di tempatnya: bila dicabut, fokus ketikan hilang dan klik yang sedang ditekan batal
    for (const c of [...lap.children]) if (!c.matches(".editor-teks, .potong-wadah")) c.remove();
    if (editor && ed && ed.wadah === editor) tataEditor(ed); // zoom berubah saat mengedit: ikut menyesuaikan
    if (alat === "edit-teks") {
      for (const [k, b] of ((tab.teksBlok || {})[i] || []).entries()) {
        if (ed && ed.tab === tab && ed.i === i && ed.blokSet.has(k)) continue; // blok yang sedang diedit: tanpa bingkai
        const r = kotakTampil(tab, i, b.bbox);
        const d = document.createElement("div"); d.className = "blok-teks"; d.dataset.k = k;
        Object.assign(d.style, { left: r.x - 2 + "px", top: r.y - 2 + "px", width: r.w + 4 + "px", height: r.h + 4 + "px" });
        d.title = "Klik untuk mengubah teks langsung";
        lap.insertBefore(d, lap.firstChild);
      }
    } else if (alat === "edit-objek") {
      const buatKotakGambar = (o) => {
        const r = kotakTampil(tab, i, o.bbox);
        const d = document.createElement("div"); d.className = "objek-kotak" + (tab.objekTerpilih && tab.objekTerpilih.page === i && tab.objekTerpilih.idx === o.idx ? " pilih" : ""); d.dataset.idx = o.idx;
        Object.assign(d.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
        d.title = `Gambar ${o.w}×${o.h} px — seret untuk memindah, pegangan untuk mengubah ukuran, Del untuk menghapus`;
        if (d.classList.contains("pilih")) d.innerHTML = ["n", "e", "s", "w", "nw", "ne", "sw", "se"].map(p => `<span class="pegangan ${p}" data-p="${p}"></span>`).join("");
        lap.appendChild(d);
      };
      const gbr = (tab.gambar || {})[i] || [], terpilih = o => tab.objekTerpilih && tab.objekTerpilih.page === i && tab.objekTerpilih.idx === o.idx;
      gbr.filter(o => !o.depan && !terpilih(o)).forEach(buatKotakGambar);
      // kalimat (baris) yang bisa diseret; kata terpilih digambar di dalamnya
      const sel = tab.teksTerpilih && tab.teksTerpilih.page === i ? tab.teksTerpilih : null;
      for (const [l, b] of ((tab.kata || {})[i] || []).entries()) {
        const r = kotakTampil(tab, i, b.bbox);
        const d = document.createElement("div"); d.className = "teks-geser" + (sel && sel.l === l && sel.w == null ? " pilih" : ""); d.dataset.l = l;
        Object.assign(d.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
        d.title = "Seret untuk memindah kalimat ini. Klik sekali lagi pada sebuah kata untuk memindah kata itu saja.";
        lap.appendChild(d);
        if (sel && sel.l === l && sel.w != null && b.kata[sel.w]) {
          const rk = kotakTampil(tab, i, b.kata[sel.w].bbox);
          const k = document.createElement("div"); k.className = "teks-geser kata pilih"; k.dataset.l = l; k.dataset.w = sel.w;
          Object.assign(k.style, { left: rk.x + "px", top: rk.y + "px", width: rk.w + "px", height: rk.h + "px" });
          k.title = "Seret untuk memindah kata ini";
          lap.appendChild(k);
        }
      }
      // gambar yang terlihat di depan teks ada di atas kotak teks, jadi kliknya mengenai gambar, bukan teks di bawahnya
      gbr.filter(o => o.depan && !terpilih(o)).forEach(buatKotakGambar);
      gbr.filter(terpilih).forEach(buatKotakGambar);
      gambarArea(tab, i, lap);
      if (pot && pot.tab === tab && pot.i === i) { lap.querySelectorAll(".objek-kotak.pilih").forEach(k => k.remove()); gambarPotongan(); }
    }
    if (g && g.tab === tab && g.i === i && g.jenis !== "teks") g.kotak = lap.querySelector(`.objek-kotak[data-idx="${g.idx}"]`) || g.kotak; // halaman selesai digambar saat sedang menyeret
    // formulir: kolom yang sudah ada dipakai lagi, bukan dibuat ulang. Dibuat ulang = kolom yang sedang diketik kehilangan fokus & isinya, klik kotak centang batal
    const lama = new Map([...fl.children].map(c => [c._w.ref, c]));
    if (tab.modeFormulir) for (const w of ((tab.form || {})[i] || [])) {
      let el = lama.get(w.ref); lama.delete(w.ref);
      if (el && !perbaruiIsian(tab, i, w, el)) { el.remove(); el = null; }
      if (!el) fl.appendChild(buatIsian(tab, i, w));
    }
    for (const c of lama.values()) c.remove();
  }

  // ---------- edit teks langsung di tempat (seperti Word) ----------
  // Teks asli baris-baris blok ditutup warna latar halaman, lalu tiap baris diganti elemen yang bisa diketik dengan
  // font (font Windows yang sama), ukuran, warna & garis dasar yang sama. Gaya campuran per baris (potongan) dipertahankan.
  // Blok = paragraf satu kolom (dari mesin) dengan kolom [x0,x1], leading & rata. Enter menurunkan baris di bawahnya; bila
  // paragraf memanjang sampai menabrak paragraf di bawahnya (kolom sama), paragraf itu ikut diserap ke editor dan didorong turun.
  let ed = null; // { tab, i, blokSet, asli:[line], awal:[tanda], wadah, baris:[{el, x, y, asal, sumber}], gaya, leading, rata, rataAwal }

  // warna latar di sekitar kotak (piksel tepi terbanyak) dari gambar halaman, untuk menutup teks asli
  function warnaLatar(tab, i, bbox) {
    const el = tab.el[i], img = el && el.querySelector("img");
    if (!img || !img.naturalWidth || !el.clientWidth) return "#fff";
    const s = img.naturalWidth / el.clientWidth, r = kotakTampil(tab, i, bbox);
    const x0 = Math.max(0, Math.floor((r.x - 3) * s)), y0 = Math.max(0, Math.floor((r.y - 3) * s));
    const w = Math.max(2, Math.min(img.naturalWidth - x0, Math.ceil((r.w + 6) * s))), h = Math.max(2, Math.min(img.naturalHeight - y0, Math.ceil((r.h + 6) * s)));
    try {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, x0, y0, w, h, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h).data, hitung = new Map(); let terbaik = null, maks = 0;
      const tepi = Math.max(1, Math.round(2 * s));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (x >= tepi && x < w - tepi && y >= tepi && y < h - tepi) continue;
        const p = (y * w + x) * 4, k = (d[p] >> 3) << 10 | (d[p + 1] >> 3) << 5 | (d[p + 2] >> 3);
        const n = (hitung.get(k) || 0) + 1; hitung.set(k, n);
        if (n > maks) { maks = n; terbaik = [d[p], d[p + 1], d[p + 2]]; }
      }
      return terbaik ? `rgb(${terbaik.join(",")})` : "#fff";
    } catch { return "#fff"; }
  }
  function gayaSpan(span, g, z) {
    Object.assign(span.style, { fontFamily: cssFont(g.font), fontWeight: g.font && g.font.bold ? 700 : 400, fontStyle: g.font && g.font.italic ? "italic" : "normal", fontSize: g.size * z + "px", color: PK.rgbKeCss(g.color || [0, 0, 0]) });
  }
  function indeksGaya(g) {
    const k = ed.gaya.findIndex(x => x.font.nama === g.font.nama && Math.abs(x.size - g.size) < 0.05 && x.color.every((v, n) => Math.abs(v - g.color[n]) < 0.01));
    if (k >= 0) return k; ed.gaya.push({ font: g.font, size: g.size, color: g.color || [0, 0, 0] }); return ed.gaya.length - 1;
  }
  // gaya terbesar di baris menentukan tinggi baris & posisi garis dasar
  function gayaUtama(b) {
    let best = b.gayaDasar;
    for (const s of b.el.querySelectorAll("span[data-g]")) { const g = +s.dataset.g; if (ed.gaya[g].size > ed.gaya[best].size) best = g; }
    return best;
  }
  // perataan baris: pilihan pengguna (tombol Rata) atau yang terdeteksi di paragraf asalnya
  const akhirParagraf = (e, b) => { const n = e.baris.indexOf(b); return !e.baris.slice(n + 1).some(x => x.sumber === b.sumber); };
  function tataEditor(e) {
    const { tab, i } = e, z = tab.zoom;
    for (const t of e.wadah.querySelectorAll(".tutup-teks")) { const r = kotakTampil(tab, i, JSON.parse(t.dataset.bbox)); Object.assign(t.style, { left: r.x - 1 + "px", top: r.y - 1 + "px", width: r.w + 2 + "px", height: r.h + 2 + "px" }); }
    for (const b of e.baris) {
      const g = e.gaya[gayaUtama(b)], m = metrik(g.font), rata = e.rata || b.sumber.rata, [k0, k1] = b.sumber.kolom;
      const [dx, dy] = V.halamanKeTampil(tab, i, rata ? (rata === "tengah" ? (k0 + k1) / 2 : k0) : b.x, b.y);
      Object.assign(b.el.style, { left: dx * z + "px", top: (dy - m.a * g.size) * z + "px", lineHeight: (m.a + m.d) * g.size * z + "px",
        minWidth: rata ? "" : (b.lebar || 0) * z + "px", width: rata === "penuh" ? (k1 - k0) * z + "px" : "",
        transform: rata === "tengah" ? "translateX(-50%)" : "", whiteSpace: rata === "penuh" ? "nowrap" : "",
        textAlign: rata === "penuh" ? "justify" : "", textAlignLast: rata === "penuh" && !akhirParagraf(e, b) ? "justify" : "" });
      gayaSpan(b.el, g, z);
      for (const s of b.el.querySelectorAll("span[data-g]")) gayaSpan(s, e.gaya[+s.dataset.g], z);
    }
    tandaiRata();
  }
  function tandaiRata() {
    const aktif = ed && (ed.rata || ed.rataAwal);
    for (const t of $$("[data-rata]")) t.classList.toggle("aktif", t.dataset.rata === aktif);
  }
  // tombol Rata kiri / Tengah / Rata kanan-kiri: berlaku untuk seluruh paragraf yang sedang diedit
  function aturRata(v) {
    if (!ed) { PK.toast("Pilih alat Edit teks lalu klik teksnya dulu, baru pilih perataan", "perlu", 3000); return; }
    const s = getSelection(), r = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    ed.rata = v; tataEditor(ed);
    if (r) { s.removeAllRanges(); s.addRange(r); }
  }
  // tambahkan baris-baris sebuah paragraf ke editor (tutupan + elemen yang bisa diketik); geser = dorongan ke bawah (pt)
  function serapBlok(k, geser) {
    const blok = ed.tab.teksBlok[ed.i][k];
    ed.blokSet.add(k);
    const sumber = { kolom: blok.kolom, rata: blok.rata, bbox: blok.bbox, bawahDasar: Math.max(...blok.lines.map(l => l.origin[1])) };
    for (const l of blok.lines) {
      // tutupan selalu di bawah semua baris editor (baris yang didorong turun bisa menimpa letak baris asli lain)
      const t = document.createElement("div"); t.className = "tutup-teks"; t.dataset.bbox = JSON.stringify(l.bbox);
      t.style.background = warnaLatar(ed.tab, ed.i, l.bbox);
      ed.wadah.insertBefore(t, ed.wadah.querySelector(".editor-baris"));
      const pot = (l.potongan && l.potongan.length ? l.potongan : [{ teks: l.teks, font: l.font, size: l.size, color: l.color }]).map(p => ({ ...p }));
      // spasi penutup baris tidak ikut ditampilkan
      const akhir = pot[pot.length - 1]; akhir.teks = akhir.teks.replace(/\s+$/, "");
      const b = buatBaris(pot.filter(p => p.teks), indeksGaya({ font: l.font, size: l.size, color: l.color }));
      Object.assign(b, { x: l.origin[0], y: l.origin[1], asal: ed.asli.length, lebar: l.bbox[2] - l.bbox[0], sumber });
      ed.asli.push(l); ed.awal.push(tandaBaris(b));
      b.y += geser;
      ed.baris.push(b); ed.wadah.appendChild(b.el);
    }
  }
  // paragraf di bawah (kolom yang sama) yang tertabrak karena paragraf yang diedit memanjang ikut didorong turun
  function dorongBawah() {
    const blok = ed.tab.teksBlok[ed.i] || [];
    const tumpang = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.3 * Math.min(a[1] - a[0], b[1] - b[0]);
    for (let ulang = true; ulang;) {
      ulang = false;
      for (const [k, bl] of blok.entries()) {
        if (ed.blokSet.has(k)) continue;
        const atas = ed.baris.filter(b => tumpang(b.sumber.kolom, bl.kolom) && b.sumber.bbox[1] < bl.bbox[1]);
        if (!atas.length) continue;
        // pertumbuhan = garis dasar terbawah sekarang − garis dasar terbawah asli paragraf-paragraf di atasnya
        const asliBawah = Math.max(...atas.map(b => b.sumber.bbox[3])), sekarang = Math.max(...atas.map(b => b.y + (b.sumber.bbox[3] - b.sumber.bawahDasar)));
        const tumbuh = sekarang - asliBawah;
        if (tumbuh > 0.5 && sekarang > bl.bbox[1] - 0.5) { serapBlok(k, tumbuh); ulang = true; }
      }
    }
  }
  function buatBaris(potongan, gayaDasar) {
    const el = document.createElement("div");
    el.className = "editor-baris"; el.contentEditable = "plaintext-only"; el.spellcheck = false;
    for (const p of potongan) { const s = document.createElement("span"); s.dataset.g = indeksGaya(p); s.textContent = p.teks; el.appendChild(s); }
    el.addEventListener("keydown", tombolEditor);
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    return { el, gayaDasar };
  }
  function bukaEditorTeks(tab, i, k, cx, cy) {
    if (ed) return;
    if (tab.rot) { PK.toast("Kembalikan putaran tampilan ke 0° (Beranda › Putar) untuk mengedit teks", "perlu", 3500); return; }
    const blok = tab.teksBlok[i][k], lap = tab.el[i].querySelector(".edit-lapisan");
    const wadah = document.createElement("div"); wadah.className = "editor-teks";
    ed = { tab, i, blokSet: new Set(), asli: [], awal: [], wadah, baris: [], gaya: [], rata: null, rataAwal: blok.rata };
    // jarak antarbaris: dari paragrafnya; satu baris = tinggi baris font itu
    const l0 = blok.lines[0], m0 = metrik(l0.font);
    ed.leading = blok.leading || (m0.a + m0.d) * l0.size;
    serapBlok(k, 0);
    lap.appendChild(wadah);
    gambarLapisan(tab, i);
    tataEditor(ed);
    // kursor di titik yang diklik (seperti Word); bila meleset, di akhir baris pertama
    requestAnimationFrame(() => {
      if (!ed || ed.wadah !== wadah) return;
      const r = cx != null && document.caretRangeFromPoint ? document.caretRangeFromPoint(cx, cy) : null;
      const n = r && r.startContainer, elBaris = n && (n.nodeType === 1 ? n : n.parentElement).closest(".editor-baris");
      if (elBaris && wadah.contains(elBaris)) { elBaris.focus({ preventScroll: true }); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
      else {
        // titik klik tepat di luar huruf: baris terdekat secara vertikal, kursor di akhir
        const dekat = cy == null ? ed.baris[0] : ed.baris.reduce((a, b) => { const ra = a.el.getBoundingClientRect(), rb = b.el.getBoundingClientRect(); return Math.abs(rb.top + rb.height / 2 - cy) + (cx < rb.left || cx > rb.right ? 1000 : 0) < Math.abs(ra.top + ra.height / 2 - cy) + (cx < ra.left || cx > ra.right ? 1000 : 0) ? b : a; });
        taruhKursor(dekat.el, "akhir");
      }
    });
  }
  // isi baris sebagai potongan [{teks, g}] (teks tanpa span memakai gaya dasar baris)
  function potonganBaris(b) {
    const hasil = [];
    const tambah = (teks, g) => { if (!teks) return; const a = hasil[hasil.length - 1]; if (a && a.g === g) a.teks += teks; else hasil.push({ teks, g }); };
    const jalan = (node, g) => { for (const n of node.childNodes) { if (n.nodeType === 3) tambah(n.textContent.replace(/\n/g, ""), g); else if (n.nodeType === 1) jalan(n, n.dataset && n.dataset.g != null ? +n.dataset.g : g); } };
    jalan(b.el, b.gayaDasar);
    return hasil;
  }
  function tandaBaris(b) { return JSON.stringify([b.y.toFixed(2), potonganBaris(b)]); }
  function taruhKursor(el, posisi) {
    el.focus({ preventScroll: true });
    const sel = getSelection(), r = document.createRange();
    r.selectNodeContents(el); r.collapse(posisi !== "awal");
    sel.removeAllRanges(); sel.addRange(r);
  }
  function diAwal(el) { const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false; const r = s.getRangeAt(0).cloneRange(); r.setStart(el, 0); return r.toString().length === 0; }
  function diAkhir(el) { const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false; const r = s.getRangeAt(0).cloneRange(); r.setEnd(el, el.childNodes.length); return r.toString().length === 0; }
  function geserBawah(dari, dy) { for (let n = dari; n < ed.baris.length; n++) ed.baris[n].y += dy; }
  function pindahBaris(b, arah) {
    const n = ed.baris.indexOf(b) + arah; if (n < 0 || n >= ed.baris.length) return;
    const s = getSelection(); let x = null;
    if (s.rangeCount) { const rr = s.getRangeAt(0).getClientRects()[0] || s.getRangeAt(0).getBoundingClientRect(); x = rr && rr.left; }
    const tujuan = ed.baris[n].el, kt = tujuan.getBoundingClientRect();
    const r = x != null && document.caretRangeFromPoint ? document.caretRangeFromPoint(Math.min(Math.max(x, kt.left + 1), kt.right - 1), kt.top + kt.height / 2) : null;
    if (r && tujuan.contains(r.startContainer)) { tujuan.focus({ preventScroll: true }); s.removeAllRanges(); s.addRange(r); }
    else taruhKursor(tujuan, arah < 0 ? "akhir" : "awal");
  }
  function tombolEditor(e) {
    e.stopPropagation();
    const b = ed && ed.baris.find(x => x.el === e.currentTarget); if (!b) return;
    const n = ed.baris.indexOf(b);
    if (e.key === "Escape") { e.preventDefault(); tutupEditor(false); return; }
    if (e.key === "Enter" && e.ctrlKey) { e.preventDefault(); tutupEditor(true); return; }
    if (e.key === "Enter") {
      // baris baru: sisa teks setelah kursor pindah ke baris di bawahnya, baris setelahnya turun satu baris
      e.preventDefault();
      const s = getSelection(); if (!s.rangeCount) return;
      const r = s.getRangeAt(0); r.deleteContents(); r.setEnd(b.el, b.el.childNodes.length);
      const isi = r.extractContents();
      const baru = buatBaris([], b.gayaDasar);
      baru.el.appendChild(isi);
      // spasi di awal baris baru (sisa pemisah kata) dibuang
      const awal = document.createTreeWalker(baru.el, NodeFilter.SHOW_TEXT).nextNode();
      if (awal) awal.textContent = awal.textContent.replace(/^\s+/, "");
      geserBawah(n + 1, ed.leading);
      Object.assign(baru, { x: b.x, y: b.y + ed.leading, asal: null, lebar: 0, sumber: b.sumber });
      ed.baris.splice(n + 1, 0, baru); b.el.after(baru.el);
      dorongBawah();
      tataEditor(ed); taruhKursor(baru.el, "awal");
      return;
    }
    if (e.key === "Backspace" && n > 0 && diAwal(b.el)) {
      // gabung ke baris sebelumnya
      e.preventDefault();
      const prev = ed.baris[n - 1]; const pos = prev.el.childNodes.length;
      while (b.el.firstChild) prev.el.appendChild(b.el.firstChild);
      b.el.remove(); ed.baris.splice(n, 1); geserBawah(n, -ed.leading); tataEditor(ed);
      prev.el.focus({ preventScroll: true }); const sel = getSelection(), rr = document.createRange(); rr.setStart(prev.el, pos); rr.collapse(true); sel.removeAllRanges(); sel.addRange(rr);
      return;
    }
    if (e.key === "Delete" && n < ed.baris.length - 1 && diAkhir(b.el)) {
      e.preventDefault();
      const next = ed.baris[n + 1]; const pos = b.el.childNodes.length;
      while (next.el.firstChild) b.el.appendChild(next.el.firstChild);
      next.el.remove(); ed.baris.splice(n + 1, 1); geserBawah(n + 1, -ed.leading); tataEditor(ed);
      const sel = getSelection(), rr = document.createRange(); rr.setStart(b.el, pos); rr.collapse(true); sel.removeAllRanges(); sel.addRange(rr);
      return;
    }
    if (e.key === "ArrowUp") { e.preventDefault(); pindahBaris(b, -1); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); pindahBaris(b, 1); return; }
    // ukuran/gaya mengikuti teks di sekitarnya; tataEditor setelah ketikan agar tinggi baris mengikuti span terbesar
    requestAnimationFrame(() => ed && tataEditor(ed));
  }
  // simpan = true: tulis perubahan ke PDF; false: buang
  async function tutupEditor(simpan) {
    if (!ed) return;
    const e = ed; ed = null;
    const { tab, i } = e;
    const ubahRata = !!e.rata && e.rata !== e.rataAwal; // perataan diganti: semua baris ditulis ulang
    const akhir = e.baris.map(b => ({ b, tanda: tandaBaris(b), pot: potonganBaris(b), akhirPar: akhirParagraf(e, b) }));
    const tetap = new Set(ubahRata ? [] : akhir.filter(a => a.b.asal != null && a.tanda === e.awal[a.b.asal]).map(a => a.b.asal));
    const sama = akhir.length === e.awal.length && tetap.size === e.asli.length;
    if (!simpan || sama) { e.wadah.remove(); gambarLapisan(tab, i); tandaiRata(); return; }
    // baris asli yang berubah/hilang dihapus; baris baru/berubah ditulis ulang. Baris yang tidak berubah tidak disentuh.
    const susut = r => { const h = r[3] - r[1]; return [r[0] - 0.5, r[1] + h * 0.18, r[2] + 0.5, r[3] - h * 0.18]; };
    const hapus = e.asli.map((l, n) => tetap.has(n) ? null : susut(l.bbox)).filter(Boolean);
    const baris = akhir.filter(a => !(a.b.asal != null && tetap.has(a.b.asal))).map(a => {
      const pot = a.pot.map(p => ({ teks: p.teks, font: e.gaya[p.g].font, size: e.gaya[p.g].size, color: e.gaya[p.g].color }));
      const g = e.gaya[a.b.gayaDasar];
      return { teks: pot.map(p => p.teks).join(""), x: a.b.x, y: a.b.y, size: g.size, font: g.font, color: g.color, potongan: pot,
        rata: e.rata || a.b.sumber.rata, kolom: a.b.sumber.kolom, penuh: !a.akhirPar };
    }).filter(b => b.teks.trim());
    tandaiRata();
    sibukEdit = true;
    for (const b of e.baris) b.el.contentEditable = "false";
    try {
      const h = await PK.op("teksGanti", { id: tab.id, page: i, hapus, baris, fontPaksa: $("#edit-font").value });
      delete tab.teksBlok[i]; delete tab.kata[i]; tab.destruktif = true; PK.setKotor(tab, true);
      // tutupan & editor tetap tampil sampai halaman baru selesai digambar, agar tidak berkedip
      await V.segarkanHalaman(tab, i); e.wadah.remove(); await muatLapisan(tab, i, true);
      if (h && h.pengganti && h.pengganti.length) PK.toast(`Font ${h.pengganti.join(", ")} tidak ada di dokumen maupun Windows; dipakai font serupa`, "perlu", 4500);
    } catch (err) { e.wadah.remove(); gambarLapisan(tab, i); PK.toast("Gagal mengubah teks: " + PK.pesan(err), "galat", 4000); }
    finally { sibukEdit = false; }
  }
  let sibukEdit = false, petunjukGeser = false;
  // klik di luar editor = selesai (seperti Word)
  document.addEventListener("pointerdown", (e) => {
    if (!ed || e.target.closest(".editor-baris") || e.target.closest("#edit-font") || e.target.closest("[data-rata]")) return;
    e.pdfkuEditorDitutup = true; // penampil: klik ini tidak membuka blok lain
    tutupEditor(true);
  }, { capture: true });

  // ---------- blok area: garis (termasuk garis tabel), teks & gambar sekaligus ----------
  // Seret dari bagian kosong halaman (atau Shift + seret di mana saja) = blok area. Semua benda di dalamnya terpilih
  // (teks per huruf; garis, bidang & gambar bila setidaknya separuhnya di dalam) lalu bisa diseret, diubah ukurannya
  // lewat pegangan, digeser dengan panah, atau dihapus dengan Del. Garis tipis yang memanjang keluar area dipotong tepat di
  // batas area (sambungan ke garis tegak terdekat), jadi sel tabel lebih bisa dihapus tanpa memotong tabelnya. Klik biasa
  // pada garis = pilih garis itu. tab.areaTerpilih = { page, spec, blok, kotak, bbox, jumlah, n }: spec = { rect } (area) atau
  // { titik, tol } (klik garis); blok = true sesudah dipindah (benda terpilih kini satu kelompok di mesin).
  function kotakArea(tab, i, bbox) { // kotak tampilan minimal 8 px agar garis tipis tetap bisa diraih
    const k = kotakTampil(tab, i, bbox);
    if (k.w < 8) { k.x -= (8 - k.w) / 2; k.w = 8; }
    if (k.h < 8) { k.y -= (8 - k.h) / 2; k.h = 8; }
    return k;
  }
  function ringkasArea(j) {
    const bag = [j.teks && `${j.teks} teks`, j.garis && `${j.garis} garis`, j.gambar && `${j.gambar} gambar`].filter(Boolean);
    return bag.join(", ");
  }
  function gambarArea(tab, i, lap) {
    const a = tab.areaTerpilih; if (!a || a.page !== i) return;
    const r = kotakArea(tab, i, a.bbox);
    const d = document.createElement("div"); d.className = "area-pilih";
    Object.assign(d.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
    // benda-benda terpilih digambar relatif (%) terhadap kotak pilihan, jadi ikut bergerak & membesar saat diseret
    d.innerHTML = a.kotak.map(b => { const k = kotakTampil(tab, i, b); return `<span class="area-benda" style="left:${(k.x - r.x) / r.w * 100}%;top:${(k.y - r.y) / r.h * 100}%;width:${Math.max(0.5, k.w / r.w * 100)}%;height:${Math.max(0.5, k.h / r.h * 100)}%"></span>`; }).join("")
      + ["n", "e", "s", "w", "nw", "ne", "sw", "se"].map(p => `<span class="pegangan ${p}" data-p="${p}"></span>`).join("");
    d.title = `${ringkasArea(a.jumlah)} terpilih — seret untuk memindah, pegangan untuk mengubah ukuran, Del untuk menghapus, Esc untuk melepas`;
    lap.appendChild(d);
  }
  // ubah ukuran kotak pilihan: hanya sisi yang diseret yang berubah (garis tabel setipis 0,5 pt tidak ikut menebal)
  function ukurArea(tab, i, rect0, p, dx, dy, jagaRasio) {
    const [ax, ay] = V.halamanKeTampil(tab, i, rect0[0], rect0[1]), [bx, by] = V.halamanKeTampil(tab, i, rect0[2], rect0[3]);
    let x0 = Math.min(ax, bx), y0 = Math.min(ay, by), x1 = Math.max(ax, bx), y1 = Math.max(ay, by);
    const w0 = x1 - x0, h0 = y1 - y0;
    if (p.includes("w")) x0 = Math.min(x0 + dx, x1 - Math.min(4, w0)); if (p.includes("e")) x1 = Math.max(x1 + dx, x0 + Math.min(4, w0));
    if (p.includes("n")) y0 = Math.min(y0 + dy, y1 - Math.min(4, h0)); if (p.includes("s")) y1 = Math.max(y1 + dy, y0 + Math.min(4, h0));
    if (jagaRasio && w0 > 0.5 && h0 > 0.5) { const h = (x1 - x0) * h0 / w0; if (p.includes("n")) y0 = y1 - h; else y1 = y0 + h; }
    const [px0, py0] = V.tampilKeHalaman(tab, i, x0, y0), [px1, py1] = V.tampilKeHalaman(tab, i, x1, y1);
    return [Math.min(px0, px1), Math.min(py0, py1), Math.max(px0, px1), Math.max(py0, py1)];
  }
  // spec: { rect } = blok area, { titik, tol } = klik satu garis. diam = tanpa pesan bila tidak ada apa-apa (klik biasa)
  async function pilihArea(tab, i, spec, diam) {
    let h;
    try { h = await PK.op("areaPilih", { id: tab.id, page: i, ...spec }); }
    catch (e) { PK.toast("Area tidak bisa dibaca: " + PK.pesan(e), "galat", 4000); return false; }
    if (PK.tab !== tab) return false;
    if (!h.n) { tab.areaTerpilih = null; gambarLapisan(tab, i); if (!diam) PK.toast("Tidak ada garis, teks, atau gambar di area ini", "perlu", 3000); return false; }
    tab.objekTerpilih = null; tab.teksTerpilih = null;
    tab.areaTerpilih = { page: i, spec, blok: false, kotak: h.kotak, bbox: h.bbox, jumlah: h.jumlah, n: h.n };
    gambarLapisan(tab, i);
    return true;
  }
  // ke = kotak tujuan (halaman), hapus = buang semua benda terpilih
  async function ubahArea(tab, i, ke, hapus) {
    const a = tab.areaTerpilih; if (!a || a.page !== i) return;
    try {
      const h = await PK.op("areaUbah", { id: tab.id, page: i, ...(a.spec || {}), blok: a.blok, dari: a.bbox, ke, hapus, label: hapus ? "hapus area" : "pindah area" });
      tab.areaTerpilih = hapus || !h.n ? null : { page: i, spec: null, blok: true, kotak: h.kotak, bbox: h.bbox, jumlah: h.jumlah, n: h.n }; // tetap terpilih agar bisa langsung diatur lagi
      tab.objekTerpilih = null; tab.teksTerpilih = null;
      delete tab.gambar[i]; delete tab.teksBlok[i]; delete tab.kata[i]; tab.destruktif = true; PK.setKotor(tab, true);
      await V.segarkanHalaman(tab, i); await muatLapisan(tab, i, true);
    } catch (e) { tab.areaTerpilih = null; gambarLapisan(tab, i); PK.toast("Gagal mengubah area: " + PK.pesan(e), "galat", 4000); }
  }

  // ---------- objek gambar ----------
  function pilihObjek(tab, i, idx) { tab.objekTerpilih = idx == null ? null : { page: i, idx }; if (idx != null) tab.areaTerpilih = null; gambarLapisan(tab, i); }
  // pilih lagi gambar di posisi tertentu sesudah halaman dimuat ulang (nomor urut gambar bisa berubah)
  function pilihGambarDi(tab, i, rect) {
    const jarak = b => Math.abs(b[0] - rect[0]) + Math.abs(b[1] - rect[1]) + Math.abs(b[2] - rect[2]) + Math.abs(b[3] - rect[3]);
    const o = (tab.gambar[i] || []).reduce((a, b) => !a || jarak(b.bbox) < jarak(a.bbox) ? b : a, null);
    if (o && jarak(o.bbox) < 4) { tab.teksTerpilih = null; pilihObjek(tab, i, o.idx); }
  }
  // lapisan gambar terpilih: "depan" = di atas teks, "belakang" = di bawah teks
  async function lapisGambar(ke) {
    const t = PK.tab, s = t && t.objekTerpilih;
    if (!s) { PK.toast("Klik gambarnya dulu dengan alat Edit gambar, lalu pilih lapisannya", "perlu", 3000); return; }
    if (V.alatSekarang() !== "edit-objek") return;
    if (kb) await simpanPanah(true);
    const i = t.objekTerpilih ? t.objekTerpilih.page : s.page, idx = t.objekTerpilih ? t.objekTerpilih.idx : s.idx;
    try {
      const h = await PK.op("gambarLapis", { id: t.id, page: i, idx, ke, label: ke === "depan" ? "gambar ke depan" : "gambar ke belakang" });
      t.objekTerpilih = null; delete t.gambar[i]; delete t.teksBlok[i]; delete t.kata[i]; t.destruktif = true; PK.setKotor(t, true);
      await V.segarkanHalaman(t, i); await muatLapisan(t, i, true);
      pilihGambarDi(t, i, h.bbox);
    } catch (e) { PK.toast(PK.pesan(e), "galat", 4500); }
  }
  async function ubahObjek(tab, i, idx, rectBaru) {
    try {
      const h = await PK.op("gambarUbah", { id: tab.id, page: i, idx, rectBaru, label: rectBaru ? "pindah gambar" : "hapus gambar" });
      tab.objekTerpilih = null; delete tab.gambar[i]; delete tab.teksBlok[i]; delete tab.kata[i]; tab.destruktif = true;
      V.segarkanHalaman(tab, i); PK.setKotor(tab, true); await muatLapisan(tab, i, true);
      if (rectBaru) pilihGambarDi(tab, i, (h && h.bbox) || rectBaru); // tetap terpilih agar bisa langsung diatur lagi
    } catch (e) { PK.toast("Gagal mengubah gambar: " + e.message, "galat", 4000); }
  }
  // pindahkan kalimat/kata terpilih sejauh (dx, dy) pt: teks asli dihapus lalu ditulis ulang dengan font & gaya aslinya
  async function pindahTeks(tab, i, dx, dy, diam) {
    const sel = tab.teksTerpilih; if (!sel) return;
    const l = tab.kata[i][sel.l];
    let src;
    if (sel.w == null) {
      const pot = (l.potongan || []).map(p => ({ ...p })); if (pot.length) pot[pot.length - 1].teks = pot[pot.length - 1].teks.replace(/\s+$/, "");
      src = { teks: l.teks.trim(), x: l.origin[0], bbox: l.bbox, potongan: pot.filter(p => p.teks) };
    } else src = l.kata[sel.w];
    const b = src.bbox, h = b[3] - b[1];
    // kotak hapus sedikit menyempit agar huruf/spasi tetangga tidak ikut terhapus
    const hapus = [sel.w == null ? [b[0] - 0.5, b[1] + h * 0.18, b[2] + 0.5, b[3] - h * 0.18] : [b[0] + 0.3, b[1] + h * 0.18, b[2] - 0.3, b[3] - h * 0.18]];
    try {
      const hasil = await PK.op("teksGanti", { id: tab.id, page: i, hapus, baris: [{ teks: src.teks, x: src.x + dx, y: l.origin[1] + dy, size: l.size, font: l.font, color: l.color, potongan: src.potongan }], fontPaksa: "otomatis", label: sel.w == null ? "pindah kalimat" : "pindah kata" });
      tab.teksTerpilih = null; delete tab.kata[i]; delete tab.teksBlok[i]; tab.destruktif = true; PK.setKotor(tab, true);
      await V.segarkanHalaman(tab, i); await muatLapisan(tab, i, true);
      if (hasil && hasil.pengganti && hasil.pengganti.length) PK.toast("Sebagian huruf memakai font serupa karena font aslinya tidak tersedia", "perlu", 3500);
    } catch (e) { gambarLapisan(tab, i); PK.toast("Gagal memindah teks: " + PK.pesan(e), "galat", 4000); }
  }
  async function hapusObjekTerpilih() {
    const t = PK.tab;
    if (t && t.areaTerpilih && V.alatSekarang() === "edit-objek") { if (kb) await simpanPanah(true); if (t.areaTerpilih) await ubahArea(t, t.areaTerpilih.page, null, true); return; }
    if (!t || !t.objekTerpilih) { PK.toast("Klik gambarnya dulu dengan alat Edit gambar, atau blok area dengan menyeret dari bagian kosong halaman", "perlu"); return; }
    await ubahObjek(t, t.objekTerpilih.page, t.objekTerpilih.idx, null);
  }
  async function tambahGambar() {
    const t = PK.tab; if (!t) return;
    const f = await api.berkas.pilihGambar("Pilih gambar PNG/JPG untuk ditambahkan"); if (!f) return;
    const img = new Image();
    img.onload = async () => {
      const i = t.current; const p = t.pages[i];
      const lebar = Math.min(200, p.w * 0.6), tinggi = lebar * img.height / img.width;
      const x0 = (p.w - lebar) / 2, y0 = Math.max(20, Math.min(p.h - tinggi - 20, p.h / 2 - tinggi / 2));
      try {
        await PK.op("gambarTambah", { id: t.id, page: i, rect: [x0, y0, x0 + lebar, y0 + tinggi], bytes: f.bytes });
        delete t.gambar[i]; delete t.kata[i]; delete t.teksBlok[i]; V.segarkanHalaman(t, i); PK.setKotor(t, true);
        V.setAlat("edit-objek"); PK.app.pilihTabPita("edit"); await muatLapisan(t, i, true);
        pilihGambarDi(t, i, [x0, y0, x0 + lebar, y0 + tinggi]); // langsung terpilih
        PK.toast("Gambar ditambahkan di depan teks dan sudah terpilih: seret untuk memindah, sudut atau tepinya untuk mengubah ukuran");
      } catch (e) { PK.toast("Gagal menambah gambar: " + e.message, "galat", 4000); }
    };
    img.src = URL.createObjectURL(new Blob([f.bytes], { type: f.mime }));
  }

  // ---------- potong (crop) gambar ----------
  // Kotak potongan digambar di atas gambar terpilih: seret tepi/sudut untuk memotong, seret isinya untuk menggeser kotak.
  // Enter/Terapkan/klik di luar = terapkan, Esc/Batal = batal. r = kotak potongan dalam satuan tampilan (belum di-zoom).
  let pot = null, potSeret = null;
  function mulaiPotong() {
    const t = PK.tab, s = t && t.objekTerpilih;
    if (pot) { selesaiPotong(true); return; }
    if (!s || V.alatSekarang() !== "edit-objek") { PK.toast("Klik gambarnya dulu dengan alat Edit gambar, lalu pilih Potong", "perlu", 3000); return; }
    const o = (t.gambar[s.page] || []).find(x => x.idx === s.idx); if (!o) return;
    if (o.tegak === false) { PK.toast("Gambar ini diputar atau dibalik di dalam PDF, jadi belum bisa dipotong.", "galat", 4000); return; }
    const k = kotakTampil(t, s.page, o.bbox), z = t.zoom, awal = [k.x / z, k.y / z, (k.x + k.w) / z, (k.y + k.h) / z];
    pot = { tab: t, i: s.page, idx: s.idx, bbox: o.bbox, awal, r: awal.slice() };
    gambarLapisan(t, s.page);
  }
  function gambarPotongan() {
    if (!pot) return;
    const { tab, i, r, awal } = pot, z = tab.zoom, lap = tab.el[i].querySelector(".edit-lapisan");
    let w = lap.querySelector(".potong-wadah");
    if (!w) {
      w = document.createElement("div"); w.className = "potong-wadah";
      w.innerHTML = `<div class="potong-gelap" data-s="a"></div><div class="potong-gelap" data-s="b"></div><div class="potong-gelap" data-s="c"></div><div class="potong-gelap" data-s="d"></div>
        <div class="potong-kotak">${["nw", "n", "ne", "e", "se", "s", "sw", "w"].map(p => `<span class="potong-pegangan ${p}" data-p="${p}"></span>`).join("")}</div>
        <div class="potong-aksi"><button type="button" class="tombol" data-potong="batal"><i class="bi bi-x-lg"></i> Batal</button><button type="button" class="tombol utama" data-potong="ok"><i class="bi bi-check-lg"></i> Terapkan</button></div>`;
      w.addEventListener("click", (e) => { const b = e.target.closest("[data-potong]"); if (b) selesaiPotong(b.dataset.potong === "ok"); });
      lap.appendChild(w); // z-index menjaganya tetap paling atas
    }
    const atur = (el, x0, y0, x1, y1) => Object.assign(el.style, { left: x0 * z + "px", top: y0 * z + "px", width: Math.max(0, x1 - x0) * z + "px", height: Math.max(0, y1 - y0) * z + "px" });
    const [a, b, c, d] = awal, g = s => w.querySelector(`[data-s="${s}"]`);
    atur(g("a"), a, b, c, r[1]); atur(g("b"), a, r[3], c, d); atur(g("c"), a, r[1], r[0], r[3]); atur(g("d"), r[2], r[1], c, r[3]);
    atur(w.querySelector(".potong-kotak"), r[0], r[1], r[2], r[3]);
    const aksi = w.querySelector(".potong-aksi");
    // tetap di dalam halaman walau potongannya dekat tepi
    const hal = tab.el[i], lebarAksi = aksi.offsetWidth / 2 || 80;
    Object.assign(aksi.style, { left: Math.max(lebarAksi, Math.min(hal.clientWidth - lebarAksi, (r[0] + r[2]) / 2 * z)) + "px", top: Math.min(hal.clientHeight - (aksi.offsetHeight || 30) - 4, r[3] * z + 10) + "px" });
  }
  async function selesaiPotong(terapkan) {
    if (!pot) return;
    const s = pot; pot = null; potSeret = null;
    if (!s.tab.el[s.i]) return; // halamannya sudah tidak ada
    const w = s.tab.el[s.i].querySelector(".potong-wadah"); if (w) w.remove();
    const [a, b, c, d] = s.awal, R = s.r, ubah = R.some((v, n) => Math.abs(v - s.awal[n]) > 0.25);
    if (!terapkan || !ubah) { gambarLapisan(s.tab, s.i); return; }
    // satuan tampilan -> halaman -> pecahan kotak gambar (tampilan bisa sedang diputar)
    const p0 = V.tampilKeHalaman(s.tab, s.i, R[0], R[1]), p1 = V.tampilKeHalaman(s.tab, s.i, R[2], R[3]), bb = s.bbox, W = bb[2] - bb[0], H = bb[3] - bb[1];
    const x0 = Math.min(p0[0], p1[0]), x1 = Math.max(p0[0], p1[0]), y0 = Math.min(p0[1], p1[1]), y1 = Math.max(p0[1], p1[1]);
    const batas = v => Math.max(0, Math.min(1, v));
    const potong = [batas((x0 - bb[0]) / W), batas((y0 - bb[1]) / H), batas((x1 - bb[0]) / W), batas((y1 - bb[1]) / H)];
    const rectBaru = [bb[0] + potong[0] * W, bb[1] + potong[1] * H, bb[0] + potong[2] * W, bb[1] + potong[3] * H];
    try {
      await PK.op("gambarPotong", { id: s.tab.id, page: s.i, idx: s.idx, potong });
      s.tab.objekTerpilih = null; delete s.tab.gambar[s.i]; delete s.tab.teksBlok[s.i]; delete s.tab.kata[s.i]; s.tab.destruktif = true; PK.setKotor(s.tab, true);
      await V.segarkanHalaman(s.tab, s.i); await muatLapisan(s.tab, s.i, true);
      pilihGambarDi(s.tab, s.i, rectBaru);
    } catch (e) { gambarLapisan(s.tab, s.i); PK.toast(PK.pesan(e), "galat", 4500); }
  }
  // perintah lain saat memotong: batalkan potongan dulu, supaya kotaknya tidak tertinggal di atas dokumen yang sudah berubah (zoom boleh terus)
  function batalPotong() { if (pot) selesaiPotong(false); }
  document.addEventListener("click", (e) => {
    if (!pot) return;
    const b = e.target.closest("[data-aksi]");
    if (b && b.dataset.aksi !== "gambar-potong" && !b.dataset.aksi.startsWith("zoom-")) batalPotong();
  }, { capture: true });
  // tombol keyboard saat memotong (sebelum pintasan aplikasi)
  document.addEventListener("keydown", (e) => {
    if (!pot) return;
    if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); selesaiPotong(true); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); selesaiPotong(false); }
    else if (/^Arrow|^Delete$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); }
  }, { capture: true });
  // klik penampil saat memotong; true = sudah ditangani
  function potongTekan(e) {
    if (e.target.closest(".potong-aksi")) return true; // tombolnya sendiri
    e.stopPropagation(); e.preventDefault();
    const peg = e.target.closest(".potong-pegangan"), kotak = e.target.closest(".potong-kotak");
    if (!peg && !kotak) { selesaiPotong(true); return true; } // klik di luar = terapkan, seperti Word
    const el = pot.tab.el[pot.i];
    try { penampil.setPointerCapture(e.pointerId); } catch {}
    const [x, y] = V.layarKeTampil(pot.tab, pot.i, el, e.clientX, e.clientY);
    potSeret = { pid: e.pointerId, p: peg ? peg.dataset.p : null, x0: x, y0: y, r0: pot.r.slice(), el };
    return true;
  }
  function potongGeser(e) {
    if (!potSeret || !pot || e.pointerId !== potSeret.pid) return false;
    e.stopPropagation();
    const [x, y] = V.layarKeTampil(pot.tab, pot.i, potSeret.el, e.clientX, e.clientY);
    const dx = x - potSeret.x0, dy = y - potSeret.y0, [a, b, c, d] = pot.awal, r = potSeret.r0.slice(), p = potSeret.p, MIN = 8;
    if (!p) { const w = r[2] - r[0], h = r[3] - r[1]; r[0] = Math.max(a, Math.min(c - w, r[0] + dx)); r[1] = Math.max(b, Math.min(d - h, r[1] + dy)); r[2] = r[0] + w; r[3] = r[1] + h; }
    else {
      if (p.includes("w")) r[0] = Math.max(a, Math.min(r[2] - MIN, r[0] + dx));
      if (p.includes("e")) r[2] = Math.min(c, Math.max(r[0] + MIN, r[2] + dx));
      if (p.includes("n")) r[1] = Math.max(b, Math.min(r[3] - MIN, r[1] + dy));
      if (p.includes("s")) r[3] = Math.min(d, Math.max(r[1] + MIN, r[3] + dy));
    }
    pot.r = r; gambarPotongan();
    return true;
  }

  // ---------- terang & kontras gambar ----------
  async function nadaGambar() {
    const t = PK.tab; if (!t) return;
    batalPotong();
    if (kb) await simpanPanah(true);
    let i, idx;
    if (t.objekTerpilih) { i = t.objekTerpilih.page; idx = t.objekTerpilih.idx; }
    else {
      // halaman hasil scan biasanya hanya satu gambar: langsung dipakai tanpa harus dipilih dulu
      i = t.current;
      const d = (await PK.op("gambarDaftar", { id: t.id, page: i })).daftar;
      if (!d.length) { PK.toast("Halaman ini tidak berisi gambar", "perlu", 3000); return; }
      if (d.length > 1) { V.setAlat("edit-objek"); PK.toast("Halaman ini punya beberapa gambar. Klik gambarnya dulu, lalu pilih Terang & kontras", "perlu", 4000); return; }
      idx = d[0].idx;
    }
    let sumber;
    try { sumber = await PK.op("gambarAmbil", { id: t.id, page: i, idx, maks: 1100 }); }
    catch (e) { PK.toast(PK.pesan(e), "galat", 4000); return; }
    if (!sumber.tegak || sumber.topeng) { PK.toast("Gambar ini diputar atau dibalik di dalam PDF, jadi belum bisa diatur terang dan kontrasnya.", "galat", 4500); return; }
    const bmp = await createImageBitmap(new Blob([sumber.bytes], { type: "image/png" }));
    const banyakHal = t.pages.length > 1;
    const v = await PK.atur.form({
      judul: "Terang & kontras gambar", ikon: "bi-circle-half", isi: [
        { jenis: "html", html: `<div class="nada-pratinjau"><canvas id="nada-kanvas"></canvas></div>
          <div class="nada-cepat"><button type="button" class="tombol" data-nada="teks"><i class="bi bi-type-bold"></i> Perjelas tulisan</button><button type="button" class="tombol" data-nada="terang"><i class="bi bi-brightness-high"></i> Lebih terang</button><button type="button" class="tombol" data-nada="asli"><i class="bi bi-arrow-counterclockwise"></i> Kembalikan</button></div>
          <div class="nada-geser"><label>Pertebal hitam <b id="nada-n-hitam">0</b><input type="range" name="hitam" min="0" max="100" value="0" title="Bagian abu-abu gelap, seperti tulisan yang buram, dijadikan hitam"></label>
          <label>Kontras <b id="nada-n-kontras">0</b><input type="range" name="kontras" min="-100" max="100" value="0"></label>
          <label>Terang <b id="nada-n-terang">0</b><input type="range" name="terang" min="-100" max="100" value="0"></label></div>` },
        { jenis: "radio", nama: "cakupan", label: "Terapkan ke", nilai: "ini", opsi: [{ v: "ini", t: "Gambar ini" }, { v: "halaman", t: "Semua gambar di halaman ini" }, ...(banyakHal ? [{ v: "semua", t: "Semua gambar di seluruh dokumen" }] : [])] },
      ],
      validasi: v => (+v.terang || +v.kontras || +v.hitam) ? "" : "Geser salah satu pengaturan dulu.",
      setelahRender: (f) => {
        const c = f.querySelector("#nada-kanvas"), x = c.getContext("2d", { willReadFrequently: true });
        c.width = bmp.width; c.height = bmp.height; x.drawImage(bmp, 0, 0);
        const asli = x.getImageData(0, 0, c.width, c.height), hasil = x.createImageData(c.width, c.height);
        let tunda = 0;
        const gambar = () => {
          tunda = 0;
          const n = k => +f.querySelector(`[name="${k}"]`).value, nada = { terang: n("terang"), kontras: n("kontras"), hitam: n("hitam") }, lut = PK.nadaLut(nada), a = asli.data, b = hasil.data;
          for (const k of ["terang", "kontras", "hitam"]) f.querySelector("#nada-n-" + k).textContent = nada[k];
          for (let p = 0; p < a.length; p += 4) { b[p] = lut[a[p]]; b[p + 1] = lut[a[p + 1]]; b[p + 2] = lut[a[p + 2]]; b[p + 3] = a[p + 3]; }
          x.putImageData(hasil, 0, 0);
        };
        const jadwal = () => { if (!tunda) tunda = requestAnimationFrame(gambar); };
        f.oninput = jadwal;
        const CEPAT = { teks: { hitam: 35, kontras: 20, terang: 10 }, terang: { hitam: 0, kontras: 0, terang: 30 }, asli: { hitam: 0, kontras: 0, terang: 0 } };
        f.querySelectorAll("[data-nada]").forEach(b => b.addEventListener("click", () => { for (const [k, v] of Object.entries(CEPAT[b.dataset.nada])) f.querySelector(`[name="${k}"]`).value = v; jadwal(); }));
      },
    });
    if (bmp.close) bmp.close();
    if (!v) return;
    try {
      const bb = (t.gambar[i] || []).find(o => o.idx === idx);
      const h = await PK.op("gambarNada", { id: t.id, page: i, idx, terang: +v.terang, kontras: +v.kontras, hitam: +v.hitam, cakupan: v.cakupan });
      t.objekTerpilih = null; t.destruktif = true; PK.setKotor(t, true);
      for (const hal of h.halaman) { delete t.gambar[hal]; delete t.teksBlok[hal]; delete t.kata[hal]; V.segarkanHalaman(t, hal); }
      await muatLapisan(t, i, true);
      if (v.cakupan === "ini" && bb && V.alatSekarang() === "edit-objek") pilihGambarDi(t, i, bb.bbox);
      if (h.dilewati) PK.toast(`${h.dilewati} gambar dilewati karena diputar di dalam PDF`, "perlu", 3500);
    } catch (e) { PK.toast(PK.pesan(e), "galat", 4500); }
  }

  // ---------- geser dengan tombol panah (1 pt, Shift = 10 pt) ----------
  // Kotak bergerak langsung; perubahan ditulis ke PDF setelah tombol berhenti ditekan sebentar (satu langkah Urungkan),
  // lalu benda yang sama dipilih lagi agar bisa terus digeser.
  let kb = null, sibukPanah = false;
  const adaPilihan = (t) => !!(t && (t.objekTerpilih || t.teksTerpilih || t.areaTerpilih));
  function kotakTerpilih(tab, i) {
    if (tab.areaTerpilih) return tab.el[i].querySelector(".area-pilih");
    if (tab.objekTerpilih) return tab.el[i].querySelector(`.objek-kotak[data-idx="${tab.objekTerpilih.idx}"]`);
    const s = tab.teksTerpilih;
    return tab.el[i].querySelector(s.w == null ? `.teks-geser[data-l="${s.l}"]:not(.kata)` : ".teks-geser.kata");
  }
  function geserPanah(arahX, arahY) {
    const tab = PK.tab;
    if (!tab || V.alatSekarang() !== "edit-objek" || g || !adaPilihan(tab)) return false;
    if (sibukPanah) return true; // sedang menyimpan geseran sebelumnya: tombol diabaikan sebentar
    if (!kb) {
      const i = (tab.areaTerpilih || tab.objekTerpilih || tab.teksTerpilih).page;
      let rect0;
      if (tab.areaTerpilih) {
        rect0 = tab.areaTerpilih.bbox.slice();
        kb = { tab, i, rect0, dx: 0, dy: 0, area: true };
      } else {
        if (tab.objekTerpilih) { const o = (tab.gambar[i] || []).find(x => x.idx === tab.objekTerpilih.idx); if (!o) return false; rect0 = o.bbox.slice(); }
        else { const s = tab.teksTerpilih, l = (tab.kata[i] || [])[s.l]; if (!l) return false; rect0 = (s.w == null ? l.bbox : l.kata[s.w].bbox).slice(); }
        kb = { tab, i, rect0, dx: 0, dy: 0, gambar: !!tab.objekTerpilih, idx: tab.objekTerpilih && tab.objekTerpilih.idx, kata: tab.teksTerpilih && tab.teksTerpilih.w != null };
      }
    }
    // arah layar -> arah di halaman (tampilan bisa diputar)
    const [x0, y0] = V.tampilKeHalaman(kb.tab, kb.i, 0, 0), [x1, y1] = V.tampilKeHalaman(kb.tab, kb.i, arahX, arahY);
    kb.dx += x1 - x0; kb.dy += y1 - y0;
    const r = [kb.rect0[0] + kb.dx, kb.rect0[1] + kb.dy, kb.rect0[2] + kb.dx, kb.rect0[3] + kb.dy];
    const kotak = kotakTerpilih(kb.tab, kb.i);
    if (kotak) { kotak.classList.add("seret"); const k = kb.area ? kotakArea(kb.tab, kb.i, r) : kotakTampil(kb.tab, kb.i, r); Object.assign(kotak.style, { left: k.x + "px", top: k.y + "px", width: k.w + "px", height: k.h + "px" }); }
    clearTimeout(kb.timer); kb.timer = setTimeout(() => simpanPanah(true), 650);
    return true;
  }
  // pilihLagi = benda yang sama dipilih lagi setelah disimpan
  async function simpanPanah(pilihLagi) {
    const s = kb; kb = null; if (!s) return;
    clearTimeout(s.timer);
    if (Math.abs(s.dx) < 0.01 && Math.abs(s.dy) < 0.01) return;
    const tujuan = [s.rect0[0] + s.dx, s.rect0[1] + s.dy, s.rect0[2] + s.dx, s.rect0[3] + s.dy];
    const jarak = b => Math.abs(b[0] - tujuan[0]) + Math.abs(b[1] - tujuan[1]) + Math.abs(b[2] - tujuan[2]) + Math.abs(b[3] - tujuan[3]);
    sibukPanah = true;
    try {
      if (s.area) {
        await ubahArea(s.tab, s.i, tujuan);
        if (!pilihLagi && s.tab.areaTerpilih) { s.tab.areaTerpilih = null; gambarLapisan(s.tab, s.i); }
      } else if (s.gambar) {
        await ubahObjek(s.tab, s.i, s.idx, tujuan);
        const o = pilihLagi && (s.tab.gambar[s.i] || []).reduce((a, b) => !a || jarak(b.bbox) < jarak(a.bbox) ? b : a, null);
        if (o && jarak(o.bbox) < 4) pilihObjek(s.tab, s.i, o.idx); else if (!pilihLagi) { s.tab.objekTerpilih = null; gambarLapisan(s.tab, s.i); }
      } else {
        await pindahTeks(s.tab, s.i, s.dx, s.dy, true);
        if (pilihLagi) {
          // cari lagi kalimat/kata di posisi barunya
          let terbaik = null;
          for (const [l, b] of (s.tab.kata[s.i] || []).entries()) {
            if (!s.kata && jarak(b.bbox) < 3 && (!terbaik || jarak(b.bbox) < terbaik.d)) terbaik = { d: jarak(b.bbox), l, w: null };
            for (const [w, k] of b.kata.entries()) if (jarak(k.bbox) < 3 && (!terbaik || jarak(k.bbox) < terbaik.d)) terbaik = { d: jarak(k.bbox), l, w: b.kata.length > 1 ? w : null };
          }
          if (terbaik) { s.tab.teksTerpilih = { page: s.i, l: terbaik.l, w: terbaik.w }; gambarLapisan(s.tab, s.i); }
        }
      }
    } finally { sibukPanah = false; }
  }
  // selesaikan edit yang masih berjalan (sebelum Urungkan/Ulangi)
  async function selesaikan() { batalPotong(); if (ed) await tutupEditor(true); if (kb) await simpanPanah(true); }
  // Esc: lepaskan pilihan (geseran panah yang belum tersimpan disimpan dulu)
  function batalPilih() {
    const t = PK.tab; if (!t) return;
    if (kb) simpanPanah(false);
    const hal = new Set([t.objekTerpilih && t.objekTerpilih.page, t.teksTerpilih && t.teksTerpilih.page, t.areaTerpilih && t.areaTerpilih.page].filter(h => h != null));
    t.objekTerpilih = null; t.teksTerpilih = null; t.areaTerpilih = null;
    for (const h of hal) gambarLapisan(t, h);
  }

  // ---------- gestur ----------
  penampil.addEventListener("pointerdown", (e) => {
    const tab = PK.tab; if (!tab) return;
    const alat = V.alatSekarang();
    if (!ALAT.has(alat) || e.button !== 0) return;
    if (e.target.closest("input,textarea,select")) return;
    const el = e.target.closest(".halaman"); if (!el) return;
    const i = +el.dataset.i;
    if (alat === "edit-teks") {
      if (e.target.closest(".editor-baris")) return; // klik di dalam editor: biarkan kursor berpindah
      const blok = e.target.closest(".blok-teks");
      e.stopPropagation();
      if (ed || e.pdfkuEditorDitutup || sibukEdit) return; // klik pertama di luar editor hanya menyelesaikan edit
      if (blok) { e.preventDefault(); bukaEditorTeks(tab, i, +blok.dataset.k, e.clientX, e.clientY); }
      return;
    }
    if (pot) { potongTekan(e); return; }
    if (kb || sibukPanah) { e.stopPropagation(); e.preventDefault(); if (kb) simpanPanah(false); return; } // geseran panah sedang disimpan
    const pegangan = e.target.closest(".pegangan"), kotak = e.target.closest(".objek-kotak"), tk = !pegangan && e.target.closest(".teks-geser");
    const area = e.target.closest(".area-pilih");
    if (g) { if (g.marquee) g.marquee.remove(); gambarLapisan(g.tab, g.i); g = null; return; } // jari kedua: batalkan, biarkan penampil cubit
    const lamaHal = new Set([tab.objekTerpilih && tab.objekTerpilih.page, tab.teksTerpilih && tab.teksTerpilih.page, tab.areaTerpilih && tab.areaTerpilih.page].filter(h => h != null && h !== i));
    // pilihan area: seret isinya = pindah, pegangan = ubah ukuran
    if (area && (pegangan || !e.shiftKey) && tab.areaTerpilih && tab.areaTerpilih.page === i) {
      e.stopPropagation(); e.preventDefault(); try { penampil.setPointerCapture(e.pointerId); } catch {}
      const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY), [tx, ty] = V.layarKeTampil(tab, i, el, e.clientX, e.clientY);
      g = { jenis: pegangan ? "area-ukur" : "area-geser", pid: e.pointerId, tab, i, el, rect0: tab.areaTerpilih.bbox.slice(), x0: x, y0: y, tx0: tx, ty0: ty, p: pegangan && pegangan.dataset.p, kotak: area, gerak: 0, cx: e.clientX, cy: e.clientY };
      return;
    }
    // blok area: seret dari bagian kosong halaman, atau Shift + seret di mana saja (di atas teks/gambar sekalipun).
    // Shift di pegangan tetap berarti ubah ukuran bebas (rasio tidak dijaga).
    if (!pegangan && (e.shiftKey || (!tk && !kotak && !area))) {
      e.stopPropagation(); e.preventDefault(); try { penampil.setPointerCapture(e.pointerId); } catch {}
      const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY);
      g = { jenis: "blok", pid: e.pointerId, tab, i, el, x0: x, y0: y, gerak: 0, cx: e.clientX, cy: e.clientY, lamaHal };
      return;
    }
    if (tk) {
      // klik kalimat = pilih kalimat; klik lagi pada sebuah kata di kalimat terpilih = pilih kata itu saja
      e.stopPropagation(); e.preventDefault(); try { penampil.setPointerCapture(e.pointerId); } catch {}
      const l = +tk.dataset.l, baris = tab.kata[i][l];
      const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY);
      const kena = baris.kata.findIndex(k => x >= k.bbox[0] - 1 && x <= k.bbox[2] + 1);
      const lama = tab.teksTerpilih, samaBaris = lama && lama.page === i && lama.l === l;
      const w = tk.dataset.w != null ? +tk.dataset.w : samaBaris && kena >= 0 ? kena : null;
      tab.objekTerpilih = null; tab.areaTerpilih = null; tab.teksTerpilih = { page: i, l, w };
      gambarLapisan(tab, i); for (const h of lamaHal) gambarLapisan(tab, h);
      const k2 = el.querySelector(w == null ? `.teks-geser[data-l="${l}"]:not(.kata)` : ".teks-geser.kata");
      g = { jenis: "teks", pid: e.pointerId, tab, i, el, rect0: (w == null ? baris.bbox : baris.kata[w].bbox).slice(), x0: x, y0: y, kotak: k2, gerak: 0, cx: e.clientX, cy: e.clientY };
      return;
    }
    if (!kotak) return;
    e.stopPropagation(); try { penampil.setPointerCapture(e.pointerId); } catch {}
    const idx = +kotak.dataset.idx; const o = tab.gambar[i].find(x => x.idx === idx);
    tab.teksTerpilih = null;
    pilihObjek(tab, i, idx); for (const h of lamaHal) gambarLapisan(tab, h);
    const k2 = el.querySelector(`.objek-kotak[data-idx="${idx}"]`);
    const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY);
    const [tx, ty] = V.layarKeTampil(tab, i, el, e.clientX, e.clientY);
    g = { jenis: pegangan ? "ukur" : "geser", pid: e.pointerId, tab, i, el, idx, rect0: o.bbox.slice(), x0: x, y0: y, tx0: tx, ty0: ty, p: pegangan && pegangan.dataset.p, kotak: k2, gerak: 0, cx: e.clientX, cy: e.clientY };
  }, { capture: true });
  penampil.addEventListener("pointermove", (e) => {
    if (potSeret) { potongGeser(e); return; }
    if (!g || e.pointerId !== g.pid) return;
    e.stopPropagation();
    const { tab, i, el } = g;
    // jarak mouse yang sungguhan: tata letak bergeser (halaman selesai digambar, zoom menyesuaikan) sementara mouse diam bukan seretan
    g.gerak += Math.abs(e.clientX - g.cx) + Math.abs(e.clientY - g.cy); g.cx = e.clientX; g.cy = e.clientY;
    if (g.gerak < 3) return;
    let r;
    if (g.jenis === "blok") {
      const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY);
      g.rectBaru = [Math.min(g.x0, x), Math.min(g.y0, y), Math.max(g.x0, x), Math.max(g.y0, y)];
      if (!g.marquee || !g.marquee.isConnected) { g.marquee = document.createElement("div"); g.marquee.className = "area-tarik"; el.querySelector(".edit-lapisan").appendChild(g.marquee); }
      const k = kotakTampil(tab, i, g.rectBaru); Object.assign(g.marquee.style, { left: k.x + "px", top: k.y + "px", width: k.w + "px", height: k.h + "px" });
      return;
    }
    if (g.jenis === "area-geser" || g.jenis === "area-ukur") {
      if (g.jenis === "area-geser") { const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY); const dx = x - g.x0, dy = y - g.y0; r = [g.rect0[0] + dx, g.rect0[1] + dy, g.rect0[2] + dx, g.rect0[3] + dy]; }
      else { const [tx, ty] = V.layarKeTampil(tab, i, el, e.clientX, e.clientY); r = ukurArea(tab, i, g.rect0, g.p, tx - g.tx0, ty - g.ty0, g.p.length === 2 && !e.shiftKey); }
      g.rectBaru = r;
      const kotakIni = g.kotak.isConnected ? g.kotak : (el.querySelector(".area-pilih") || g.kotak); // halaman bisa selesai digambar ulang saat menyeret
      g.kotak = kotakIni; kotakIni.classList.add("seret");
      const k = kotakArea(tab, i, r); Object.assign(kotakIni.style, { left: k.x + "px", top: k.y + "px", width: k.w + "px", height: k.h + "px" });
      return;
    }
    if (g.jenis !== "ukur") { if (g.kotak) g.kotak.classList.add("seret"); const [x, y] = V.layarKeHalaman(tab, i, el, e.clientX, e.clientY); const dx = x - g.x0, dy = y - g.y0; r = [g.rect0[0] + dx, g.rect0[1] + dy, g.rect0[2] + dx, g.rect0[3] + dy]; }
    else { const [tx, ty] = V.layarKeTampil(tab, i, el, e.clientX, e.clientY); r = PK.ubahUkuranRect(tab, i, g.rect0, g.p, tx - g.tx0, ty - g.ty0, g.p.length === 2 && !e.shiftKey); } // sudut = rasio terjaga (Shift = bebas); tepi = satu arah saja
    g.rectBaru = r;
    const k = kotakTampil(tab, i, r); Object.assign(g.kotak.style, { left: k.x + "px", top: k.y + "px", width: k.w + "px", height: k.h + "px" });
  }, { capture: true });
  penampil.addEventListener("pointerup", async (e) => {
    if (potSeret && e.pointerId === potSeret.pid) { potSeret = null; e.stopPropagation(); return; }
    if (!g || e.pointerId !== g.pid) return;
    const s = g; g = null; e.stopPropagation();
    if (s.marquee) s.marquee.remove();
    if (s.jenis === "blok") {
      const r = s.rectBaru, z = s.tab.zoom;
      // klik biasa (tanpa seret) di bagian kosong: kena garis (mis. garis tabel) = pilih garis itu; selain itu lepaskan semua pilihan
      if (s.gerak < 3 || !r || ((r[2] - r[0]) * z < 4 && (r[3] - r[1]) * z < 4)) {
        s.tab.teksTerpilih = null; s.tab.areaTerpilih = null; s.tab.objekTerpilih = null;
        for (const h of s.lamaHal) gambarLapisan(s.tab, h);
        if (!(await pilihArea(s.tab, s.i, { titik: [s.x0, s.y0], tol: 4 / z }, true))) gambarLapisan(s.tab, s.i);
        return;
      }
      s.tab.teksTerpilih = null; s.tab.objekTerpilih = null; s.tab.areaTerpilih = null;
      for (const h of s.lamaHal) gambarLapisan(s.tab, h);
      await pilihArea(s.tab, s.i, { rect: r });
      return;
    }
    if (s.gerak < 3 || !s.rectBaru) { gambarLapisan(s.tab, s.i); return; }
    if (s.jenis === "area-geser" || s.jenis === "area-ukur") { await ubahArea(s.tab, s.i, s.rectBaru); return; }
    if (s.jenis === "teks") { await pindahTeks(s.tab, s.i, s.rectBaru[0] - s.rect0[0], s.rectBaru[1] - s.rect0[1]); return; }
    await ubahObjek(s.tab, s.i, s.idx, s.rectBaru);
  }, { capture: true });
  penampil.addEventListener("pointercancel", (e) => { if (potSeret && e.pointerId === potSeret.pid) potSeret = null; });
  penampil.addEventListener("pointercancel", (e) => { if (g && e.pointerId === g.pid) { if (g.marquee) g.marquee.remove(); gambarLapisan(g.tab, g.i); g = null; } }, { capture: true });

  // ---------- formulir ----------
  function buatIsian(tab, i, w) {
    let el;
    if (w.type === "checkbox" || w.type === "radiobutton") {
      el = document.createElement("input"); el.type = w.type === "checkbox" ? "checkbox" : "radio"; el.checked = !!w.aktif; el.name = `f-${i}-${w.nama}`;
      el.addEventListener("change", () => isi(tab, i, el._w, el.checked));
    } else if (w.type === "combobox" || w.type === "listbox") {
      el = document.createElement("select");
      el.innerHTML = w.opsi.map(o => `<option ${o === w.nilai ? "selected" : ""}>${o.replace(/</g, "&lt;")}</option>`).join("");
      if (w.nilai && !w.opsi.includes(w.nilai)) { const o = document.createElement("option"); o.textContent = w.nilai; o.selected = true; el.prepend(o); }
      el.addEventListener("change", () => isi(tab, i, el._w, el.value));
    } else {
      el = document.createElement(w.multiline ? "textarea" : "input");
      if (!w.multiline) el.type = w.password ? "password" : "text";
      el.value = w.nilai || ""; if (w.maxLen > 0) el.maxLength = w.maxLen;
      el.addEventListener("change", () => isi(tab, i, el._w, el.value));
      el.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") el.blur(); if (e.key === "Enter" && !w.multiline) el.blur(); });
    }
    el.className = "form-isian"; el.disabled = !!w.readOnly; el.title = w.label || w.nama; el._w = w;
    letakIsian(tab, i, w, el);
    return el;
  }
  function letakIsian(tab, i, w, el) {
    const r = kotakTampil(tab, i, w.rect), z = tab.zoom;
    if (el.tagName !== "INPUT" || (el.type !== "checkbox" && el.type !== "radio")) el.style.fontSize = Math.max(9, Math.min(r.h * (el.tagName === "SELECT" ? 0.6 : 0.65), 16 * z)) + "px";
    Object.assign(el.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
  }
  // samakan kolom yang sudah ada dengan data terbaru; yang sedang diketik tidak ditimpa. false = harus dibuat ulang.
  function perbaruiIsian(tab, i, w, el) {
    const sama = (w.type === "checkbox" && el.type === "checkbox") || (w.type === "radiobutton" && el.type === "radio") || ((w.type === "combobox" || w.type === "listbox") && el.tagName === "SELECT") || (!["checkbox", "radiobutton", "combobox", "listbox"].includes(w.type) && el.tagName === (w.multiline ? "TEXTAREA" : "INPUT") && el.type !== "checkbox" && el.type !== "radio");
    if (!sama) return false;
    el._w = w; el.disabled = !!w.readOnly;
    letakIsian(tab, i, w, el);
    if (el.type === "checkbox" || el.type === "radio") el.checked = !!w.aktif;
    else if (el.tagName === "SELECT") { if (el.value !== (w.nilai || "") && document.activeElement !== el) { el.value = w.nilai || ""; if (w.nilai && el.value !== w.nilai) return false; } }
    else if (document.activeElement !== el) el.value = w.nilai || "";
    return true;
  }
  async function isi(tab, i, w, nilai) {
    const lama = { nilai: w.nilai, aktif: w.aktif };
    // dicatat sebelum menunggu mesin: halaman yang selesai digambar di sela-selanya tidak mengembalikan kolom ke isi lama
    if (typeof nilai === "boolean") w.aktif = nilai; else w.nilai = nilai;
    try {
      const h = await PK.op("formulirIsi", { id: tab.id, page: i, ref: w.ref, nilai });
      w.nilai = h.nilai;
      PK.setKotor(tab, true);
      if (w.type === "radiobutton") { tab.form[i] = (await PK.op("formulirBaca", { id: tab.id, page: i })).daftar; gambarLapisan(tab, i); }
      V.segarkanHalaman(tab, i);
    } catch (e) { w.nilai = lama.nilai; w.aktif = lama.aktif; gambarLapisan(tab, i); PK.toast("Gagal mengisi: " + PK.pesan(e), "galat", 4000); }
  }
  // otomatis = dinyalakan saat dokumen berformulir dibuka (alat yang sedang dipakai tidak diganti kecuali alat edit)
  async function toggleFormulir(otomatis) {
    const t = PK.tab; if (!t) return;
    let gantiAlat = false;
    if (!t.modeFormulir) {
      let jumlah = 0; try { jumlah = (await PK.op("formulirAda", { id: t.id })).jumlah; } catch {}
      if (!jumlah) { PK.toast("Dokumen ini tidak punya kolom formulir yang bisa diisi", "perlu"); return; }
      t.modeFormulir = true;
      gantiAlat = otomatis ? ALAT.has(V.alatSekarang()) : V.alatSekarang() !== "tangan";
      PK.toast(`Dokumen berformulir: ${jumlah} kolom. Klik kolom biru untuk mengisi.`, "info", 3500);
    } else { t.modeFormulir = false; t.form = {}; }
    $("#btn-formulir").classList.toggle("aktif", !!t.modeFormulir);
    if (gantiAlat) { V.setAlat("tangan"); return; } // setAlat → setelahAlat memuat lapisan formulir
    for (let i = 0; i < t.pages.length; i++) { if (t.modeFormulir) muatLapisan(t, i); else gambarLapisan(t, i); }
  }
  async function ratakan() {
    const t = PK.tab; if (!t) return;
    const v = await PK.atur.form({ judul: "Ratakan (flatten)", ikon: "bi-layers-half", tombolOk: "Ratakan", isi: [
      { jenis: "radio", nama: "apa", label: "Yang diratakan", nilai: "formulir", opsi: [{ v: "formulir", t: "Kolom formulir saja" }, { v: "semua", t: "Formulir + semua anotasi (komentar, stempel, TTD, coretan)" }] },
      { jenis: "html", html: `<div class="kecil" style="margin:4px 0 8px">Setelah diratakan, isian dan anotasi menjadi bagian tetap halaman dan tidak bisa diubah lagi. Bisa diurungkan dengan Ctrl+Z (Urungkan) selama aplikasi masih terbuka.</div>` },
    ] });
    if (!v) return;
    try {
      const hasil = await PK.op("ratakan", { id: t.id, anotasi: v.apa === "semua", formulir: true });
      t.modeFormulir = false; $("#btn-formulir").classList.remove("aktif"); t.teksBlok = {}; t.gambar = {}; t.kata = {}; t.form = {};
      PK.app.muatUlangTab(t, hasil, []);
      PK.toast(v.apa === "semua" ? "Formulir dan semua anotasi diratakan" : "Formulir diratakan");
    } catch (e) { PK.toast("Gagal meratakan: " + e.message, "galat", 4000); }
  }
  function setelahAlat(alat) {
    if (ed && alat !== "edit-teks") tutupEditor(true); // ganti alat = selesai mengedit
    if (kb) simpanPanah(false);
    if (pot) selesaiPotong(false);
    const t = PK.tab; if (!t || !t.el) return;
    if (alat !== "edit-objek") { t.teksTerpilih = null; t.areaTerpilih = null; }
    else if (!petunjukGeser) { petunjukGeser = true; PK.toast("Seret gambar atau kalimat untuk memindah (atau pilih lalu tekan panah; Shift = 10 pt). Seret dari bagian kosong halaman untuk memblok area: garis, teks, dan gambar di dalamnya terpilih sekaligus. Esc = lepas pilihan.", "info", 6000); }
    if (alat !== "seleksi" && PK.komen && PK.komen.hapusSeleksi) PK.komen.hapusSeleksi(t); // sorotan "Pilih teks" lama dibuang
    for (let i = 0; i < t.pages.length; i++) { if (t.el[i] && t.el[i].classList.contains("siap")) muatLapisan(t, i); }
  }
  function pasang(tab) { if (pot) selesaiPotong(false); if (ed && ed.tab !== tab) tutupEditor(true); if (tab) { tab.teksBlok = {}; tab.gambar = {}; tab.kata = {}; tab.form = tab.form || {}; tab.objekTerpilih = null; tab.teksTerpilih = null; tab.areaTerpilih = null; $("#btn-formulir").classList.toggle("aktif", !!tab.modeFormulir); } }
  $("#edit-font").addEventListener("change", () => PK.simpanPengaturan({ editFont: $("#edit-font").value }));
  for (const t of $$("[data-rata]")) {
    t.addEventListener("mousedown", (e) => e.preventDefault()); // kursor ketik tetap di editor
    t.addEventListener("click", () => aturRata(t.dataset.rata));
  }

  return { ALAT, muatLapisan, gambarLapisan, tambahGambar, hapusObjekTerpilih, toggleFormulir, ratakan, setelahAlat, pasang, bukaEditorTeks, tutupEditor, pilihObjek, geserPanah, adaPilihan, batalPilih, selesaikan, lapisGambar, mulaiPotong, batalPotong, nadaGambar };
})();
