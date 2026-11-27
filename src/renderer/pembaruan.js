// Pembaruan aplikasi: pemberitahuan versi baru, unduh installer (bisa dibatalkan), lalu tutup & pasang.
// Pemeriksaan otomatis paling sering 12 jam sekali dan bisa dimatikan di Berkas › Tentang.
PK.pembaruan = (() => {
  const $ = PK.$, api = window.pdfku;
  const pita = $("#pita-baru"), status = () => $("#pembaruan-status");
  let info = null;
  const mb = b => (b / 1048576).toFixed(b >= 10485760 ? 0 : 1).replace(".", ",");
  const aman = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function tampilkanPita() {
    if (!info || !info.ada) { pita.hidden = true; return; }
    $("#pita-baru-teks").textContent = `GarudaPDF ${info.versi} tersedia`;
    pita.hidden = false;
  }
  async function cek(manual) {
    const st = status();
    if (manual && st) st.textContent = "Memeriksa…";
    const h = await api.pembaruan.cek().catch(() => ({ ok: false, alasan: "offline" }));
    PK.simpanPengaturan({ cekPembaruanTerakhir: Date.now() });
    if (!h.ok) {
      if (st) st.textContent = h.alasan === "offline" ? "Tidak bisa terhubung ke internet. Coba lagi nanti." : "Info pembaruan belum tersedia. Coba lagi nanti.";
      return h;
    }
    info = h;
    if (st) st.textContent = h.ada ? `Versi ${h.versi} tersedia.` : `Anda sudah memakai versi terbaru (${h.versiSekarang}).`;
    tampilkanPita();
    if (manual && h.ada) lihat();
    return h;
  }
  async function lihat() {
    if (!info || !info.ada) return;
    const catatan = info.catatan.length ? `<ul class="pb-catatan">${info.catatan.map(c => `<li>${aman(c)}</li>`).join("")}</ul>` : "";
    const v = await PK.atur.form({
      judul: "Pembaruan GarudaPDF", ikon: "bi-arrow-up-circle", tombolOk: info.siap ? "Tutup & pasang" : "Unduh & pasang",
      isi: [{ jenis: "html", html: `<p class="pb-versi">Versi terpasang <b>${aman(info.versiSekarang)}</b> → versi baru <b>${aman(info.versi)}</b>${info.tanggal ? ` <span class="kecil">(${aman(info.tanggal)})</span>` : ""}</p>${catatan}
        <p class="kecil pb-ket">${info.ukuran ? `Ukuran unduhan ±${mb(info.ukuran)} MB. ` : ""}Setelah diunduh, GarudaPDF ditutup lalu installer dibuka. Setujui izin administrator untuk memasangnya. Simpan dulu dokumen yang belum tersimpan.</p>` }],
    });
    if (!v) return;
    await unduhLaluPasang();
  }
  async function unduhLaluPasang() {
    if (PK.tabs.some(t => t.kotor)) { PK.toast("Simpan dulu dokumen yang belum tersimpan, lalu buka lagi pembaruan", "galat", 4500); return; }
    if (!info.siap) {
      PK.alat.kemajuanMulai("Mengunduh pembaruan GarudaPDF " + info.versi, () => api.pembaruan.batal());
      try { await api.pembaruan.unduh(); info.siap = true; }
      catch (e) { PK.alat.kemajuanSelesai(); PK.toast(PK.pesan(e), "galat", 5000); return; }
      PK.alat.kemajuanSelesai();
    }
    const v = await PK.atur.form({ judul: "Pembaruan siap dipasang", ikon: "bi-check-circle", tombolOk: "Tutup & pasang",
      isi: [{ jenis: "html", html: `<p class="pb-ket">Installer GarudaPDF ${aman(info.versi)} sudah diunduh dan diperiksa keasliannya. GarudaPDF akan ditutup, lalu installer terbuka. Setujui izin administrator untuk melanjutkan.</p>` }] });
    if (!v) { PK.toast("Pembaruan bisa dipasang nanti dari tombol di pojok kanan bawah"); return; }
    if (PK.tabs.some(t => t.kotor)) { PK.toast("Simpan dulu dokumen yang belum tersimpan", "galat", 4500); return; }
    try {
      const h = await api.pembaruan.pasang();
      if (h && h.uji) PK.toast("Mode uji: installer siap di " + h.path, "perlu", 6000); // hanya muncul di uji (GARUDAPDF_PEMBARUAN_UJI)
    } catch (e) { PK.toast(PK.pesan(e), "galat", 5000); }
  }

  $("#pita-baru-lihat").addEventListener("click", lihat);
  $("#pita-baru-tutup").addEventListener("click", () => { pita.hidden = true; });
  $("#btn-cek-pembaruan").addEventListener("click", () => cek(true));
  const otomatis = $("#cek-pembaruan-otomatis");
  otomatis.addEventListener("change", () => PK.simpanPengaturan({ cekPembaruan: otomatis.checked }));

  // tunggu pengaturan dimuat, lalu periksa sekali (paling sering 12 jam sekali)
  (function tunggu(n) {
    if (!PK.info || !PK.info.versi) { if (n < 100) setTimeout(() => tunggu(n + 1), 200); return; }
    otomatis.checked = PK.pengaturan.cekPembaruan !== false;
    if (PK.info.uji || PK.pengaturan.cekPembaruan === false) return;
    if (Date.now() - (PK.pengaturan.cekPembaruanTerakhir || 0) < 12 * 3600 * 1000 && !PK.pengaturan.pembaruanTertunda) return;
    setTimeout(async () => { const h = await cek(false); PK.simpanPengaturan({ pembaruanTertunda: !!(h && h.ada) }); }, 4000);
  })(0);

  return { cek, lihat };
})();
