// Atur halaman: sisip/hapus/ekstrak/pisah/ganti/duplikat/tukar/balik/putar/gabung + nomor halaman, header-footer, watermark.
PK.atur = (() => {
  const api = window.pdfku;
  const $ = PK.$, $$ = PK.$$;

  // ---------- rentang halaman ("1-3, 5, 8-") ----------
  function parseRentang(str, n) {
    str = (str || "").trim().toLowerCase().replace(/\s*-\s*/g, "-");
    if (!str || str === "semua") return [...Array(n).keys()];
    const hasil = new Set();
    for (let bagian of str.split(/[,\s]+/)) {
      if (!bagian) continue;
      if (bagian === "ganjil") { for (let i = 0; i < n; i += 2) hasil.add(i); continue; }
      if (bagian === "genap") { for (let i = 1; i < n; i += 2) hasil.add(i); continue; }
      const m = /^(\d+)?(?:-(\d+)?)?$/.exec(bagian);
      if (!m || (m[1] == null && m[2] == null)) return null;
      let a = m[1] != null ? +m[1] : 1, b = bagian.includes("-") ? (m[2] != null ? +m[2] : n) : a;
      if (a < 1 || b < 1 || a > n || b > n) return null;
      if (a > b) [a, b] = [b, a];
      for (let i = a; i <= b; i++) hasil.add(i - 1);
    }
    return [...hasil].sort((x, y) => x - y);
  }
  function formatRentang(indices) {
    const s = [...indices].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < s.length;) {
      let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
      out.push(j > i + 1 ? `${s[i] + 1}-${s[j] + 1}` : j === i + 1 ? `${s[i] + 1}, ${s[j] + 1}` : `${s[i] + 1}`);
      i = j + 1;
    }
    return out.join(", ");
  }

  // ---------- dialog formulir umum ----------
  const POSISI = [["kiri-atas", "tengah-atas", "kanan-atas"], ["kiri-tengah", "tengah", "kanan-tengah"], ["kiri-bawah", "tengah-bawah", "kanan-bawah"]];
  function aman(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  function form({ judul, ikon = "bi-gear", isi, tombolOk = "Terapkan", bahaya = false, validasi, setelahRender }) {
    return new Promise(res => {
      const dlg = $("#dlg-form"), f = $("#dlg-form-isi");
      let html = `<h3><i class="bi ${ikon}"></i> ${aman(judul)}</h3>`;
      for (const b of isi) {
        if (b.jenis === "html") { html += b.html; continue; }
        html += `<div class="f-baris" data-nama="${b.nama}"><label>${aman(b.label || "")}</label><div>`;
        switch (b.jenis) {
          case "teks": html += `<input type="text" name="${b.nama}" value="${aman(b.nilai)}" placeholder="${aman(b.placeholder || "")}" autocomplete="off">`; break;
          case "angka": html += `<input type="number" name="${b.nama}" value="${aman(b.nilai)}" min="${b.min ?? ""}" max="${b.max ?? ""}" step="${b.step ?? 1}">`; break;
          case "pilih": html += `<select name="${b.nama}">${b.opsi.map(o => `<option value="${aman(o.v)}" ${o.v == b.nilai ? "selected" : ""}>${aman(o.t)}</option>`).join("")}</select>`; break;
          case "radio": html += `<div class="f-radio">${b.opsi.map(o => `<label><input type="radio" name="${b.nama}" value="${aman(o.v)}" ${o.v == b.nilai ? "checked" : ""}> ${aman(o.t)}</label>`).join("")}</div>`; break;
          case "cek": html += `<div class="f-cek"><label><input type="checkbox" name="${b.nama}" ${b.nilai ? "checked" : ""}> ${aman(b.teks || "")}</label></div>`; break;
          case "warna": html += `<input type="color" name="${b.nama}" value="${aman(b.nilai || "#000000")}">`; break;
          case "posisi": html += `<div class="f-posisi" data-nama="${b.nama}" data-nilai="${aman(b.nilai)}">${POSISI.flat().map(p => `<button type="button" data-p="${p}" class="${p === b.nilai ? "aktif" : ""}" title="${p}"></button>`).join("")}</div>`; break;
          case "inline": html += `<div class="f-inline">${b.html}</div>`; break;
        }
        if (b.ket) html += `<div class="f-ket">${b.ket}</div>`;
        html += `</div></div>`;
      }
      html += `<div class="f-galat" id="f-galat"></div><div class="dlg-aksi"><button value="batal" class="tombol" type="button" id="f-batal">Batal</button><button value="ok" class="tombol ${bahaya ? "bahaya" : "utama"}" type="submit">${aman(tombolOk)}</button></div>`;
      f.innerHTML = html; f.onchange = null; f.oninput = null;
      $$(".f-posisi button", f).forEach(b => b.addEventListener("click", () => { const g = b.parentElement; g.dataset.nilai = b.dataset.p; $$("button", g).forEach(x => x.classList.toggle("aktif", x === b)); }));
      const baca = () => {
        const v = {};
        for (const el of f.elements) {
          if (!el.name) continue;
          if (el.type === "radio") { if (el.checked) v[el.name] = el.value; }
          else if (el.type === "checkbox") v[el.name] = el.checked;
          else if (el.type === "number") v[el.name] = +el.value;
          else v[el.name] = el.value;
        }
        $$(".f-posisi", f).forEach(g => v[g.dataset.nama] = g.dataset.nilai);
        return v;
      };
      let selesai = false;
      f.onsubmit = (e) => {
        e.preventDefault();
        const v = baca();
        const galat = validasi ? validasi(v, f) : "";
        if (galat) { $("#f-galat", f).textContent = galat; return; }
        selesai = true; dlg.close(); res(v);
      };
      $("#f-batal", f).onclick = () => { dlg.close(); };
      dlg.onclose = () => { if (!selesai) res(null); };
      if (setelahRender) setelahRender(f, baca);
      dlg.showModal();
      const pertama = f.querySelector("input[type=text],input[type=number],select"); if (pertama) pertama.focus();
    });
  }

  // ---------- util ----------
  function tabAktif() { const t = PK.tab; if (!t) PK.toast("Buka dokumen dulu", "perlu"); return t; }
  function pilihanAtauSekarang(t) { const p = PK.panels.pilihan(); return p.length ? p : [t.current]; }
  function namaDasar(t) { return (t.nama || "dokumen.pdf").replace(/\.pdf$/i, ""); }
  function dirDari(p) { const k = Math.max(p.lastIndexOf("\\"), p.lastIndexOf("/")); return k >= 0 ? p.slice(0, k + 1) : ""; }
  async function jalankan(t, cmd, args, pilihBaru, pesan) {
    try {
      const hasil = await PK.op(cmd, { id: t.id, ...args });
      PK.app.muatUlangTab(t, hasil, pilihBaru);
      if (pesan) PK.toast(pesan);
      return hasil;
    } catch (e) { PK.toast("Gagal: " + e.message, "galat", 4000); return null; }
  }
  const fRentang = (nama, label, nilai, n, ket) => ({ jenis: "teks", nama, label: label === "Halaman" ? "Halaman mana" : label, nilai, placeholder: `mis. 1-3, 5, 8-${n}`, ket: ket || `Nomor halaman 1–${n}; boleh "semua", "ganjil", "genap"` });
  function opsiDokumenLain(t) { return PK.tabs.filter(x => x !== t).map(x => ({ v: String(x.id), t: `${x.nama} (${x.pages.length} hal.)` })); }

  // ---------- sisip ----------
  async function sisip() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const lain = opsiDokumenLain(t);
    let berkasDipilih = "";
    const v = await form({
      judul: "Sisip halaman", ikon: "bi-file-earmark-plus", tombolOk: "Sisipkan",
      isi: [
        { jenis: "radio", nama: "sumber", label: "Sumber", nilai: "berkas", opsi: [{ v: "berkas", t: "Berkas PDF lain" }, { v: "terbuka", t: "Dokumen terbuka" }, { v: "ini", t: "Dokumen ini (salinan)" }, { v: "kosong", t: "Halaman kosong" }] },
        { jenis: "inline", nama: "berkas", label: "Berkas", html: `<input type="text" name="berkasNama" readonly placeholder="belum dipilih"><button type="button" class="tombol" id="f-pilih-berkas">Pilih…</button>` },
        { jenis: "pilih", nama: "dokLain", label: "Dokumen terbuka", nilai: lain[0] ? lain[0].v : "", opsi: lain.length ? lain : [{ v: "", t: "(tidak ada dokumen lain)" }] },
        fRentang("rentangSumber", "Halaman sumber", "semua", 9999, "Kosongkan atau \"semua\" untuk seluruh halaman"),
        { jenis: "radio", nama: "posisi", label: "Posisi", nilai: "sesudah", opsi: [{ v: "sebelum", t: "Sebelum halaman" }, { v: "sesudah", t: "Sesudah halaman" }] },
        { jenis: "angka", nama: "hal", label: "Nomor halaman", nilai: t.current + 1, min: 1, max: n },
      ],
      setelahRender: (f) => {
        $("#f-pilih-berkas", f).onclick = async () => { const d = await api.berkas.pilihPdf("Pilih PDF untuk disisipkan", false); if (d[0]) { berkasDipilih = d[0]; f.berkasNama.value = d[0].split(/[\\/]/).pop(); } };
        const segar = () => { const s = f.sumber.value; f.closest("form").querySelector('[data-nama="berkas"]').style.display = s === "berkas" ? "" : "none"; f.closest("form").querySelector('[data-nama="dokLain"]').style.display = s === "terbuka" ? "" : "none"; f.closest("form").querySelector('[data-nama="rentangSumber"]').style.display = s === "kosong" ? "none" : ""; };
        f.onchange = segar; segar();
      },
      validasi: (v) => {
        if (v.sumber === "berkas" && !berkasDipilih) return "Pilih berkas PDF dulu.";
        if (v.sumber === "terbuka" && !v.dokLain) return "Tidak ada dokumen lain yang terbuka.";
        if (!(v.hal >= 1 && v.hal <= n)) return `Nomor halaman harus 1–${n}.`;
        return "";
      },
    });
    if (!v) return;
    const at = v.posisi === "sebelum" ? v.hal - 1 : v.hal;
    if (v.sumber === "kosong") {
      const p = t.pages[t.current];
      const hasil = await jalankan(t, "halamanKosong", { at, w: p.w, h: p.h }, [at], "Halaman kosong disisipkan");
      return hasil;
    }
    const sumber = v.sumber === "berkas" ? { path: berkasDipilih } : v.sumber === "terbuka" ? { id: +v.dokLain } : { id: t.id };
    let srcN = 9999;
    if (sumber.id != null) { const d = PK.tabs.find(x => x.id === sumber.id); if (d) srcN = d.pages.length; }
    const srcIndices = (v.rentangSumber || "").trim() && v.rentangSumber.trim().toLowerCase() !== "semua" ? parseRentang(v.rentangSumber, srcN) : [];
    if (srcIndices === null) { PK.toast("Rentang halaman sumber tidak valid", "galat"); return; }
    const hasil = await jalankan(t, "halamanSisip", { at, sumber, srcIndices }, null);
    if (hasil) { PK.panels.setPilih([...Array(hasil.jumlah).keys()].map(k => at + k)); PK.toast(`${hasil.jumlah} halaman disisipkan`); }
  }
  async function sisipBerkas(paths, at) {
    const t = tabAktif(); if (!t) return;
    let pos = at, total = 0;
    for (const p of paths) {
      const hasil = await jalankan(t, "halamanSisip", { at: pos, sumber: { path: p }, srcIndices: [] }, null);
      if (!hasil) break;
      pos += hasil.jumlah; total += hasil.jumlah;
    }
    if (total) { PK.panels.setPilih([...Array(total).keys()].map(k => at + k)); PK.toast(`${total} halaman disisipkan dari ${paths.length} berkas`); }
  }

  // ---------- hapus / ekstrak / pisah / ganti ----------
  async function hapus() {
    const t = tabAktif(); if (!t) return;
    const sel = pilihanAtauSekarang(t);
    if (sel.length >= t.pages.length) { PK.toast("Tidak bisa menghapus semua halaman", "galat"); return; }
    const j = await api.dialog.tanya({ message: `Hapus ${sel.length} halaman (${formatRentang(sel)})?`, detail: "Perubahan baru permanen setelah disimpan. Sebelum itu bisa diurungkan dengan Ctrl+Z.", buttons: ["Hapus", "Batal"], defaultId: 0, cancelId: 1 });
    if (j !== 0) return;
    await jalankan(t, "halamanHapus", { indices: sel }, [], `${sel.length} halaman dihapus`);
  }
  async function ekstrak() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const v = await form({ judul: "Ekstrak halaman ke PDF baru", ikon: "bi-box-arrow-up-right", tombolOk: "Simpan sebagai…", isi: [fRentang("rentang", "Halaman", formatRentang(pilihanAtauSekarang(t)), n)], validasi: v => parseRentang(v.rentang, n) ? "" : "Rentang tidak valid." });
    if (!v) return;
    const indices = parseRentang(v.rentang, n);
    const tujuan = await api.dialog.simpan(dirDari(t.path) + namaDasar(t) + "-ekstrak.pdf");
    if (!tujuan) return;
    try {
      const { bytes } = await PK.op("halamanEkstrak", { id: t.id, indices });
      await api.berkas.tulis(tujuan, bytes);
      PK.toast(`${indices.length} halaman diekstrak ke ${tujuan.split(/[\\/]/).pop()}`);
    } catch (e) { PK.toast("Gagal: " + e.message, "galat", 4000); }
  }
  async function pisah() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const v = await form({
      judul: "Pisah dokumen", ikon: "bi-scissors", tombolOk: "Pisah ke folder…",
      isi: [
        { jenis: "radio", nama: "mode", label: "Cara", nilai: "tiap", opsi: [{ v: "tiap", t: "Setiap N halaman" }, { v: "kustom", t: "Rentang kustom" }, { v: "satu", t: "Tiap halaman jadi 1 berkas" }] },
        { jenis: "angka", nama: "n", label: "Tiap berapa halaman", nilai: 1, min: 1, max: n },
        { jenis: "teks", nama: "kustom", label: "Bagian-bagiannya", nilai: "", placeholder: "mis. 1-3; 4-6; 7-", ket: "Pisahkan tiap bagian dengan titik koma (;)" },
      ],
      validasi: (v) => {
        if (v.mode === "tiap" && !(v.n >= 1)) return "N harus ≥ 1.";
        if (v.mode === "kustom") { const g = v.kustom.split(";").map(s => parseRentang(s, n)); if (!g.length || g.some(x => !x || !x.length)) return "Rentang kustom tidak valid."; }
        return "";
      },
    });
    if (!v) return;
    let kelompok = [];
    if (v.mode === "satu") kelompok = [...Array(n).keys()].map(i => [i]);
    else if (v.mode === "tiap") { for (let i = 0; i < n; i += v.n) kelompok.push([...Array(Math.min(v.n, n - i)).keys()].map(k => i + k)); }
    else kelompok = v.kustom.split(";").map(s => parseRentang(s, n));
    const folder = await api.berkas.folder("Pilih folder tujuan hasil pisah");
    if (!folder) return;
    try {
      const { daftar } = await PK.op("halamanPisah", { id: t.id, kelompok });
      const lebar = String(daftar.length).length;
      for (let k = 0; k < daftar.length; k++) await api.berkas.tulis(`${folder}\\${namaDasar(t)}-bagian-${String(k + 1).padStart(lebar, "0")}.pdf`, daftar[k]);
      PK.toast(`Dipisah jadi ${daftar.length} berkas di ${folder}`);
      api.tampilkanDiFolder(`${folder}\\${namaDasar(t)}-bagian-${"1".padStart(lebar, "0")}.pdf`);
    } catch (e) { PK.toast("Gagal: " + e.message, "galat", 4000); }
  }
  async function ganti() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const lain = opsiDokumenLain(t);
    let berkasDipilih = "";
    const v = await form({
      judul: "Ganti halaman", ikon: "bi-arrow-left-right", tombolOk: "Ganti",
      isi: [
        fRentang("target", "Halaman diganti", formatRentang(pilihanAtauSekarang(t)), n),
        { jenis: "radio", nama: "sumber", label: "Sumber pengganti", nilai: "berkas", opsi: [{ v: "berkas", t: "Berkas PDF lain" }, { v: "terbuka", t: "Dokumen terbuka" }] },
        { jenis: "inline", nama: "berkas", label: "Berkas", html: `<input type="text" name="berkasNama" readonly placeholder="belum dipilih"><button type="button" class="tombol" id="f-pilih-berkas">Pilih…</button>` },
        { jenis: "pilih", nama: "dokLain", label: "Dokumen terbuka", nilai: lain[0] ? lain[0].v : "", opsi: lain.length ? lain : [{ v: "", t: "(tidak ada dokumen lain)" }] },
        fRentang("rentangSumber", "Halaman sumber", "1", 9999, "Urutannya dipasangkan dengan halaman yang diganti"),
      ],
      setelahRender: (f) => {
        $("#f-pilih-berkas", f).onclick = async () => { const d = await api.berkas.pilihPdf("Pilih PDF sumber pengganti", false); if (d[0]) { berkasDipilih = d[0]; f.berkasNama.value = d[0].split(/[\\/]/).pop(); } };
        const segar = () => { const s = f.sumber.value; f.querySelector('[data-nama="berkas"]').style.display = s === "berkas" ? "" : "none"; f.querySelector('[data-nama="dokLain"]').style.display = s === "terbuka" ? "" : "none"; };
        f.onchange = segar; segar();
      },
      validasi: (v) => {
        if (!parseRentang(v.target, n)) return "Rentang halaman diganti tidak valid.";
        if (v.sumber === "berkas" && !berkasDipilih) return "Pilih berkas PDF dulu.";
        if (v.sumber === "terbuka" && !v.dokLain) return "Tidak ada dokumen lain yang terbuka.";
        return "";
      },
    });
    if (!v) return;
    const targets = parseRentang(v.target, n);
    const sumber = v.sumber === "berkas" ? { path: berkasDipilih } : { id: +v.dokLain };
    const srcN = sumber.id != null ? (PK.tabs.find(x => x.id === sumber.id) || { pages: [] }).pages.length : 9999;
    const srcIndices = parseRentang(v.rentangSumber, srcN);
    if (!srcIndices) { PK.toast("Rentang halaman sumber tidak valid", "galat"); return; }
    await jalankan(t, "halamanGanti", { targets, sumber, srcIndices }, targets, `${Math.min(targets.length, srcIndices.length)} halaman diganti`);
  }

  // ---------- urutan ----------
  async function duplikat() {
    const t = tabAktif(); if (!t) return;
    const sel = new Set(pilihanAtauSekarang(t));
    const order = [], baru = [];
    for (let i = 0; i < t.pages.length; i++) { order.push(i); if (sel.has(i)) { baru.push(order.length); order.push(i); } }
    await jalankan(t, "halamanSusun", { order }, baru, `${sel.size} halaman diduplikat`);
  }
  async function tukar() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length; const sel = PK.panels.pilihan();
    const v = await form({ judul: "Tukar dua halaman", ikon: "bi-shuffle", tombolOk: "Tukar", isi: [
      { jenis: "angka", nama: "a", label: "Halaman A", nilai: sel[0] != null ? sel[0] + 1 : t.current + 1, min: 1, max: n },
      { jenis: "angka", nama: "b", label: "Halaman B", nilai: sel[1] != null ? sel[1] + 1 : Math.min(n, t.current + 2), min: 1, max: n },
    ], validasi: v => (v.a >= 1 && v.a <= n && v.b >= 1 && v.b <= n && v.a !== v.b) ? "" : "Dua nomor halaman berbeda, 1–" + n });
    if (!v) return;
    const order = [...Array(n).keys()]; [order[v.a - 1], order[v.b - 1]] = [order[v.b - 1], order[v.a - 1]];
    await jalankan(t, "halamanSusun", { order }, [v.a - 1, v.b - 1], `Halaman ${v.a} dan ${v.b} ditukar`);
  }
  async function balik() {
    const t = tabAktif(); if (!t) return;
    const order = [...Array(t.pages.length).keys()].reverse();
    await jalankan(t, "halamanSusun", { order }, [], "Urutan halaman dibalik");
  }
  async function pindah(dariDaftar, ke) {
    // seret-lepas thumbnail: pindahkan halaman `dariDaftar` sehingga mulai di posisi `ke` (indeks sebelum pemindahan)
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length; const set = new Set(dariDaftar);
    const sisa = [...Array(n).keys()].filter(i => !set.has(i));
    const sebelumKe = [...Array(ke).keys()].filter(i => !set.has(i)).length;
    const order = [...sisa.slice(0, sebelumKe), ...dariDaftar, ...sisa.slice(sebelumKe)];
    if (order.every((v, i) => v === i)) return;
    await jalankan(t, "halamanSusun", { order }, dariDaftar.map((_, k) => sebelumKe + k), null);
  }
  async function putar(d) {
    const t = tabAktif(); if (!t) return;
    const sel = pilihanAtauSekarang(t);
    await jalankan(t, "halamanPutar", { indices: sel, derajat: d }, sel, `${sel.length} halaman diputar ${d > 0 ? "ke kanan" : "ke kiri"}`);
  }

  // ---------- gabung ----------
  async function gabung() {
    const daftar = PK.tab ? [{ path: PK.tab.path, nama: PK.tab.nama, id: PK.tab.id }] : [];
    if (!daftar.length) { // tanpa dokumen terbuka: langsung pilih berkas
      const d = await api.berkas.pilihPdf("Pilih PDF yang akan digabung (boleh banyak)", true);
      if (!d.length) return;
      for (const p of d) daftar.push({ path: p, nama: p.split(/[\\/]/).pop() });
    }
    const v = await form({
      judul: "Gabung beberapa PDF", ikon: "bi-intersect", tombolOk: "Gabungkan",
      isi: [{ jenis: "html", html: `<div class="f-daftar" id="f-gabung"></div><div style="margin:8px 0 4px;display:flex;gap:8px"><button type="button" class="tombol" id="f-gabung-tambah"><i class="bi bi-plus-lg"></i> Tambah berkas…</button><span class="kecil" style="align-self:center">Urutkan dengan panah. Hasil dibuka sebagai dokumen baru.</span></div>` }],
      setelahRender: (f) => {
        const wadah = $("#f-gabung", f);
        const gambar = () => {
          wadah.innerHTML = daftar.length ? daftar.map((d, k) => `<div class="item"><i class="bi bi-file-earmark-pdf"></i><span class="nm" title="${aman(d.path)}">${aman(d.nama)}</span><button type="button" data-k="${k}" data-g="atas" title="Naik"><i class="bi bi-chevron-up"></i></button><button type="button" data-k="${k}" data-g="bawah" title="Turun"><i class="bi bi-chevron-down"></i></button><button type="button" data-k="${k}" data-g="hapus" title="Buang"><i class="bi bi-x-lg"></i></button></div>`).join("") : `<div class="kosong">Belum ada berkas.</div>`;
        };
        wadah.addEventListener("click", (e) => {
          const b = e.target.closest("button[data-g]"); if (!b) return;
          const k = +b.dataset.k;
          if (b.dataset.g === "hapus") daftar.splice(k, 1);
          else if (b.dataset.g === "atas" && k > 0) [daftar[k - 1], daftar[k]] = [daftar[k], daftar[k - 1]];
          else if (b.dataset.g === "bawah" && k < daftar.length - 1) [daftar[k + 1], daftar[k]] = [daftar[k], daftar[k + 1]];
          gambar();
        });
        $("#f-gabung-tambah", f).onclick = async () => { const d = await api.berkas.pilihPdf("Pilih PDF untuk digabung", true); for (const p of d) daftar.push({ path: p, nama: p.split(/[\\/]/).pop() }); gambar(); };
        gambar();
      },
      validasi: () => daftar.length >= 2 ? "" : "Tambahkan minimal 2 berkas.",
    });
    if (!v) return;
    try {
      const sumber = daftar.map(d => d.id != null ? { id: d.id } : { path: d.path });
      const hasil = await PK.op("gabung", { sumber });
      PK.app.buatTab(hasil, "", "Gabungan.pdf");
      PK.toast(`${daftar.length} berkas digabung (${hasil.pages.length} halaman) — simpan untuk menyimpan ke berkas`, "info", 4000);
    } catch (e) { PK.toast("Gagal menggabung: " + e.message, "galat", 4000); }
  }

  // ---------- PDF baru dari nol ----------
  const KERTAS_MM = { A4: [210, 297], F4: [215, 330], Letter: [215.9, 279.4], Legal: [215.9, 355.6], A5: [148, 210], A3: [297, 420] };
  let nomorBaru = 0;
  async function pdfBaru() {
    const awal = PK.pengaturan.pdfBaru || {};
    const v = await form({ judul: "Buat PDF baru", ikon: "bi-file-earmark-plus", tombolOk: "Buat PDF", isi: [
      { jenis: "pilih", nama: "kertas", label: "Ukuran kertas", nilai: KERTAS_MM[awal.kertas] ? awal.kertas : "A4", opsi: [{ v: "A4", t: "A4 (210 × 297 mm)" }, { v: "F4", t: "F4 / Folio (215 × 330 mm)" }, { v: "Letter", t: "Letter (216 × 279 mm)" }, { v: "Legal", t: "Legal (216 × 356 mm)" }, { v: "A5", t: "A5 (148 × 210 mm)" }, { v: "A3", t: "A3 (297 × 420 mm)" }] },
      { jenis: "radio", nama: "arah", label: "Orientasi", nilai: awal.arah === "lanskap" ? "lanskap" : "potret", opsi: [{ v: "potret", t: "Portrait (tegak)" }, { v: "lanskap", t: "Lanskap (mendatar)" }] },
    ] });
    if (!v) return;
    PK.simpanPengaturan({ pdfBaru: { kertas: v.kertas, arah: v.arah } });
    const [p, q] = KERTAS_MM[v.kertas].map(mm => mm * 72 / 25.4);
    try {
      const hasil = await PK.op("dokumenBaru", v.arah === "lanskap" ? { w: q, h: p } : { w: p, h: q });
      nomorBaru++;
      PK.app.buatTab(hasil, "", nomorBaru > 1 ? `PDF Baru ${nomorBaru}.pdf` : "PDF Baru.pdf");
      PK.toast("PDF baru siap. Isi dengan Tambah gambar (pita Edit) atau Typewriter (pita Komentar), lalu simpan.", "info", 5000);
    } catch (e) { PK.toast("Gagal membuat PDF: " + PK.pesan(e), "galat", 4000); }
  }

  // ---------- stempel teks ----------
  function isiToken(teks, i, total, nomorAwal, t) {
    const tgl = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    return teks.replace(/\{n\}/g, String(i + nomorAwal)).replace(/\{N\}/g, String(total)).replace(/\{tanggal\}/g, tgl).replace(/\{judul\}/g, t.judul || namaDasar(t)).replace(/\{nama\}/g, t.nama || "");
  }
  function titikPosisi(posisi, W, H, margin, size) {
    const [h, v] = posisi.includes("-") ? posisi.split("-") : ["tengah", "tengah"];
    const x = h === "kiri" ? margin : h === "kanan" ? W - margin : W / 2;
    const y = v === "atas" ? margin + size * 0.8 : v === "bawah" ? H - margin : H / 2;
    return { x, y, align: h, tengahVertikal: v === "tengah" };
  }
  const fontOpsi = [{ v: "helvetica", t: "Helvetica (sans)" }, { v: "helvetica-bold", t: "Helvetica Bold" }, { v: "times", t: "Times (serif)" }, { v: "times-bold", t: "Times Bold" }, { v: "courier", t: "Courier (mono)" }];
  const fontBaris = (nilai) => ({ jenis: "pilih", nama: "font", label: "Huruf", nilai, opsi: fontOpsi });
  async function stempelKe(t, indices, buatItems, pesan) {
    const perHalaman = indices.map(i => ({ page: i, items: buatItems(i, t.pages[i].w, t.pages[i].h) }));
    await jalankan(t, "stempel", { perHalaman }, indices, pesan);
  }
  async function nomor() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const v = await form({
      judul: "Nomor halaman", ikon: "bi-123", isi: [
        { jenis: "pilih", nama: "format", label: "Format", nilai: "{n}", opsi: [{ v: "{n}", t: "1, 2, 3" }, { v: "Hal. {n}", t: "Hal. 1" }, { v: "{n} / {N}", t: "1 / 10" }, { v: "Halaman {n} dari {N}", t: "Halaman 1 dari 10" }, { v: "- {n} -", t: "- 1 -" }, { v: "kustom", t: "Kustom…" }] },
        { jenis: "teks", nama: "kustom", label: "Teks sendiri", nilai: "Hal. {n}/{N}", ket: "Kode otomatis: {n} nomor, {N} jumlah halaman, {tanggal}, {judul}, {nama}" },
        { jenis: "posisi", nama: "posisi", label: "Posisi", nilai: "tengah-bawah" },
        fontBaris("helvetica"),
        { jenis: "angka", nama: "size", label: "Ukuran huruf", nilai: 10, min: 4, max: 72 },
        { jenis: "angka", nama: "margin", label: "Jarak dari tepi", nilai: 28, min: 0, max: 200, ket: "Dalam poin (28 ≈ 1 cm)" },
        { jenis: "warna", nama: "warna", label: "Warna", nilai: "#333333" },
        fRentang("rentang", "Halaman", "semua", n),
        { jenis: "angka", nama: "awal", label: "Nomor awal", nilai: 1, min: -999, max: 99999, ket: "Nomor untuk halaman pertama dalam rentang" },
      ],
      setelahRender: (f) => { const segar = () => { f.querySelector('[data-nama="kustom"]').style.display = f.format.value === "kustom" ? "" : "none"; }; f.onchange = segar; segar(); },
      validasi: v => parseRentang(v.rentang, n) ? "" : "Rentang tidak valid.",
    });
    if (!v) return;
    const indices = parseRentang(v.rentang, n);
    const pola = v.format === "kustom" ? v.kustom : v.format;
    const warna = PK.hexKeRgb(v.warna);
    await stempelKe(t, indices, (i, W, H) => {
      const k = indices.indexOf(i);
      const p = titikPosisi(v.posisi, W, H, v.margin, v.size);
      return [{ teks: isiToken(pola, k, indices.length, v.awal, t), size: v.size, x: p.x, y: p.y, align: p.align, tengahVertikal: p.tengahVertikal, color: warna, font: v.font }];
    }, `Nomor halaman ditambahkan ke ${indices.length} halaman`);
  }
  async function headerFooter() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const teksBaris = (nama, label) => ({ jenis: "teks", nama, label, nilai: "", placeholder: "kosong = tidak ada" });
    const v = await form({
      judul: "Header & footer", ikon: "bi-layout-text-sidebar-reverse", isi: [
        { jenis: "html", html: `<div class="kecil" style="margin-bottom:8px">Token: {n} nomor, {N} total, {tanggal}, {judul}, {nama}</div>` },
        teksBaris("hKiri", "Header kiri"), teksBaris("hTengah", "Header tengah"), teksBaris("hKanan", "Header kanan"),
        teksBaris("fKiri", "Footer kiri"), teksBaris("fTengah", "Footer tengah"), teksBaris("fKanan", "Footer kanan"),
        fontBaris("helvetica"),
        { jenis: "angka", nama: "size", label: "Ukuran huruf", nilai: 9, min: 4, max: 48 },
        { jenis: "angka", nama: "margin", label: "Jarak dari tepi", nilai: 24, min: 0, max: 200 },
        { jenis: "warna", nama: "warna", label: "Warna", nilai: "#444444" },
        fRentang("rentang", "Halaman", "semua", n),
      ],
      validasi: v => !parseRentang(v.rentang, n) ? "Rentang tidak valid." : ![v.hKiri, v.hTengah, v.hKanan, v.fKiri, v.fTengah, v.fKanan].some(x => x.trim()) ? "Isi minimal satu kotak teks." : "",
    });
    if (!v) return;
    const indices = parseRentang(v.rentang, n);
    const warna = PK.hexKeRgb(v.warna);
    const slot = [["hKiri", "kiri-atas"], ["hTengah", "tengah-atas"], ["hKanan", "kanan-atas"], ["fKiri", "kiri-bawah"], ["fTengah", "tengah-bawah"], ["fKanan", "kanan-bawah"]];
    await stempelKe(t, indices, (i, W, H) => {
      const k = indices.indexOf(i);
      return slot.filter(([nm]) => v[nm].trim()).map(([nm, pos]) => { const p = titikPosisi(pos, W, H, v.margin, v.size); return { teks: isiToken(v[nm], k, indices.length, 1, t), size: v.size, x: p.x, y: p.y, align: p.align, color: warna, font: v.font }; });
    }, `Header/footer ditambahkan ke ${indices.length} halaman`);
  }
  // Pratinjau watermark pada halaman sungguhan: ikut berubah saat pengaturan diubah. Letaknya dihitung sama dengan stempelTeks di mesin.
  const FONT_CSS = { helvetica: "Helvetica, Arial, sans-serif", "helvetica-bold": "bold 1em Helvetica, Arial, sans-serif", times: "'Times New Roman', Times, serif", "times-bold": "bold 1em 'Times New Roman', Times, serif", courier: "'Courier New', Courier, monospace" };
  function pratinjauWatermark(t, f, baca) {
    const c = f.querySelector("#wm-kanvas"), x = c.getContext("2d"), label = f.querySelector("#wm-hal"), gambarHal = new Map();
    let janji = 0;
    const gambar = async () => {
      const v = baca(), indices = parseRentang(v.rentang, t.pages.length) || [];
      if (!indices.length) return;
      const i = indices.includes(t.current) ? t.current : indices[0], tiket = ++janji, { w: W, h: H } = t.pages[i];
      let bmp = gambarHal.get(i);
      if (!bmp) {
        const h = await window.pdfku.doc.render({ id: t.id, page: i, scale: 640 / Math.max(W, H), rotate: 0, tanpaTinta: true });
        bmp = await createImageBitmap(new Blob([h.png], { type: "image/png" })); gambarHal.set(i, bmp);
        if (tiket !== janji) return;
      }
      c.width = bmp.width; c.height = bmp.height;
      x.drawImage(bmp, 0, 0);
      label.textContent = "halaman " + (i + 1);
      const teks = isiToken(v.teks || "", indices.indexOf(i), indices.length, 1, t); if (!teks.trim()) return;
      const k = bmp.width / W, size = (+v.size || 1) * k, p = titikPosisi(v.posisi, W, H, 36, +v.size || 1), align = v.posisi === "tengah" ? "tengah" : p.align;
      const tebal = /bold/.test(v.font), keluarga = FONT_CSS[v.font].replace(/^bold 1em /, "");
      x.font = (tebal ? "bold " : "") + size + "px " + keluarga;
      const a = (+v.sudut || 0) * Math.PI / 180, lebar = x.measureText(teks).width;
      const geser = align === "tengah" ? -lebar / 2 : align === "kanan" ? -lebar : 0;
      let dx = p.x * k + Math.cos(a) * geser, dy = p.y * k - Math.sin(a) * geser;
      if (align === "tengah" && p.tengahVertikal) { dx += Math.sin(a) * size * 0.35; dy += Math.cos(a) * size * 0.35; }
      x.save(); x.globalAlpha = Math.max(0.01, Math.min(1, (+v.opasitas || 0) / 100)); x.fillStyle = v.warna; x.translate(dx, dy); x.rotate(-a); x.fillText(teks, 0, 0); x.restore();
    };
    f.oninput = gambar; f.onchange = gambar;
    f.querySelectorAll(".f-posisi button").forEach(b => b.addEventListener("click", gambar));
    gambar().catch(() => {});
  }
  async function watermark() {
    const t = tabAktif(); if (!t) return;
    const n = t.pages.length;
    const v = await form({
      judul: "Watermark teks", ikon: "bi-droplet-half", isi: [
        { jenis: "teks", nama: "teks", label: "Teks", nilai: "RAHASIA", placeholder: "mis. DRAF, RAHASIA, {nama}" },
        fontBaris("helvetica-bold"),
        { jenis: "angka", nama: "size", label: "Ukuran huruf", nilai: 72, min: 8, max: 400 },
        { jenis: "angka", nama: "sudut", label: "Sudut (°)", nilai: 45, min: -180, max: 180 },
        { jenis: "angka", nama: "opasitas", label: "Opasitas (%)", nilai: 15, min: 1, max: 100 },
        { jenis: "warna", nama: "warna", label: "Warna", nilai: "#d11a2a" },
        { jenis: "posisi", nama: "posisi", label: "Posisi", nilai: "tengah" },
        { jenis: "html", html: `<div class="f-baris wm-baris"><label>Pratinjau<span class="kecil" id="wm-hal"></span></label><div class="wm-wadah"><canvas id="wm-kanvas"></canvas></div></div>` },
        fRentang("rentang", "Halaman", "semua", n),
      ],
      validasi: v => !v.teks.trim() ? "Isi teks watermark." : parseRentang(v.rentang, n) ? "" : "Rentang tidak valid.",
      setelahRender: (f, baca) => pratinjauWatermark(t, f, baca),
    });
    if (!v) return;
    const indices = parseRentang(v.rentang, n);
    const warna = PK.hexKeRgb(v.warna);
    await stempelKe(t, indices, (i, W, H) => {
      const k = indices.indexOf(i);
      const p = titikPosisi(v.posisi, W, H, 36, v.size);
      return [{ teks: isiToken(v.teks, k, indices.length, 1, t), size: v.size, x: p.x, y: p.y, align: v.posisi === "tengah" ? "tengah" : p.align, tengahVertikal: p.tengahVertikal, color: warna, opacity: v.opasitas / 100, angle: v.sudut, font: v.font }];
    }, `Watermark ditambahkan ke ${indices.length} halaman`);
  }

  return { pdfBaru, parseRentang, formatRentang, form, sisip, sisipBerkas, hapus, ekstrak, pisah, ganti, duplikat, tukar, balik, pindah, putar, gabung, nomor, headerFooter, watermark };
})();
