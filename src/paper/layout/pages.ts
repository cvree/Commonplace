// The four pages of Dodo Daily, drawn from a typed Issue. Page 1: the planner. Page 2: the newspaper. Page 3: the
// story you'll retell and the word hunt. Page 4: pencil games, with every answer upside down behind the fold.
// Layout reflows or drops lower-priority material before it ever shrinks body type, and never adds a page.
import { seeded } from "../../puzzles.js";
import { measure, wrapText, type Face } from "../metrics.js";
import type { FigureSpec, Issue, Listing, MainGame, Story } from "../types.js";
import { countyMap, dodo, drawing, santaAnaMap, weatherIcon } from "./drawings.js";
import { qrSvg } from "./qr.js";
import { huntLabel } from "../vocab.js";
import { circle, clip, CW, folio, H, HAIR, INK, line, M, MUTED, page, para, pencilLines, printable, rect, RULE, SHADE, SOFT, text, W, width } from "./svg.js";

const BOTTOM = H - M; // 756
const BODY: Face = "body";
const BODY_SIZE = 10.5;
const LEAD = 14.2;

// ───────── page 1: the planner ─────────

function planner(issue: Issue): string {
  const p = issue.planner;
  const o: string[] = [];
  const rnd = seeded(`bird:${issue.issueId}`);
  // Masthead: printed once, here.
  o.push(line(M, M, W - M, M, INK, 1.4));
  o.push(dodo(M + 2, M + 10, 0.82, (["read", "pencil", "wave"] as const)[Math.floor(rnd() * 3)]));
  o.push(text(M + 66, M + 58, "Dodo Daily", { face: "masthead", size: 50 }));
  o.push(text(W - M, M + 26, p.dateLine, { face: "sansBold", size: 10.5, anchor: "end" }));
  o.push(text(W - M, M + 44, p.place, { face: "italic", size: 10, anchor: "end", fill: SOFT }));
  o.push(line(M, M + 70, W - M, M + 70, INK, 1.2), line(M, M + 73, W - M, M + 73, INK, 0.5));
  // Forecast strip.
  let y = M + 92;
  if (p.forecast.length) {
    p.forecast.slice(0, 2).forEach((f, i) => {
      const s = `${f.summary}  ${f.high}° / ${f.low}°`;
      if (i === 0) {
        o.push(weatherIcon(f.icon, M + 8, y - 3.5, 6.5));
        o.push(text(M + 22, y, f.label, { face: "sansSemi", size: 9.5 }), text(M + 58, y, s, { face: "sans", size: 9.5 }));
        if (f.note) o.push(text(M + 58 + width(s, "sans", 9.5) + 10, y, f.note, { face: "sansSemi", size: 8.5, fill: SOFT }));
      } else {
        o.push(text(W - M, y, s, { face: "sans", size: 9.5, anchor: "end" }), text(W - M - width(s, "sans", 9.5) - 10, y, f.label, { face: "sansSemi", size: 9.5, anchor: "end" }));
        if (f.note && !p.forecast[0]!.note) o.push(text(W - M, y + 11, f.note, { face: "sansSemi", size: 8, anchor: "end", fill: SOFT }));
      }
    });
  } else o.push(text(M, y, "Forecast unavailable this morning", { face: "italic", size: 9, fill: MUTED }));
  o.push(line(M, M + 104, W - M, M + 104, RULE, 0.6));

  const LX = M;
  const LW = 246;
  const RX = 312;
  const RW = W - M - RX;
  o.push(line(297, M + 118, 297, BOTTOM - 26, HAIR, 0.6));

  // Left: three goals.
  y = M + 140;
  o.push(text(LX, y, "Three goals", { face: "head", size: 21 }));
  y += 22;
  p.goals.forEach((g, i) => {
    o.push(circle(LX + 7, y - 3.5, 7, INK, INK, 0.5), text(LX + 7, y, String(i + 1), { face: "sansBold", size: 8.5, fill: "#ffffff", anchor: "middle" }));
    if (g.text) {
      o.push(text(LX + 20, y, clip(g.text, "sansSemi", 10.5, LW - 22), { face: "sansSemi", size: 10.5 }));
      if (g.pageLine) o.push(text(LX + 20, y + 16, "Current page", { face: "italic", size: 9.5, fill: SOFT }), line(LX + 84, y + 17, LX + 150, y + 17, RULE, 0.6));
      else if (g.prompt) o.push(text(LX + 20, y + 16, clip(g.prompt, "italic", 9.5, LW - 22), { face: "italic", size: 9.5, fill: SOFT }));
      o.push(line(LX + 20, y + 36, LX + LW, y + 36, HAIR, 0.6));
    } else {
      o.push(line(LX + 20, y + 2, LX + LW, y + 2, HAIR, 0.6), line(LX + 20, y + 24, LX + LW, y + 24, HAIR, 0.6));
    }
    y += 54;
  });
  // To do: about eight checkable rows, a few prefilled with real open tasks.
  y += 8;
  o.push(text(LX, y, "To do", { face: "head", size: 21 }));
  y += 22;
  for (let i = 0; i < 8; i++) {
    o.push(circle(LX + 5, y - 3.5, 4.3, "none", INK, 0.8));
    const t = p.tasks[i];
    if (t) o.push(text(LX + 18, y, clip(t.text, BODY, 10, LW - 20), { face: BODY, size: 10 }));
    o.push(line(LX + 18, y + 5, LX + LW, y + 5, HAIR, 0.6));
    y += 23.5;
  }
  // Gym and skin.
  y += 10;
  o.push(text(LX, y, "Gym", { face: "head", size: 21 }));
  y += 19;
  o.push(text(LX, y, "Workout", { face: "sans", size: 9, fill: SOFT }), line(LX + 44, y + 2, LX + LW, y + 2, HAIR, 0.6));
  y += 20;
  o.push(line(LX, y, LX + LW, y, HAIR, 0.6));
  y += 20;
  o.push(text(LX, y, "Effort", { face: "sansSemi", size: 9 }));
  for (let i = 1; i <= 10; i++) {
    const cx = LX + 50 + (i - 1) * 19.6;
    o.push(circle(cx, y - 3.2, 7.4, "none", INK, 0.7), text(cx, y, String(i), { face: "sans", size: 7.5, anchor: "middle" }));
  }
  y += 22;
  o.push(text(LX, y, "Skin log", { face: "sansSemi", size: 9 }), text(LX + 50, y, "What changed since yesterday?", { face: "italic", size: 9.5, fill: SOFT }));
  y += 18;
  o.push(line(LX, y, LX + LW, y, HAIR, 0.6));

  // Right: schedule, coming up, notes.
  let ry = M + 140;
  o.push(text(RX, ry, "Schedule", { face: "head", size: 21 }));
  ry += 12;
  const rowH = 25;
  p.schedule.forEach((r, i) => {
    const top = ry + i * rowH;
    if (i % 2 === 0) o.push(rect(RX, top, RW, rowH, SHADE));
    o.push(line(RX, top + rowH, RX + RW, top + rowH, HAIR, 0.6), line(RX + 52, top, RX + 52, top + rowH, HAIR, 0.6));
    if (r.time) o.push(text(RX + 4, top + 16, r.time, { face: "sansSemi", size: 9 }));
    if (r.text) o.push(text(RX + 60, top + 16, clip(r.text, BODY, 10, RW - 64), { face: BODY, size: 10 }));
  });
  ry += p.schedule.length * rowH + 32;
  o.push(text(RX, ry, "Coming up", { face: "head", size: 21 }));
  ry += 20;
  for (let i = 0; i < 3; i++) {
    const c = p.coming[i];
    if (c) {
      o.push(text(RX, ry, c.day, { face: "sansSemi", size: 9 }));
      o.push(text(RX + 48, ry, clip(`${c.time ? `${c.time}   ` : ""}${c.text}`, BODY, 10, RW - 50), { face: BODY, size: 10 }));
    }
    o.push(line(RX, ry + 6, RX + RW, ry + 6, HAIR, 0.6));
    ry += 22;
  }
  ry += 30;
  o.push(text(RX, ry, "Notes & thoughts", { face: "head", size: 21 }));
  ry += 26;
  while (ry <= BOTTOM - 34) {
    o.push(line(RX, ry, RX + RW, ry, HAIR, 0.6));
    ry += 23;
  }
  // Footer strip.
  o.push(line(M, BOTTOM - 18, W - M, BOTTOM - 18, RULE, 0.6));
  if (p.footer) {
    if (issue.sunday) {
      o.push(text(M, BOTTOM - 2, p.footer.label, { face: "headSemi", size: 11 }));
      const lx = M + width(p.footer.label, "headSemi", 11) + 14;
      const s = clip(p.footer.parts[0] ?? "", "italic", 9.5, 250);
      o.push(text(lx, BOTTOM - 2, s, { face: "italic", size: 9.5, fill: SOFT }), line(lx + width(s, "italic", 9.5) + 10, BOTTOM, W - M, BOTTOM, HAIR, 0.6));
    } else {
      o.push(text(M, BOTTOM - 2, p.footer.label, { face: "italic", size: 9, fill: SOFT }));
      let fx = M + width(p.footer.label, "italic", 9) + 18;
      for (const part of p.footer.parts) {
        const s = clip(part, "sansSemi", 9, W - M - fx);
        o.push(text(fx, BOTTOM - 2, s, { face: "sansSemi", size: 9 }));
        fx += width(s, "sansSemi", 9) + 18;
      }
    }
  }
  if (issue.sampleNote) o.push(text(W / 2, H - 14, issue.sampleNote, { face: "sans", size: 7, fill: MUTED, anchor: "middle" }));
  return page(o.join(""));
}

// ───────── shared story pieces ─────────

interface Flowed {
  lines: { text: string; gap: boolean }[];
}

/** Wrap paragraphs into lines for a column width. `gap` marks a paragraph break (half a line of space). */
function flow(paragraphs: string[], w: number): Flowed {
  const lines: Flowed["lines"] = [];
  paragraphs.forEach((p, i) => {
    const ls = wrapText(printable(p), BODY, BODY_SIZE, w);
    ls.forEach((t, k) => lines.push({ text: t, gap: i > 0 && k === 0 }));
  });
  return { lines };
}

/**
 * Wrap paragraphs beside a side column: lines are `w1` wide until they pass `switchY` (the column's bottom), then
 * the rest of the text, mid-paragraph included, rewraps at the full width `w2`.
 */
function flowAround(paragraphs: string[], w1: number, w2: number, startY: number, switchY: number): Flowed {
  const lines: Flowed["lines"] = [];
  let yy = startY;
  let wide = false;
  paragraphs.forEach((p, i) => {
    let rest = printable(p);
    let first = true;
    while (rest) {
      if (first && i > 0) yy += LEAD * 0.45;
      const w = wide ? w2 : w1;
      const ls = wrapText(rest, BODY, BODY_SIZE, w);
      if (wide) {
        ls.forEach((t, k) => lines.push({ text: t, gap: i > 0 && first && k === 0 }));
        yy += ls.length * LEAD;
        break;
      }
      // Take lines at the narrow width until the column ends, then rewrap what's left.
      let k = 0;
      while (k < ls.length && yy - LEAD < switchY) {
        lines.push({ text: ls[k]!, gap: i > 0 && first && k === 0 });
        yy += LEAD;
        k++;
      }
      if (k >= ls.length) break;
      wide = true;
      rest = ls.slice(k).join(" ");
      first = k === 0 ? first : false;
    }
  });
  return { lines };
}

function linesHeight(lines: Flowed["lines"]): number {
  return lines.reduce((h, l) => h + LEAD + (l.gap ? LEAD * 0.45 : 0), 0);
}

function drawLines(lines: Flowed["lines"], x: number, y: number): { svg: string; end: number } {
  let yy = y;
  const out: string[] = [];
  for (const l of lines) {
    if (l.gap) yy += LEAD * 0.45;
    out.push(text(x, yy, l.text, { face: BODY, size: BODY_SIZE }));
    yy += LEAD;
  }
  return { svg: out.join(""), end: yy };
}

function headline(s: Story, x: number, y: number, w: number, size: number): { svg: string; end: number } {
  const out: string[] = [];
  let z = size;
  let hl = wrapText(printable(s.headline), "head", z, w);
  while (hl.length > 2 && z > size - 6) {
    z -= 1;
    hl = wrapText(printable(s.headline), "head", z, w);
  }
  let yy = y;
  for (const l of hl) {
    out.push(text(x, yy, l, { face: "head", size: z }));
    yy += z * 1.08;
  }
  if (s.dek) {
    yy += 2;
    const d = para(x, yy, w, s.dek, { face: "italic", size: 11.5, leading: 15, fill: SOFT });
    out.push(d.svg);
    yy += d.height;
    return { svg: out.join(""), end: yy + 6 };
  }
  // No dek: end just below the last line's descenders instead of a full line further down.
  return { svg: out.join(""), end: yy - z * 1.08 + z * 0.32 + 8 };
}

function figureSvg(f: FigureSpec, x: number, y: number, w: number, h: number): string {
  switch (f.kind) {
    case "number":
      // Number near the top of its box; the caption sits right under it.
      return [text(x + w / 2, y + 44, f.value, { face: "head", size: 40, anchor: "middle" }), para(x + 6, y + 62, w - 12, f.caption, { face: BODY, size: 9.5, leading: 12.5, anchor: "middle" }).svg].join("");
    case "bars": {
      const out = [text(x, y + 10, f.title, { face: "sansSemi", size: 8.5 })];
      const max = Math.max(...f.bars.map((b) => b.value));
      const bh = Math.min(14, (h - 22) / f.bars.length - 4);
      f.bars.forEach((b, i) => {
        const by = y + 22 + i * (bh + 4);
        const bw = ((w - 110) * b.value) / max;
        out.push(text(x, by + bh - 3, b.label, { face: "sans", size: 8.5 }), rect(x + 72, by, bw, bh, i === 0 ? "#555555" : "#bdbdbd"), text(x + 76 + bw, by + bh - 3, b.display, { face: "sansSemi", size: 8.5 }));
      });
      return out.join("");
    }
    case "map":
      return f.place === "santa-ana" ? santaAnaMap(x, y, w, h - 14) + text(x, y + h, f.caption, { face: "sans", size: 8, fill: SOFT }) : "";
    case "drawing": {
      const out = [rect(x, y, w, h, "#f4f4f4"), drawing(f.id, x + 6, y + 6, w - 12)];
      for (const l of f.labels ?? []) out.push(text(x + l.x * w, y + l.y * h, l.text, { face: "sansBold", size: 8 }));
      if (f.caption) out.push(text(x + 8, y + h - 8, f.caption, { face: "sans", size: 8, fill: SOFT }));
      return out.join("");
    }
  }
}

function credit(s: Story): string {
  const src = s.sources[0];
  if (!src) return "";
  const bits = [s.qr?.label ?? "", src.name, s.freshness === "current" && src.date ? src.date : ""].filter(Boolean);
  return [...new Set(bits)].join("  ·  ");
}

function aside(s: Story, x: number, y: number, w: number): { svg: string; end: number } {
  if (!s.aside) return { svg: "", end: y };
  const out = [line(x, y, x + w, y, HAIR, 0.6), text(x, y + 16, s.aside.title.toUpperCase(), { face: "kicker", size: 10.5, tracking: 0.4 })];
  const kx = x + width(s.aside.title.toUpperCase(), "kicker", 10.5, 0.4) + 10;
  const pr = para(kx, y + 16, w - (kx - x), s.aside.prompt, { face: BODY, size: 10, leading: 13 });
  out.push(pr.svg);
  let end = y + 16 + pr.height;
  if (s.aside.answerLine) {
    out.push(text(kx, end + 4, s.aside.answerLine, { face: "sansSemi", size: 9.5 }));
    end += 18;
  }
  if (s.aside.answer) out.push(text(x + w, end + 2, "Answer on page 4", { face: "italic", size: 8, fill: MUTED, anchor: "end" }));
  return { svg: out.join(""), end: end + 8 };
}

// ───────── page 2: the newspaper ─────────

function newspaper(issue: Issue): { svg: string; secondShown: boolean } {
  const s = issue.news.lead;
  const o: string[] = [folio(s.kicker, 2)];
  let y = M + 56;
  const h = headline(s, M, y, CW, 31);
  o.push(h.svg);
  y = h.end + 6;
  const colW = (CW - 18) / 2;
  const hasFig = s.figure && s.figure.kind !== "drawing";
  const figH = hasFig ? (s.figure!.kind === "bars" ? 120 : s.figure!.kind === "map" ? 150 : 74) : 0;
  // Reflow: drop middle paragraphs (never the first or the last) until the story fits the space above the listings.
  const listingSpace = issue.news.listings.length ? 210 : issue.news.second ? 200 : 60;
  const limit = BOTTOM - listingSpace - (s.aside ? 50 : 0) - 26;
  let paras = [...s.paragraphs];
  let cols: { a: Flowed["lines"]; b: Flowed["lines"] } = { a: [], b: [] };
  for (;;) {
    const f = flow(paras, colW);
    // Balance: find the smallest column height that fits everything with the figure atop column 2.
    let lo = 0;
    let hi = f.lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const restH = linesHeight(f.lines.slice(mid)) + (hasFig ? figH + 10 : 0);
      if (restH <= linesHeight(f.lines.slice(0, mid))) hi = mid;
      else lo = mid + 1;
    }
    // No widow (column 2 opening on a paragraph's last line) and no orphan (column 1 ending on a paragraph's first).
    const last = (i: number) => i + 1 >= f.lines.length || f.lines[i + 1]!.gap;
    if (lo > 1 && lo < f.lines.length && last(lo) && !f.lines[lo]!.gap) lo -= 1;
    if (lo > 1 && lo < f.lines.length && f.lines[lo - 1]!.gap) lo -= 1;
    cols = { a: f.lines.slice(0, lo), b: f.lines.slice(lo) };
    if (cols.b[0]) cols.b[0] = { ...cols.b[0], gap: false };
    const colH = Math.max(linesHeight(cols.a), linesHeight(cols.b) + (hasFig ? figH + 10 : 0));
    if (y + colH <= limit || paras.length <= 2) break;
    paras = dropMiddle(paras);
  }
  const a = drawLines(cols.a, M, y + 10);
  let by = y + 10;
  if (hasFig) {
    o.push(figureSvg(s.figure!, M + colW + 18, y, colW, figH));
    by += figH + 10;
  }
  const b = drawLines(cols.b, M + colW + 18, by);
  o.push(a.svg, b.svg);
  y = Math.max(a.end, b.end) + 2;
  // Credit with QR on the right.
  const cr = credit(s);
  if (s.qr && issue.news.listings.length < 2) {
    o.push(qrSvg(s.qr.url, W - M - 46, y - 6, 46));
    o.push(text(M, y + 12, cr, { face: "sansSemi", size: 8.5 }));
    y += 44;
  } else {
    o.push(text(M, y + 10, cr, { face: "sansSemi", size: 8.5 }));
    y += 20;
  }
  const as = aside(s, M, y, CW);
  o.push(as.svg);
  y = as.end + 6;
  // Listings, then a short second piece if there's room for it.
  let secondShown = false;
  const floor = BOTTOM - (issue.news.brief ? 44 : 4);
  if (issue.news.listings.length) {
    o.push(line(M, y, W - M, y, INK, 0.8));
    y += 8;
    const n = issue.news.listings.length;
    const lw = n === 1 ? CW : (CW - 18) / 2;
    let end = y;
    issue.news.listings.forEach((l, i) => {
      const r = listing(l, M + i * (lw + 18), y, lw, floor - y);
      o.push(r.svg);
      end = Math.max(end, r.end);
    });
    if (n === 2) o.push(line(M + lw + 9, y + 6, M + lw + 9, end - 4, HAIR, 0.6));
    y = end + 10;
  }
  if (issue.news.second) {
    const s2 = issue.news.second;
    const cw2 = (CW - 18) / 2;
    const hl = wrapText(printable(s2.headline), "head", 20, CW).length;
    // Try the first two paragraphs, then just the first, so a short page still gets its second piece.
    for (const count of [3, 2, 1]) {
      if (count > s2.paragraphs.length) continue;
      let f2 = flow(s2.paragraphs.slice(0, count), cw2);
      // A short piece reads better across the full width than split mid-sentence into two columns.
      const wide = f2.lines.length <= 5;
      if (wide) f2 = flow(s2.paragraphs.slice(0, count), CW);
      const half = wide ? f2.lines.length : Math.ceil(f2.lines.length / 2);
      const need = 26 + hl * 22 + linesHeight(f2.lines.slice(0, half)) + 24;
      if (y + need > floor) continue;
      secondShown = true;
      o.push(line(M, y, W - M, y, INK, 0.8));
      o.push(text(M, y + 20, `ALSO  ·  ${s2.kicker}`, { face: "kicker", size: 10.5, tracking: 0.4 }));
      const h2 = headline({ ...s2, dek: undefined }, M, y + 44, CW, 20);
      o.push(h2.svg);
      const l2 = f2.lines.slice(half);
      if (l2[0]) l2[0] = { ...l2[0], gap: false };
      const a2 = drawLines(f2.lines.slice(0, half), M, h2.end + 6);
      const b2 = drawLines(l2, M + cw2 + 18, h2.end + 6);
      o.push(a2.svg, b2.svg);
      if (s2.sources[0]) o.push(text(M, Math.max(a2.end, b2.end) + 6, s2.sources[0].name, { face: "sansSemi", size: 8.5 }));
      break;
    }
  }
  // No second piece: a compact "later this week" list fills the space with more things to do.
  if (!secondShown && issue.news.later?.length && y + 50 <= floor) {
    o.push(line(M, y, W - M, y, INK, 0.8));
    o.push(text(M, y + 20, "LATER THIS WEEK", { face: "kicker", size: 10.5, tracking: 0.4 }));
    let ly = y + 40;
    for (const e of issue.news.later) {
      if (ly > floor - 4) break;
      o.push(text(M, ly, e.when, { face: "sansSemi", size: 9 }));
      const right = [e.town, e.price].filter(Boolean).join(" · ");
      o.push(text(W - M, ly, right, { face: "sans", size: 9, fill: SOFT, anchor: "end" }));
      o.push(text(M + 76, ly, clip(e.title, BODY, 10.5, CW - 86 - width(right, "sans", 9)), { face: BODY, size: 10.5 }));
      ly += 17;
    }
    y = ly;
  }
  if (issue.news.brief) {
    const label = "CSUCI ESPORTS · CLUB IDEA";
    const lx = M + width(label, "kicker", 10, 0.4) + 10;
    const bl = wrapText(printable(issue.news.brief.line), BODY, 9.5, W - M - lx).slice(0, 2);
    const top = BOTTOM - 8 - bl.length * 12.5;
    o.push(line(M, top, W - M, top, HAIR, 0.6));
    o.push(text(M, top + 15, label, { face: "kicker", size: 10, tracking: 0.4 }));
    bl.forEach((t, i) => o.push(text(lx, top + 15 + i * 12.5, t, { face: BODY, size: 9.5 })));
  }
  return { svg: page(o.join("")), secondShown };
}

function listing(l: Listing, x: number, y: number, w: number, maxH: number): { svg: string; end: number } {
  const o: string[] = [];
  const kick = `${l.when}   ·   ${l.price.toUpperCase()}`;
  o.push(text(x, y + 14, clip(kick, "kicker", 10.5, w), { face: "kicker", size: 10.5, tracking: 0.4 }));
  const t = para(x, y + 38, w, l.title, { face: "head", size: 18, leading: 20 });
  o.push(t.svg);
  let yy = y + 38 + t.height;
  const blurb = `${l.venue ? `${l.venue}. ` : ""}${l.blurb}`;
  const qrRoom = l.url ? 58 : 0;
  const lines = Math.max(2, Math.floor((maxH - (yy - y) - qrRoom - 8) / 13.5));
  const b = para(x, yy + 2, w, blurb, { face: BODY, size: 10, leading: 13.5, maxLines: lines });
  if (b.overflow) {
    // Never print a cut-off sentence: keep only whole sentences that fit.
    const sentences = blurb.match(/[^.!?]+[.!?]+/g) ?? [blurb];
    let keep = "";
    for (const sn of sentences) {
      const next = `${keep}${sn}`;
      if (wrapText(printable(next), BODY, 10, w).length > lines) break;
      keep = next;
    }
    o.push(para(x, yy + 2, w, keep || sentences[0]!, { face: BODY, size: 10, leading: 13.5, maxLines: lines }).svg);
  } else o.push(b.svg);
  yy += Math.min(b.height, lines * 13.5) + 8;
  if (l.url) {
    o.push(qrSvg(l.url, x - 4, yy, 52));
    o.push(text(x + 54, yy + 30, l.qrLabel ?? "Details", { face: "sansSemi", size: 9 }));
    yy += 54;
  }
  return { svg: o.join(""), end: yy };
}

// ───────── page 3: the story and the word hunt ─────────

function discover(issue: Issue): string {
  const s = issue.discover.story;
  const hunt = issue.discover.hunt;
  const o: string[] = [folio(s.kicker, 3)];
  const figW = 186;
  const textW = CW - figW - 18;
  const y0 = M + 56;
  let h = headline(s, M, y0, textW, 29);
  let y = h.end + 4;
  const huntTop = 430;
  // Figure column first, so we know whether the aside fits under it and frees room for the whole story.
  const col: string[] = [];
  const fx = W - M - figW;
  let fy = M + 40;
  if (s.figure) {
    const fh = s.figure.kind === "drawing" ? 146 : s.figure.kind === "bars" ? 130 : 104;
    col.push(figureSvg(s.figure, fx, fy, figW, fh));
    fy += fh + 10;
  }
  // QR with its label and the source beside it, so the column ends early and the story can widen below it.
  const src = s.sources.map((x) => x.name).join(" / ");
  if (s.qr) {
    col.push(qrSvg(s.qr.url, fx, fy, 54));
    const lab = para(fx + 60, fy + 14, figW - 60, s.qr.label, { face: "sansSemi", size: 9, leading: 11.5 });
    const sp = para(fx + 60, fy + 16 + lab.height, figW - 60, src, { face: "sans", size: 8, leading: 10, fill: SOFT });
    col.push(lab.svg, sp.svg);
    fy += Math.max(58, 16 + lab.height + sp.height) + 8;
  } else {
    const sp = para(fx, fy + 10, figW, src, { face: "sansSemi", size: 8, leading: 10, fill: SOFT });
    col.push(sp.svg);
    fy += 10 + sp.height + 8;
  }
  const sideAside = s.aside ? aside(s, fx, fy, figW) : null;
  const asideInColumn = Boolean(sideAside && sideAside.end <= huntTop - 14);
  if (asideInColumn) col.push(sideAside!.svg);
  o.push(col.join(""));

  // The body wraps beside the figure column, then runs full width beneath it.
  const colBottom = asideInColumn ? sideAside!.end : fy;
  let startY = y + 10;
  const asideH = s.aside && !asideInColumn ? aside(s, M, 0, CW).end : 0;
  let paras = [...s.paragraphs];
  let f = flowAround(paras, textW, CW, startY, colBottom);
  const over = () => Math.max(startY + linesHeight(f.lines), colBottom + 4) > huntTop - 8 - asideH;
  // Too long: drop the dek before any paragraph (it only summarizes), then middle paragraphs.
  if (over() && s.dek) {
    h = headline({ ...s, dek: undefined }, M, y0, textW, 29);
    y = h.end + 4;
    startY = y + 10;
    f = flowAround(paras, textW, CW, startY, colBottom);
  }
  while (over() && paras.length > 2) {
    paras = dropMiddle(paras);
    f = flowAround(paras, textW, CW, startY, colBottom);
  }
  o.push(h.svg);
  const body = drawLines(f.lines, M, startY);
  o.push(body.svg);
  if (s.aside && !asideInColumn) o.push(aside(s, M, Math.min(Math.max(body.end, colBottom + 4), huntTop - 8 - asideH), CW).svg);
  // Word hunt.
  y = huntTop;
  o.push(line(M, y - 8, W - M, y - 8, INK, 0.8));
  const titles: Record<string, string> = { saved: "Find the words you saved", clues: "Find it, then define it", message: "The leftover message", definitions: "Guess first, then find" };
  const rules: Record<string, string> = {
    saved: "Look in all eight directions. Cover the list for the first minute and start with the clues.",
    clues: "Find every word in all eight directions. Then write what four of them mean; check under the fold.",
    message: "Find the words in any direction and strike their letters. The circled letters nobody used spell a word, left to right, top to bottom.",
    definitions: "The list is only definitions. Work out each word, then find it in any direction.",
  };
  o.push(text(M, y + 18, titles[hunt.mode]!, { face: "head", size: 22 }));
  o.push(text(W - M, y + 18, `____ / ${hunt.entries.length}${hunt.mode === "message" ? " + 1" : ""}`, { face: "sansBold", size: 11, anchor: "end" }));
  o.push(para(M, y + 34, CW, rules[hunt.mode]!, { face: "italic", size: 9.5, leading: 12, fill: SOFT }).svg);
  const gy = y + 58;
  const cell = Math.min(16.5, (BOTTOM - gy - 4) / hunt.size);
  const circled = new Set((hunt.circled ?? []).map(([r, c]) => `${r},${c}`));
  hunt.grid.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const cx = M + 6 + c * cell + cell / 2;
      const cy = gy + r * cell + cell / 2;
      if (circled.has(`${r},${c}`)) o.push(circle(cx, cy, cell * 0.44, "none", INK, 0.7));
      o.push(text(cx, cy + 3.8, ch, { face: "sansSemi", size: 10.5, anchor: "middle" }));
    }),
  );
  const gw = hunt.size * cell + 12;
  const lx = M + gw + 14;
  const lw = W - M - lx;
  o.push(line(lx - 8, gy - 4, lx - 8, BOTTOM - 2, HAIR, 0.6));
  let ly = gy + 6;
  const two = (items: string[], face: Face = BODY) => {
    const colW = (lw - 8) / 2;
    const rows = Math.ceil(items.length / 2);
    items.forEach((it, i) => o.push(text(lx + (i >= rows ? colW + 8 : 0), ly + (i % rows) * 15, clip(it, face, 10, colW), { face, size: 10 })));
    ly += rows * 15 + 8;
  };
  if (hunt.mode === "definitions") {
    o.push(text(lx, ly + 6, "Definitions", { face: "head", size: 14 }));
    ly += 24;
    hunt.entries.forEach((e, i) => {
      const d = para(lx, ly, lw, `${i + 1}. ${e.clue ?? e.term} (${e.token.length})`, { face: BODY, size: 9.5, leading: 12 });
      o.push(d.svg);
      ly += d.height + 2;
    });
  } else {
    const saved = hunt.entries.filter((e) => e.saved).map((e) => huntLabel(e.term, e.token));
    const other = hunt.entries.filter((e) => !e.saved).map((e) => huntLabel(e.term, e.token));
    if (saved.length) {
      o.push(text(lx, ly + 6, "From your saves", { face: "head", size: 14 }));
      ly += 22;
      two(saved);
    }
    if (other.length) {
      o.push(text(lx, ly + 6, saved.length ? "New today" : "Words to find", { face: "head", size: 14 }));
      ly += 22;
      two(other);
    }
    if (hunt.entries.some((e) => e.token.length < e.term.replace(/[^A-Za-z]/g, "").length)) {
      o.push(para(lx, ly, lw, "For a phrase, only the part in capitals is hidden.", { face: "italic", size: 8.5, leading: 11, fill: MUTED }).svg);
      ly += 14;
    }
    o.push(line(lx, ly, W - M, ly, HAIR, 0.6));
    ly += 18;
    if (hunt.mode === "message") {
      o.push(text(lx, ly, "Leftover word", { face: "head", size: 14 }));
      ly += 22;
      const n = (hunt.message ?? "").length;
      const bw = Math.min(22, (lw - 4) / n);
      for (let i = 0; i < n; i++) o.push(line(lx + i * bw, ly, lx + i * bw + bw - 5, ly, INK, 0.8));
      ly += 16;
      if (hunt.messageHint) o.push(para(lx, ly, lw, `Hint: ${hunt.messageHint}`, { face: "italic", size: 9.5, leading: 12, fill: SOFT }).svg);
    } else if (hunt.mode === "clues") {
      o.push(text(lx, ly, "What do they mean?", { face: "head", size: 14 }));
      ly += 18;
      hunt.entries.filter((e) => e.clue).slice(0, 4).forEach((e) => {
        o.push(text(lx, ly, clip(e.term, "sansSemi", 9, 90), { face: "sansSemi", size: 9 }), line(lx + 92, ly + 2, W - M, ly + 2, HAIR, 0.6));
        ly += 18;
      });
    } else if (hunt.questions.length) {
      o.push(text(lx, ly, "Can you name it?", { face: "head", size: 14 }));
      ly += 18;
      hunt.questions.forEach((q, i) => {
        const d = para(lx, ly, lw, `${i + 1}. ${q.q}.`, { face: BODY, size: 9.5, leading: 12 });
        o.push(d.svg);
        ly += d.height + 3;
      });
    }
  }
  o.push(text(W - M, BOTTOM, "Answers under the fold on page 4.", { face: "italic", size: 8, fill: MUTED, anchor: "end" }));
  return page(o.join(""));
}

// ───────── page 4: pencil games and the fold ─────────

function mainGame(g: MainGame, y: number): { svg: string; end: number } {
  const o: string[] = [];
  const b = g.body;
  switch (b.kind) {
    case "macros": {
      o.push(text(M, y, "FOOD & SERVING", { face: "sansBold", size: 8.5 }), text(352, y, "PROTEIN (g)", { face: "sansBold", size: 8.5 }), text(470, y, "CALORIES", { face: "sansBold", size: 8.5 }));
      o.push(line(M, y + 6, W - M, y + 6, INK, 0.6));
      y += 22;
      b.foods.forEach((f, i) => {
        o.push(text(M, y, String(i + 1), { face: "sansBold", size: 9.5 }));
        const name = printable(f.name);
        o.push(text(M + 16, y, name, { face: BODY, size: 10 }));
        o.push(text(M + 16 + width(name, BODY, 10) + 6, y, clip(`· ${f.serving}`, "sans", 8.5, 330 - 16 - width(name, BODY, 10) - 10), { face: "sans", size: 8.5, fill: SOFT }));
        o.push(line(352, y + 2, 440, y + 2, RULE, 0.6), line(470, y + 2, W - M, y + 2, RULE, 0.6));
        y += 19.5;
      });
      return { svg: o.join(""), end: y - 6 };
    }
    case "deduction": {
      const bw = (CW - 4 * 14) / b.slots;
      for (let i = 0; i < b.slots; i++) {
        const x = M + i * (bw + 14);
        o.push(rect(x, y, bw, 28, "none", INK, 0.9), text(x + bw / 2, y + 18, String(i + 1), { face: "sansBold", size: 11, anchor: "middle" }), line(x, y + 52, x + bw, y + 52, RULE, 0.6));
      }
      y += 70;
      o.push(text(M, y, `Items: ${b.items.join(", ")}`, { face: "sansSemi", size: 9 }));
      y += 16;
      const half = Math.ceil(b.clues.length / 2);
      const cw = (CW - 18) / 2;
      let ya = y;
      let yb = y;
      b.clues.forEach((c, i) => {
        const col = i < half ? 0 : 1;
        const d = para(M + col * (cw + 18) + 10, col ? yb : ya, cw - 10, c, { face: BODY, size: 10, leading: 13 });
        o.push(circle(M + col * (cw + 18) + 3, (col ? yb : ya) - 3.5, 1.6, INK, INK), d.svg);
        if (col) yb += d.height + 3;
        else ya += d.height + 3;
      });
      return { svg: o.join(""), end: Math.max(ya, yb) };
    }
    case "timeline":
      b.events.forEach((e) => {
        o.push(rect(M, y - 12, 18, 16, "none", INK, 0.8), text(M + 26, y, `${e.letter}`, { face: "sansBold", size: 10 }), text(M + 40, y, clip(e.label, BODY, 10.5, CW - 110), { face: BODY, size: 10.5 }), text(W - M - 46, y, "year", { face: "sans", size: 8, fill: MUTED }), line(W - M - 26, y + 2, W - M, y + 2, RULE, 0.6));
        y += 24;
      });
      return { svg: o.join(""), end: y - 8 };
    case "mystery": {
      const cw = (CW - 18) / 2;
      b.suspects.forEach((s, i) => {
        const x = M + (i % 2) * (cw + 18);
        const yy = y + Math.floor(i / 2) * 34;
        o.push(text(x, yy, s.name, { face: "sansBold", size: 10 }), para(x + 40, yy, cw - 40, s.note, { face: BODY, size: 9.5, leading: 12 }).svg);
      });
      y += Math.ceil(b.suspects.length / 2) * 34 + 6;
      b.clues.forEach((c, i) => {
        o.push(text(M, y, `${i + 1}`, { face: "sansBold", size: 10 }), text(M + 14, y, c, { face: BODY, size: 10.5 }));
        y += 16;
      });
      o.push(text(M, y + 6, "The culprit is", { face: "sansSemi", size: 9.5 }), line(M + 76, y + 8, M + 200, y + 8, RULE, 0.6));
      return { svg: o.join(""), end: y + 10 };
    }
    case "higherlower":
      b.pairs.forEach((p, i) => {
        o.push(text(M, y, String(i + 1), { face: "sansBold", size: 10 }));
        o.push(text(M + 14, y, "A", { face: "sansBold", size: 9.5 }), text(M + 26, y, clip(p.a, BODY, 10, 210), { face: BODY, size: 10 }));
        o.push(text(M + 254, y, "B", { face: "sansBold", size: 9.5 }), text(M + 266, y, clip(p.b, BODY, 10, 210), { face: BODY, size: 10 }));
        o.push(text(W - M, y, p.ask, { face: "italic", size: 9, fill: SOFT, anchor: "end" }));
        y += 22;
      });
      return { svg: o.join(""), end: y - 6 };
    case "wildcard": {
      if (b.variant === "impossible") {
        b.lines.forEach((l, i) => {
          o.push(text(M, y, "ABCD"[i]!, { face: "sansBold", size: 10 }));
          const d = para(M + 16, y, CW - 16, l, { face: BODY, size: 10.5, leading: 13.5 });
          o.push(d.svg);
          y += d.height + 6;
        });
        o.push(text(M, y + 6, "Impossible:", { face: "sansSemi", size: 9.5 }), line(M + 62, y + 8, M + 90, y + 8, RULE, 0.6), text(M + 104, y + 6, "Why:", { face: "sansSemi", size: 9.5 }), line(M + 132, y + 8, W - M, y + 8, RULE, 0.6));
        return { svg: o.join(""), end: y + 12 };
      }
      if (b.variant === "rebus") {
        const bw = (CW - 3 * 12) / 4;
        b.lines.forEach((l, i) => {
          const x = M + i * (bw + 12);
          o.push(rect(x, y, bw, 70, "none", INK, 0.8));
          const parts = l.split("\n");
          if (parts.length === 2) {
            o.push(text(x + bw / 2, y + 30, parts[0]!, { face: "sansBold", size: 12, anchor: "middle" }), line(x + 14, y + 37, x + bw - 14, y + 37, INK, 0.8), text(x + bw / 2, y + 54, clip(parts[1]!, "sansBold", 9.5, bw - 8), { face: "sansBold", size: parts[1]!.length > 14 ? 7.5 : 12, anchor: "middle" }));
          } else o.push(text(x + bw / 2, y + 42, clip(parts[0]!, "sansBold", 12, bw - 8), { face: "sansBold", size: 12, anchor: "middle" }));
          o.push(text(x, y + 84, String(i + 1), { face: "sansBold", size: 9 }), line(x + 10, y + 86, x + bw, y + 86, RULE, 0.6));
        });
        return { svg: o.join(""), end: y + 90 };
      }
      // Map.
      const dots = b.lines.filter((l) => !l.startsWith("clue|")).map((l) => {
        const [label, lat, lon] = l.split("|");
        return { label: label!, lat: Number(lat), lon: Number(lon) };
      });
      const clues = b.lines.filter((l) => l.startsWith("clue|")).map((l) => l.slice(5));
      o.push(countyMap(M, y - 8, 260, 150, dots, false));
      let cy = y + 6;
      clues.forEach((c, i) => {
        o.push(text(M + 278, cy, `${i + 1}`, { face: "sansBold", size: 10 }), para(M + 292, cy, CW - 292, c, { face: BODY, size: 10.5, leading: 13 }).svg);
        cy += 22;
      });
      o.push(text(M + 278, cy + 12, b.ask, { face: "sansSemi", size: 10 }));
      o.push(para(M + 278, cy + 32, CW - 278, "Town names are printed under the fold, so you can check your dots after.", { face: "italic", size: 8.5, leading: 11, fill: MUTED }).svg);
      return { svg: o.join(""), end: y + 146 };
    }
  }
}

function scratch(issue: Issue): { svg: string; scenes: number; quote: boolean } {
  const sp = issue.scratch;
  const o: string[] = [folio(sp.title, 4)];
  let y = M + 52;
  const g = sp.main;
  o.push(text(M, y, g.title, { face: "head", size: 26 }));
  if (g.score) o.push(text(W - M - 60, y, g.score, { face: "sansBold", size: 10.5, anchor: "end" }));
  o.push(dodo(W - M - 52, y - 32, 0.6, "pencil"));
  y += 16;
  const intro = para(M, y, CW - 70, g.intro, { face: "italic", size: 9.5, leading: 12, fill: SOFT });
  o.push(intro.svg);
  y += intro.height + 10;
  const mg = mainGame(g, y);
  o.push(mg.svg);
  y = mg.end + 10;
  o.push(line(M, y, W - M, y, INK, 0.8));

  // Fold block: measure first, so the games above know how much room they have.
  const foldLines = foldText(issue);
  const foldH = foldLines.length * 9.4 + 22;
  const foldTop = BOTTOM - foldH;

  // Middle row: conversions + math (left), grammar (right).
  const cw = (CW - 22) / 2;
  const top = y + 22;
  let ly = top;
  o.push(text(M, ly, sp.conversions.title, { face: "head", size: 17 }));
  ly += 14;
  o.push(text(M, ly, sp.conversions.note, { face: "italic", size: 8.8, fill: SOFT }));
  ly += 18;
  for (const r of sp.conversions.rows) {
    o.push(text(M, ly, r.from, { face: "sansSemi", size: 9.5 }), text(M + 74, ly, "=", { face: "sans", size: 9.5 }), line(M + 88, ly + 2, M + 170, ly + 2, RULE, 0.6), text(M + 176, ly, clip(r.unit, BODY, 9.5, 54), { face: BODY, size: 9.5 }));
    if (r.round && new Set(sp.conversions.rows.map((x) => x.round)).size > 1) o.push(text(M + cw, ly, r.round, { face: "sans", size: 7.5, fill: MUTED, anchor: "end" }));
    ly += 18;
  }
  ly += 8;
  o.push(text(M, ly, sp.math.title.toUpperCase(), { face: "kicker", size: 10.5, tracking: 0.4 }));
  ly += 14;
  const mq = para(M, ly, cw, sp.math.question, { face: BODY, size: 10, leading: 13 });
  o.push(mq.svg);
  ly += mq.height + 6;
  let bx = M;
  for (const bl of sp.math.blanks) {
    o.push(text(bx, ly, bl, { face: "sansSemi", size: 9.5 }));
    const lw2 = 70;
    o.push(line(bx + width(bl, "sansSemi", 9.5) + 4, ly + 2, bx + width(bl, "sansSemi", 9.5) + 4 + lw2, ly + 2, RULE, 0.6));
    bx += width(bl, "sansSemi", 9.5) + lw2 + 20;
  }
  ly += 8;
  // Grammar.
  const gx = M + cw + 22;
  let gy = top;
    o.push(text(gx, gy, sp.grammar.title, { face: "head", size: 17 }));
  gy += 14;
  o.push(text(gx, gy, "Underline the adjective. Circle the adverb.", { face: "italic", size: 8.8, fill: SOFT }));
  gy += 22;
  const sen = para(gx, gy, cw, sp.grammar.sentence, { face: BODY, size: 12, leading: 15 });
  o.push(sen.svg);
  gy += sen.height + 8;
  o.push(text(gx, gy, "Match each line to a device.", { face: "sansSemi", size: 9 }));
  gy += 14;
  o.push(text(gx, gy, sp.grammar.devices.join("    "), { face: "sansSemi", size: 8.8 }));
  gy += 18;
  for (const l of sp.grammar.lines) {
    o.push(line(gx, gy + 2, gx + 18, gy + 2, RULE, 0.6));
    const d = para(gx + 26, gy, cw - 26, l.text, { face: BODY, size: 10, leading: 12.5 });
    o.push(d.svg);
    gy += d.height + 7;
  }
  y = Math.max(ly, gy) + 2;
  o.push(line(gx - 11, top - 14, gx - 11, y - 6, HAIR, 0.6));
  o.push(line(M, y, W - M, y, INK, 0.8));
  y += 22;

  // Which word fits? Drop scenes (and then the quote) before shrinking anything.
  const scenes = [...sp.wordFit.scenes];
  const sceneH = (s: (typeof scenes)[number]) => measureLines(s.scene, CW - 18, 10.2) * 13 + 16;
  const savedW = width("SAVED", "kicker", 8.5, 0.4) + 10;
  const quoteText = sp.quote ? `“${sp.quote.text}”${sp.quote.by ? `  ${sp.quote.by}` : ""}` : "";
  const quoteH = sp.quote ? wrapText(printable(quoteText), "italic", 10, CW - savedW).length * 13 + 14 : 0;
  let useQuote = Boolean(sp.quote);
  const room = () => foldTop - 6 - y - 18 - scenes.reduce((h, s) => h + sceneH(s), 0) - (useQuote ? quoteH : 0);
  if (room() < 0) useQuote = false;
  while (room() < 0 && scenes.length > 2) scenes.pop();
  o.push(text(M, y, sp.wordFit.title, { face: "head", size: 17 }), text(W - M, y, "Circle one answer per scene.", { face: "italic", size: 8.8, fill: SOFT, anchor: "end" }));
  y += 18;
  scenes.forEach((s, i) => {
    o.push(text(M, y, String(i + 1), { face: "headSemi", size: 12 }));
    const d = para(M + 16, y, CW - 18, s.scene, { face: BODY, size: 10.2, leading: 13 });
    o.push(d.svg);
    y += d.height + 1;
    let cx = M + 16;
    s.choices.forEach((c, k) => {
      const lab = `${"ABC"[k]}  ${c}`;
      o.push(text(cx, y, "ABC"[k]!, { face: "sansBold", size: 9 }), text(cx + 11, y, c, { face: "sansSemi", size: 9 }));
      cx += width(lab, "sansSemi", 9) + 26;
    });
    y += 15;
  });
  if (useQuote && sp.quote) {
    y += 2;
    const q = para(M + savedW, y + 4, CW - savedW, quoteText, { face: "italic", size: 10, leading: 13, fill: SOFT });
    o.push(text(M, y + 4, "SAVED", { face: "kicker", size: 8.5, tracking: 0.4, fill: MUTED }), q.svg);
  }

  // The fold: a dashed line, a note, and every answer upside down beneath it.
  o.push(line(M, foldTop, W - M, foldTop, INK, 0.7, "4 3"), text(M, foldTop - 5, "FOLD HERE", { face: "sansBold", size: 7 }));
  const block: string[] = [];
  let fy = foldTop + 16;
  for (const l of foldLines) {
    block.push(text(M, fy, l.label, { face: "sansBold", size: 7.6 }), text(M + l.indent, fy, l.text, { face: "sans", size: 7.6 }));
    fy += 9.4;
  }
  const cy = (foldTop + BOTTOM) / 2 + 4;
  o.push(`<g transform="rotate(180 ${W / 2} ${cy.toFixed(1)})">${block.join("")}</g>`);
  return { svg: page(o.join("")), scenes: scenes.length, quote: useQuote };
}

function measureLines(s: string, w: number, size: number): number {
  return wrapText(printable(s), BODY, size, w).length;
}

/** The fold's lines: a bold label and wrapped answer text, measured with real widths. */
export function foldText(issue: Issue): { label: string; text: string; indent: number }[] {
  const out: { label: string; text: string; indent: number }[] = [];
  const indent = Math.max(...issue.fold.map((f) => measure(printable(f.label), "sansBold", 7.6))) + 8;
  for (const f of issue.fold) {
    const lines = wrapText(printable(f.text), "sans", 7.6, CW - indent);
    // Never leave a separator or "≈" stranded at a line end: drop a trailing "·", carry "≈" to the next line.
    for (let i = 0; i < lines.length - 1; i++) {
      const m = /\s(·|≈|=|vs)$/.exec(lines[i]!);
      if (!m) continue;
      lines[i] = lines[i]!.slice(0, m.index);
      if (m[1] !== "·") lines[i + 1] = `${m[1]} ${lines[i + 1]}`;
    }
    lines.forEach((t, i) => out.push({ label: i === 0 ? f.label : "", text: t, indent }));
  }
  return out;
}

/**
 * Measure the issue against the page and drop what doesn't fit, lowest priority first: the page-2 second piece,
 * the saved quote, then "Which word fits?" scenes (never below two). The ledger and the fold are pruned to match,
 * so nothing unprinted counts as used and no answer is printed for a question that isn't there.
 */
export function fitIssue(issue: Issue): Issue {
  const out: Issue = structuredClone(issue);
  const n = newspaper(out);
  if (!n.secondShown && out.news.second) {
    const id = out.news.second.id;
    delete out.news.second;
    out.ledger = out.ledger.filter((l) => !(l.kind === "story" && l.key === id));
  }
  const sc = scratch(out);
  if (!sc.quote && out.scratch.quote) {
    out.ledger = out.ledger.filter((l) => l.kind !== "quote");
    out.evidence = out.evidence.filter((e) => e.ref !== "quote");
    delete out.scratch.quote;
  }
  if (sc.scenes < out.scratch.wordFit.scenes.length) {
    const dropped = out.scratch.wordFit.scenes.slice(sc.scenes).map((x) => x.sceneId);
    out.scratch.wordFit.scenes = out.scratch.wordFit.scenes.slice(0, sc.scenes);
    out.ledger = out.ledger.filter((l) => !(l.kind === "vocab" && dropped.includes(l.key)));
    const f = out.fold.find((x) => x.label === "Which word fits");
    if (f) f.text = out.scratch.wordFit.scenes.map((x, i) => `${i + 1} ${"ABC"[x.answer]}${x.why ? ` ${x.why.toLowerCase()}` : ""}`).join(". ");
  }
  return out;
}

/** All four pages as SVG, for an issue that has been through fitIssue. Always exactly four. */
export function paperPages(issue: Issue): string[] {
  return [planner(issue), newspaper(issue).svg, discover(issue), scratch(issue).svg];
}

/**
 * Shorten a story by one paragraph without losing its ending: the last paragraph usually carries the limit or
 * the open question, which the spec wants kept. Drops the second-to-last paragraph; never the first.
 */
export function dropMiddle(paras: string[]): string[] {
  if (paras.length <= 2) return paras.slice(0, 1);
  return [...paras.slice(0, -2), paras[paras.length - 1]!];
}
