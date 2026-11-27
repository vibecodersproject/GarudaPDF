// Buat versi.json untuk pemeriksa pembaruan GarudaPDF, dari installer di dist/ dan tautan Drive-nya.
// Pakai: node tools/buat-versi-json.mjs <tautan Drive installer> [folder situs]
//   - versi diambil dari package.json, sidik SHA-256 & ukuran dari dist/GarudaPDF-Setup-<versi>.exe
//   - catatan rilis = butir "- **...**" pertama di bagian "## Rilis <versi>" README.md (maks. 6 butir, tanpa format)
//   - hasil ditulis ke <folder situs>/garudapdf/versi.json (bawaan: situs Vibe Coders)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const AKAR = join(dirname(fileURLToPath(import.meta.url)), "..");
const [tautan, situs = "D:/Claude/Aplikasi Ku/vibe-coders-project-site"] = process.argv.slice(2);
const id = (/\/d\/([\w-]{20,})/.exec(tautan || "") || /[?&]id=([\w-]{20,})/.exec(tautan || "") || [])[1];
if (!id) { console.error("Tautan Drive installer tidak dikenali"); process.exit(1); }
const versi = JSON.parse(readFileSync(join(AKAR, "package.json"), "utf8")).version;
const exe = join(AKAR, "dist", `GarudaPDF-Setup-${versi}.exe`);
if (!existsSync(exe)) { console.error("Tidak ada " + exe); process.exit(1); }
const isi = readFileSync(exe);
const readme = readFileSync(join(AKAR, "README.md"), "utf8");
const bagian = (readme.split(`## Rilis ${versi}`)[1] || "").split(/\n## /)[0];
const catatan = [...bagian.matchAll(/^- \*\*(.+?)\*\*/gm)].map(m => m[1].replace(/[`*]/g, "").trim()).slice(0, 6);
const tgl = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
const hasil = {
  versi, tanggal: tgl, catatan,
  unduh: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
  halaman: "https://vibecoder-rizki.rizkiismadani.workers.dev/#garudapdf",
  ukuran: isi.length,
  sha256: createHash("sha256").update(isi).digest("hex"),
};
mkdirSync(join(situs, "garudapdf"), { recursive: true });
writeFileSync(join(situs, "garudapdf", "versi.json"), JSON.stringify(hasil, null, 2));
console.log(JSON.stringify(hasil, null, 2));
