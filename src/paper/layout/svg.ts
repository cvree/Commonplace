// SVG building blocks for the paper: real-width text, paragraphs that report their height, rules and pencil lines.
// All measurements are points on a 612 × 792 US Letter page. Everything is drawn in grays only.
import { FACES, measure, wrapText, type Face } from "../metrics.js";

export const W = 612;
export const H = 792;
export const M = 36; // outer margin (≥ 32 pt)
export const CW = W - 2 * M;

export const INK = "#111111";
export const SOFT = "#4a4a4a";
export const MUTED = "#6e6e6e";
export const RULE = "#9a9a9a";
export const HAIR = "#c4c4c4";
export const SHADE = "#efefef";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Drop emoji and symbols the fonts can't draw; normalize quotes and spaces. */
export function printable(s: string): string {
  return s
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu, "")
    .replace(/<a?:\w+:\d+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface TextOpts {
  face?: Face;
  size?: number;
  fill?: string;
  anchor?: "start" | "middle" | "end";
  tracking?: number;
  rotate?: number;
}

export function text(x: number, y: number, s: string, o: TextOpts = {}): string {
  const f = FACES[o.face ?? "body"];
  const size = o.size ?? 10.5;
  const attrs = [
    `xml:space="preserve"`,
    `x="${x.toFixed(1)}"`,
    `y="${y.toFixed(1)}"`,
    `font-family="${f.family}"`,
    `font-size="${size}"`,
    `font-weight="${f.weight}"`,
    f.style === "italic" ? `font-style="italic"` : "",
    `fill="${o.fill ?? INK}"`,
    o.anchor && o.anchor !== "start" ? `text-anchor="${o.anchor}"` : "",
    o.tracking ? `letter-spacing="${o.tracking}"` : "",
  ].filter(Boolean);
  return `<text ${attrs.join(" ")}>${esc(printable(s))}</text>`;
}

/** Width of a string as drawn (alias for measure, with tracking). */
export function width(s: string, face: Face, size: number, tracking = 0): number {
  return measure(printable(s), face, size, tracking);
}

/** Shrink-to-fit for a single line: only used for short labels; body text reflows instead. */
export function fitSize(s: string, face: Face, size: number, maxW: number, min = size * 0.8): number {
  let z = size;
  while (z > min && width(s, face, z) > maxW) z -= 0.25;
  return z;
}

/** Cut one line to a width with an ellipsis (labels only). */
export function clip(s: string, face: Face, size: number, maxW: number): string {
  let t = printable(s);
  if (width(t, face, size) <= maxW) return t;
  while (t && width(`${t}…`, face, size) > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export interface Block {
  svg: string;
  height: number;
  lines: number;
  overflow: boolean;
}

/** A wrapped paragraph. Reports its height so callers can reflow (drop a paragraph) instead of shrinking type. */
export function para(x: number, y: number, w: number, s: string, o: TextOpts & { leading?: number; maxLines?: number } = {}): Block {
  const face = o.face ?? "body";
  const size = o.size ?? 10.5;
  const lead = o.leading ?? size * 1.36;
  let lines = wrapText(printable(s), face, size, w);
  let overflow = false;
  if (o.maxLines && lines.length > o.maxLines) {
    overflow = true;
    lines = lines.slice(0, o.maxLines);
  }
  const svg = lines.map((l, i) => text(o.anchor === "middle" ? x + w / 2 : o.anchor === "end" ? x + w : x, y + i * lead, l, { ...o, face, size })).join("");
  return { svg, height: lines.length * lead, lines: lines.length, overflow };
}

export function measurePara(s: string, w: number, face: Face, size: number, leading = size * 1.36): number {
  return wrapText(printable(s), face, size, w).length * leading;
}

export const line = (x1: number, y1: number, x2: number, y2: number, stroke = RULE, sw = 0.6, dash?: string) =>
  `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;

export const rect = (x: number, y: number, w: number, h: number, fill = "none", stroke = "none", sw = 0.6, rx = 0) =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${rx ? ` rx="${rx}"` : ""}/>`;

export const circle = (cx: number, cy: number, r: number, fill = "none", stroke = INK, sw = 0.8) =>
  `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;

/** Writable pencil lines. */
export function pencilLines(x: number, y: number, w: number, n: number, gap: number, stroke = HAIR): string {
  return Array.from({ length: n }, (_, i) => line(x, y + i * gap, x + w, y + i * gap, stroke, 0.6)).join("");
}

/** A small section kicker in condensed caps with a rule below it ("NATURAL HISTORY ——— 3"). */
export function folio(kicker: string, page: number): string {
  return [text(M, M + 10, kicker.toUpperCase(), { face: "kicker", size: 11, tracking: 0.4 }), text(W - M, M + 10, String(page), { face: "headSemi", size: 12, anchor: "end" }), line(M, M + 17, W - M, M + 17, INK, 0.8)].join("");
}

export function page(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/>${body}</svg>`;
}
