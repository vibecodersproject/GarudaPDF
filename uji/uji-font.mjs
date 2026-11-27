// Uji pencarian font sistem: nama font PDF -> berkas font Windows yang sama.
import { indeksFont, cariFont } from "../src/main/font-sistem.mjs";
const t = Date.now(); const i = indeksFont(); console.log("indeks", i.length, "font,", Date.now() - t, "ms");
let gagal = 0;
const harap = { "MUFUZY+Arial-BoldMT": "Arial-BoldMT", "MUFUZY+ArialMT": "ArialMT", "ABCDEF+Calibri": "Calibri", "ABCDEF+Calibri-Bold": "Calibri-Bold", TimesNewRomanPSMT: "TimesNewRomanPSMT", "TimesNewRomanPS-BoldItalicMT": "TimesNewRomanPS-BoldItalicMT", "Arial,Bold": "Arial-BoldMT", "BCDEEE+Cambria": "Cambria", "SegoeUI-Semibold": "SegoeUI-Semibold", Verdana: "Verdana", "TidakAda-Bold": null };
for (const [n, ps] of Object.entries(harap)) {
  const f = cariFont(n);
  const ok = ps === null ? !f : f && f.ps === ps;
  if (!ok) gagal++;
  console.log((ok ? "OK   " : "GAGAL ") + n.padEnd(32), "->", f ? `${f.file.split("\\").pop()}#${f.sub} (${f.ps}, ${f.keluarga} ${f.gaya})` : "tidak ada");
}
console.log(gagal ? `${gagal} GAGAL` : "SEMUA LOLOS");
process.exit(gagal ? 1 : 0);
