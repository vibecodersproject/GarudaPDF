// Mesin PDF PDFku — berjalan di worker thread agar UI tidak macet. Logika ada di engine-ops.mjs.
import { parentPort } from "node:worker_threads";
import { perintah } from "./engine-ops.mjs";

parentPort.on("message", (msg) => {
  const { seq: s, cmd, args } = msg;
  try {
    const fn = perintah[cmd];
    if (!fn) throw new Error("Perintah tidak dikenal: " + cmd);
    const hasil = fn(args || {});
    const transfer = [];
    if (hasil && hasil.png) transfer.push(hasil.png.buffer);
    if (hasil && hasil.bytes) transfer.push(hasil.bytes.buffer);
    if (hasil && hasil.daftar) for (const b of hasil.daftar) if (b && b.buffer) transfer.push(b.buffer);
    parentPort.postMessage({ seq: s, ok: true, hasil }, transfer);
  } catch (e) {
    parentPort.postMessage({ seq: s, ok: false, error: String(e && e.message || e) });
  }
});

parentPort.postMessage({ siap: true });
