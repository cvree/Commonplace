// Real glyph widths for the Dodo Daily fonts. Reads each bundled TTF's cmap + hmtx tables once, so wrapping
// measures text the way resvg will draw it (no guessing from character classes). Kerning is ignored, which only
// ever makes a line measure a hair wider than it draws: safe for wrapping.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("../../assets/fonts/", import.meta.url));

/** The faces the paper uses. `family` and `weight`/`style` are what the SVG asks resvg for. */
export const FACES = {
  masthead: { file: "BodoniModa-Bold.ttf", family: "Bodoni Moda", weight: 700, style: "normal" },
  head: { file: "Fraunces-Bold.ttf", family: "Fraunces", weight: 700, style: "normal" },
  headSemi: { file: "Fraunces-SemiBold.ttf", family: "Fraunces", weight: 600, style: "normal" },
  body: { file: "Lora-Regular.ttf", family: "Lora", weight: 400, style: "normal" },
  bodySemi: { file: "Lora-SemiBold.ttf", family: "Lora", weight: 600, style: "normal" },
  italic: { file: "Lora-Italic.ttf", family: "Lora", weight: 400, style: "italic" },
  sans: { file: "DMSans-Regular.ttf", family: "DM Sans", weight: 400, style: "normal" },
  sansSemi: { file: "DMSans-SemiBold.ttf", family: "DM Sans", weight: 600, style: "normal" },
  sansBold: { file: "DMSans-Bold.ttf", family: "DM Sans", weight: 700, style: "normal" },
  kicker: { file: "BarlowCondensed-SemiBold.ttf", family: "Barlow Condensed SemiBold", weight: 600, style: "normal" },
} as const;
export type Face = keyof typeof FACES;
export const PAPER_FONT_FILES = [...new Set(Object.values(FACES).map((f) => f.file))];

interface Metrics {
  unitsPerEm: number;
  advance: (cp: number) => number | null;
  fallback: number;
}

const cache = new Map<string, Metrics>();

/** Parse the bits of a TrueType file we need: units per em, cmap (format 4 or 12), and advance widths. */
export function parseFont(buf: Buffer): Metrics {
  const numTables = buf.readUInt16BE(4);
  const tables: Record<string, number> = {};
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    tables[buf.toString("latin1", rec, rec + 4)] = buf.readUInt32BE(rec + 8);
  }
  const head = tables.head!;
  const unitsPerEm = buf.readUInt16BE(head + 18);
  const hhea = tables.hhea!;
  const numHMetrics = buf.readUInt16BE(hhea + 34);
  const hmtx = tables.hmtx!;
  const adv = (gid: number) => buf.readUInt16BE(hmtx + Math.min(gid, numHMetrics - 1) * 4);
  // cmap: prefer a format 12 (full Unicode) subtable, else format 4.
  const cmap = tables.cmap!;
  const n = buf.readUInt16BE(cmap + 2);
  let f4 = -1;
  let f12 = -1;
  for (let i = 0; i < n; i++) {
    const platform = buf.readUInt16BE(cmap + 4 + i * 8);
    const enc = buf.readUInt16BE(cmap + 6 + i * 8);
    const off = cmap + buf.readUInt32BE(cmap + 8 + i * 8);
    const format = buf.readUInt16BE(off);
    if (format === 12 && (platform === 3 || platform === 0)) f12 = off;
    if (format === 4 && ((platform === 3 && enc === 1) || platform === 0)) f4 = off;
  }
  let glyph: (cp: number) => number;
  if (f12 >= 0) {
    const groups = buf.readUInt32BE(f12 + 12);
    glyph = (cp) => {
      let lo = 0;
      let hi = groups - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const g = f12 + 16 + mid * 12;
        const start = buf.readUInt32BE(g);
        const end = buf.readUInt32BE(g + 4);
        if (cp < start) hi = mid - 1;
        else if (cp > end) lo = mid + 1;
        else return buf.readUInt32BE(g + 8) + (cp - start);
      }
      return 0;
    };
  } else {
    const segX2 = buf.readUInt16BE(f4 + 6);
    const ends = f4 + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    glyph = (cp) => {
      if (cp > 0xffff) return 0;
      for (let i = 0; i < segX2 / 2; i++) {
        const end = buf.readUInt16BE(ends + i * 2);
        if (cp > end) continue;
        const start = buf.readUInt16BE(starts + i * 2);
        if (cp < start) return 0;
        const delta = buf.readInt16BE(deltas + i * 2);
        const ro = buf.readUInt16BE(ranges + i * 2);
        if (ro === 0) return (cp + delta) & 0xffff;
        const gAddr = ranges + i * 2 + ro + (cp - start) * 2;
        const g = buf.readUInt16BE(gAddr);
        return g === 0 ? 0 : (g + delta) & 0xffff;
      }
      return 0;
    };
  }
  const memo = new Map<number, number | null>();
  return {
    unitsPerEm,
    fallback: adv(0),
    advance: (cp) => {
      if (memo.has(cp)) return memo.get(cp)!;
      const g = glyph(cp);
      const v = g ? adv(g) : null;
      memo.set(cp, v);
      return v;
    },
  };
}

function metrics(face: Face): Metrics {
  const file = FACES[face].file;
  let m = cache.get(file);
  if (!m) {
    m = parseFont(readFileSync(DIR + file));
    cache.set(file, m);
  }
  return m;
}

/** True when the face has a glyph for every character (spaces always count). */
export function hasGlyphs(face: Face, s: string): boolean {
  const m = metrics(face);
  for (const ch of s) if (!/\s/.test(ch) && m.advance(ch.codePointAt(0)!) === null) return false;
  return true;
}

/** Width of `s` in points at `size`, optionally with letter spacing (points per character). */
export function measure(s: string, face: Face, size: number, tracking = 0): number {
  const m = metrics(face);
  let units = 0;
  let count = 0;
  for (const ch of s) {
    units += m.advance(ch.codePointAt(0)!) ?? m.fallback;
    count++;
  }
  return (units / m.unitsPerEm) * size + tracking * Math.max(0, count - 1);
}

/** Greedy word wrap by real widths. Returns lines; never cuts a word unless a single word is wider than the box. */
export function wrapText(text: string, face: Face, size: number, width: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let word of words) {
    while (measure(word, face, size) > width && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && measure(word.slice(0, cut), face, size) > width) cut--;
      if (line) lines.push(line), (line = "");
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (measure(next, face, size) <= width) line = next;
    else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}
