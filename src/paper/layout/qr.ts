// QR codes drawn as SVG squares, with the full 4-module quiet zone the spec requires.
import QRCode from "qrcode";

/** A QR code whose total size (quiet zone included) is `size` points. Returns "" for an unusable URL. */
export function qrSvg(url: string, x: number, y: number, size: number): string {
  if (!/^https:\/\/[^\s]+$/.test(url) || url.length > 300) return "";
  const qr = QRCode.create(url, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const total = n + 8; // 4-module quiet zone on each side
  const m = size / total;
  const cells: string[] = [];
  for (let r = 0; r < n; r++) {
    let run = -1;
    for (let c = 0; c <= n; c++) {
      const on = c < n && qr.modules.get(r, c);
      if (on && run < 0) run = c;
      if (!on && run >= 0) {
        cells.push(`M${(x + (run + 4) * m).toFixed(2)} ${(y + (r + 4) * m).toFixed(2)}h${((c - run) * m).toFixed(2)}v${m.toFixed(2)}h${(-(c - run) * m).toFixed(2)}z`);
        run = -1;
      }
    }
  }
  return `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#ffffff"/><path d="${cells.join("")}" fill="#000000" shape-rendering="crispEdges"/>`;
}

/** Module size in points for a given total size, to check print legibility (≥ 0.6 mm per module is safe). */
export function qrModulePt(url: string, size: number): number {
  return size / (QRCode.create(url, { errorCorrectionLevel: "M" }).modules.size + 8);
}
