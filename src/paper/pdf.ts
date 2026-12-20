// The four pages as a grayscale PDF: rendered by resvg with the bundled fonts (off the main thread), converted to
// 8-bit gray, deflated, and wrapped in a tiny PDF that opens and prints from Discord on any phone. 200 dpi keeps
// 7.5 pt answer text crisp; gray (one byte per pixel) keeps the file well under Discord's upload limit.
import { renderAsync } from "@resvg/resvg-js";
import { deflate, deflateSync } from "node:zlib";
import { promisify } from "node:util";
import { resvgFonts } from "../fonts.js";
import { H, W } from "./layout/svg.js";

const deflateAsync = promisify(deflate);

export async function renderGray(svg: string, dpi: number): Promise<{ width: number; height: number; gray: Buffer }> {
  const r = await renderAsync(svg, { fitTo: { mode: "width", value: Math.round((W / 72) * dpi) }, font: resvgFonts(), background: "#ffffff" });
  const px = r.pixels;
  const gray = Buffer.allocUnsafe(px.length / 4);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) gray[j] = Math.round(0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!);
  return { width: r.width, height: r.height, gray };
}

export function grayPdf(images: { width: number; height: number; data: Buffer }[], title: string): Buffer {
  const chunks: Buffer[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (b: Buffer | string) => {
    const buf = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    chunks.push(buf);
    size += buf.length;
  };
  const obj = (n: number, body: (Buffer | string)[]) => {
    offsets[n] = size;
    push(`${n} 0 obj\n`);
    for (const b of body) push(b);
    push("\nendobj\n");
  };
  push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const n = images.length;
  const kids = images.map((_, i) => `${4 + i * 3} 0 R`).join(" ");
  obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  obj(2, [`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`]);
  obj(3, [`<< /Title (${title.replace(/[()\\]/g, "")}) /Producer (Dodo Daily) >>`]);
  images.forEach((img, i) => {
    const p = 4 + i * 3;
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(p, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`]);
    obj(p + 1, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    obj(p + 2, [`<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.data.length} >>\nstream\n`, img.data, "\nendstream"]);
  });
  const xref = size;
  const total = 4 + n * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let k = 1; k < total; k++) push(`${String(offsets[k]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(chunks);
}

export async function paperPdf(svgs: string[], title: string, dpi = 200): Promise<{ pdf: Buffer; pages: number }> {
  if (svgs.length !== 4) throw new Error(`Dodo Daily must be exactly 4 pages, got ${svgs.length}`);
  const images = [];
  for (const svg of svgs) {
    const r = await renderGray(svg, dpi);
    images.push({ width: r.width, height: r.height, data: await deflateAsync(r.gray, { level: 9 }) });
    await new Promise((resolve) => setImmediate(resolve)); // let Discord events through between pages
  }
  return { pdf: grayPdf(images, title), pages: svgs.length };
}

/** An 8-bit grayscale PNG, for previews and visual checks. */
export function grayPng(width: number, height: number, gray: Buffer): Buffer {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 255]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (t: string, body: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(t), body]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(tb));
    return Buffer.concat([len, tb, c]);
  };
  const ih = Buffer.alloc(13);
  ih.writeUInt32BE(width, 0);
  ih.writeUInt32BE(height, 4);
  ih[8] = 8;
  ih[9] = 0;
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) gray.copy(raw, y * (width + 1) + 1, y * width, (y + 1) * width);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
