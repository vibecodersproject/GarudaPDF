// Geometri & penggambaran coretan tinta. Titik dalam koordinat halaman (pt, asal kiri-atas).
PK.tinta = {
  jarakKeSegmen(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    const x = ax + t * dx, y = ay + t * dy;
    return Math.hypot(px - x, py - y);
  },

  // Titik potong segmen p->q dengan lingkaran (cx,cy,r): [t0,t1] dalam 0..1, atau null bila tidak menyentuh
  potongLingkaran(p, q, cx, cy, r) {
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const fx = p[0] - cx, fy = p[1] - cy;
    const a = dx * dx + dy * dy;
    if (a === 0) return null;
    const b = 2 * (fx * dx + fy * dy);
    const c = fx * fx + fy * fy - r * r;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    const tA = (-b - sq) / (2 * a), tB = (-b + sq) / (2 * a);
    if (tB < 0 || tA > 1) return null;
    return [Math.max(0, tA), Math.min(1, tB)];
  },

  // Hapus bagian coretan di sekitar (x,y) radius r; coretan dipotong tepat di tepi lingkaran penghapus.
  // Mengembalikan { strokes, berubah }.
  hapus(strokes, x, y, r) {
    let berubah = false;
    const hasil = [];
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (const s of strokes) {
      const pts = s.points;
      const rr = r + s.width / 2;
      const kena = pts.map(p => Math.hypot(p[0] - x, p[1] - y) <= rr);
      if (pts.length === 1) {
        if (kena[0]) { berubah = true; continue; }
        hasil.push(s); continue;
      }
      let sentuh = kena.some(Boolean);
      const potong = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const t = this.potongLingkaran(pts[i], pts[i + 1], x, y, rr);
        potong.push(t); if (t) sentuh = true;
      }
      if (!sentuh) { hasil.push(s); continue; }
      berubah = true;
      let run = [];
      const tutupRun = () => { if (run.length) hasil.push({ ...s, points: run }); run = []; };
      for (let i = 0; i < pts.length; i++) {
        if (!kena[i]) run.push(pts[i]);
        const t = potong[i];
        if (i < pts.length - 1 && t) {
          if (!kena[i] && t[0] > 0) run.push(lerp(pts[i], pts[i + 1], t[0])); // masuk lingkaran
          tutupRun();
          if (!kena[i + 1] && t[1] < 1) run.push(lerp(pts[i], pts[i + 1], t[1])); // keluar lingkaran
        } else if (kena[i]) tutupRun();
      }
      tutupRun();
    }
    return { strokes: hasil.filter(s => s.points.length >= 1), berubah };
  },

  // Buang titik yang terlalu rapat agar berkas ringkas tanpa mengubah bentuk
  sederhanakan(points, tol = 0.35) {
    if (points.length < 3) return points;
    const out = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
      const a = out[out.length - 1];
      if (Math.hypot(points[i][0] - a[0], points[i][1] - a[1]) >= tol) out.push(points[i]);
    }
    out.push(points[points.length - 1]);
    return out;
  },

  // Gambar coretan ke kanvas. peta(x,y) -> [cx,cy] piksel kanvas; skala = piksel per pt.
  gambar(ctx, strokes, peta, skala) {
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const s of strokes) {
      if (!s.points.length) continue;
      ctx.strokeStyle = PK.rgbKeCss(s.color, s.opacity);
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = Math.max(0.8, s.width * skala);
      if (s.points.length === 1) {
        const [cx, cy] = peta(s.points[0][0], s.points[0][1]);
        ctx.beginPath(); ctx.arc(cx, cy, ctx.lineWidth / 2, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      ctx.beginPath();
      const [x0, y0] = peta(s.points[0][0], s.points[0][1]);
      ctx.moveTo(x0, y0);
      for (let i = 1; i < s.points.length; i++) {
        const [cx, cy] = peta(s.points[i][0], s.points[i][1]);
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  },
};
