// The printable "Dodo Daily": one double-sided US Letter sheet (front: your day; back: news and puzzles),
// with a second sheet on Sundays or very busy days. Drawn as SVG, rendered by resvg off the main thread,
// and wrapped in a tiny hand-written PDF so it opens and prints straight from Discord on a phone.
import { renderAsync } from "@resvg/resvg-js";
import { deflate } from "node:zlib";
import { promisify } from "node:util";
import { barChartSvg, type Bar } from "./charts.js";
import { duration } from "./games.js";
import type { WorldFeed } from "./news.js";
import type { Daily, Sudoku, WordSearch } from "./puzzles.js";
import { clockLabel, longDay, type DayTotals, type TimelineEvent, type TimelineKind } from "./timeline.js";

const deflateAsync = promisify(deflate);

export interface PrintInput {
  name: string;
  /** The day the timeline covers. */
  day: string;
  edition: "evening" | "morning" | "sunday";
  timeZone: string;
  events: TimelineEvent[];
  totals: DayTotals;
  topApps: { app: string; minutes: number }[];
  /** What's coming the next day: calendar and reminders. `at` null = all day. */
  coming: { at: number | null; text: string }[];
  comingLabel: string;
  /** Habits to tick by hand. */
  habits: string[];
  world: WorldFeed;
  puzzles: Daily;
  /** Sunday edition: the week, one row per day. */
  week?: { day: string; totals: DayTotals }[];
  /** A harder sudoku for the bonus side. */
  bonus?: Sudoku;
  /** Small extras for the front: your quote of the day, today's Quizit, birthdays soon, and your watch. */
  extras?: PrintExtras;
}

// Page geometry in points (1/72 inch): US Letter.
const W = 612;
const H = 792;
const M = 36;
const CW = W - 2 * M;
const FONT = "DejaVu Sans, Inter, Helvetica, Arial, sans-serif";
const INK = "#1d1d1f";
const GREY = "#6b6b6b";
const LIGHT = "#d9d2c5";
const ACCENT = "#ff6b4a";
const KIND_COLOR: Record<TimelineKind, string> = {
  calendar: "#3d7bff",
  reminder: "#f5b400",
  habit: "#1fbf8f",
  save: "#b05cff",
  game: "#ff6b4a",
  screen: "#ff4fa3",
};
const KIND_NAME: Record<TimelineKind, string> = {
  calendar: "calendar",
  reminder: "reminder",
  habit: "habit",
  save: "saved",
  game: "game",
  screen: "screen",
};

/** Drop emoji and other symbols the print fonts can't draw, and squeeze spaces. */
export interface PrintExtras {
  quote?: { text: string; today?: string };
  /** The answer is printed upside down on the back. */
  word?: { word: string; definition: string };
  birthdays?: string[];
  /** "8,430 steps · 6.8 h sleep · 182.4 lb" */
  fit?: string;
}

export function clean(s: string): string {
  return s
    .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu, "")
    .replace(/<a?:\w+:\d+>/g, "") // Discord custom emoji
    .replace(/\s+/g, " ")
    .trim();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rough text width: good enough to wrap safely (a little wide on purpose). */
export function textWidth(s: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of s) w += /[MWmw@%]/.test(ch) ? 0.86 : /[A-Z0-9#&]/.test(ch) ? 0.68 : /[iljtf.,:;'!|() ]/.test(ch) ? 0.33 : 0.6;
  return w * size * (bold ? 1.08 : 1);
}

/** Split text into lines that fit `width`; the last allowed line ends with "…" if it had to be cut. */
export function wrap(text: string, size: number, width: number, maxLines = 99, bold = false): string[] {
  const words = clean(text).split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    let word = words[i]!;
    while (textWidth(word, size, bold) > width) {
      // A very long word: break it.
      let cut = word.length;
      while (cut > 1 && textWidth(word.slice(0, cut), size, bold) > width) cut--;
      if (line) {
        lines.push(line);
        line = "";
      }
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, size, bold) <= width) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1]!;
    while (last && textWidth(`${last}…`, size, bold) > width) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

interface TextOpts {
  size?: number;
  bold?: boolean;
  color?: string;
  anchor?: "start" | "middle" | "end";
  italic?: boolean;
}
function text(x: number, y: number, s: string, o: TextOpts = {}): string {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.size ?? 10}"${o.bold ? ' font-weight="700"' : ""}${o.italic ? ' font-style="italic"' : ""} fill="${o.color ?? INK}"${o.anchor && o.anchor !== "start" ? ` text-anchor="${o.anchor}"` : ""}>${esc(s)}</text>`;
}

function heading(x: number, y: number, s: string, size = 13): string {
  return text(x, y, s, { size, bold: true });
}

function page(body: string, footer: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<rect width="${W}" height="${H}" fill="#ffffff"/>
${body}
${text(W / 2, H - 18, footer, { size: 7.5, color: GREY, anchor: "middle" })}
</svg>`;
}

// ───────── front: your day ─────────

interface Row {
  time: string;
  kind: TimelineKind;
  lines: string[];
}

const ROW_H = 12.5;

function rowsFor(events: TimelineEvent[], timeZone: string, width: number): Row[] {
  return events.map((e) => {
    const time = e.allDay ? "all day" : e.end && e.end - e.at >= 60_000 ? `${clockLabel(e.at, timeZone)}–${clockLabel(e.end, timeZone)}` : clockLabel(e.at, timeZone);
    const extra = e.kind === "game" || e.kind === "screen" ? (e.detail ? ` · ${e.detail}` : "") : e.kind === "save" && e.detail ? ` · ${e.detail}` : e.kind === "reminder" && e.detail ? " (done)" : "";
    return { time, kind: e.kind, lines: wrap(`${e.title}${extra}`, 9, width, 2) };
  });
}

function drawRows(rows: Row[], x: number, y: number, width: number): string {
  const out: string[] = [];
  let yy = y;
  for (const r of rows) {
    const [start, end] = r.time.split("–");
    out.push(text(x, yy, start!, { size: 7.5, color: GREY }));
    if (end) out.push(text(x, yy + 9, `–${end}`, { size: 7.5, color: GREY }));
    out.push(`<circle cx="${x + 66}" cy="${yy - 3}" r="3.2" fill="${KIND_COLOR[r.kind]}"/>`);
    r.lines.forEach((l, k) => out.push(text(x + 74, yy + k * 10.5, l, { size: 9 })));
    yy += Math.max(r.lines.length * 10.5, end ? 19 : 0) + (ROW_H - 10.5) + 2;
  }
  void width;
  return out.join("\n");
}

function rowHeight(r: Row): number {
  return Math.max(r.lines.length * 10.5, r.time.includes("–") ? 19 : 0) + (ROW_H - 10.5) + 2;
}

/** How many rows fit in a height. */
function fitRows(rows: Row[], height: number): number {
  let used = 0;
  for (let i = 0; i < rows.length; i++) {
    used += rowHeight(rows[i]!);
    if (used > height) return i;
  }
  return rows.length;
}

/** A plain one-liner about the day, written from the numbers (no AI). */
export function dayNote(t: DayTotals, events: TimelineEvent[]): string {
  const bits: string[] = [];
  if (t.habitsTotal) bits.push(t.habitsDone === t.habitsTotal ? `every habit checked off (${t.habitsDone})` : `${t.habitsDone} of ${t.habitsTotal} habits done`);
  const games = events.filter((e) => e.kind === "game");
  if (games.length) {
    const by = new Map<string, number>();
    for (const g of games) by.set(g.title, (by.get(g.title) ?? 0) + (g.end! - g.at));
    const [top] = [...by.entries()].sort((a, b) => b[1] - a[1]);
    bits.push(`${duration(t.gameMin * 60_000)} of games, mostly ${top![0]}`);
  }
  if (t.screenMin !== null) bits.push(`${duration(t.screenMin * 60_000)} on your phone`);
  if (t.saves) bits.push(`${t.saves} thing${t.saves === 1 ? "" : "s"} saved`);
  if (!bits.length) return "A quiet day on the record. Tomorrow's a fresh page.";
  const last = bits.pop()!;
  const s = bits.length ? `${bits.join(", ")} and ${last}` : last;
  return `${s[0]!.toUpperCase()}${s.slice(1)}.`;
}

function statBox(x: number, y: number, w: number, value: string, label: string, color: string): string {
  return [
    `<rect x="${x}" y="${y}" width="${w}" height="46" rx="8" fill="#fbf7f0" stroke="${LIGHT}"/>`,
    `<rect x="${x}" y="${y + 8}" width="3.5" height="30" rx="1.5" fill="${color}"/>`,
    text(x + 12, y + 22, value, { size: 15, bold: true }),
    text(x + 12, y + 37, label, { size: 8, color: GREY }),
  ].join("");
}

function front(p: PrintInput, rows: Row[], shown: number): string {
  const out: string[] = [];
  const editionName = { evening: "Evening edition", morning: "Morning edition", sunday: "Sunday edition" }[p.edition];
  out.push(text(M, 64, "Dodo Daily", { size: 26, bold: true }));
  out.push(text(W - M, 52, longDay(p.day), { size: 12, bold: true, anchor: "end" }));
  out.push(text(W - M, 68, `${editionName} · for ${clean(p.name)}`, { size: 9, color: GREY, anchor: "end" }));
  out.push(`<rect x="${M}" y="78" width="${CW}" height="2.5" fill="${ACCENT}"/>`);
  out.push(text(M, 98, dayNote(p.totals, p.events), { size: 10, italic: true, color: "#444" }));

  const t = p.totals;
  const bw = (CW - 30) / 4;
  out.push(statBox(M, 108, bw, t.screenMin !== null ? duration(t.screenMin * 60_000) : "–", "screen time", KIND_COLOR.screen));
  out.push(statBox(M + (bw + 10), 108, bw, t.gameMin ? duration(t.gameMin * 60_000) : "–", "games", KIND_COLOR.game));
  out.push(statBox(M + 2 * (bw + 10), 108, bw, t.habitsTotal ? `${t.habitsDone}/${t.habitsTotal}` : "–", "habits", KIND_COLOR.habit));
  out.push(statBox(M + 3 * (bw + 10), 108, bw, String(t.saves || "–"), "saved", KIND_COLOR.save));

  // Left column: the day.
  const lx = M;
  const lw = 334;
  out.push(heading(lx, 182, "Your day"));
  const kinds = [...new Set(p.events.map((e) => e.kind))];
  let kx = lx + 72;
  for (const k of kinds) {
    out.push(`<circle cx="${kx}" cy="178.5" r="3" fill="${KIND_COLOR[k]}"/>`);
    out.push(text(kx + 6, 181.5, KIND_NAME[k], { size: 7, color: GREY }));
    kx += 16 + textWidth(KIND_NAME[k], 7);
  }
  if (!rows.length) {
    out.push(...wrap("Nothing logged yet for this day. Tick habits in your check-in, save things, and turn on /games on and /screentime on: it fills in by itself.", 9.5, lw, 4).map((l, k) => text(lx, 204 + k * 13, l, { size: 9.5, color: GREY })));
  } else {
    out.push(drawRows(rows.slice(0, shown), lx, 202, lw));
    if (shown < rows.length) out.push(text(lx, 752, `…${rows.length - shown} more on side 3`, { size: 8.5, italic: true, color: GREY }));
  }
  // Room left under a quiet day: a small reflection to fill in by hand.
  const usedY = 202 + (rows.length ? rows.slice(0, shown).reduce((n, r) => n + rowHeight(r), 0) : 50);
  if (752 - usedY > 130) {
    const gy = Math.max(usedY + 24, 752 - 150);
    out.push(heading(lx, gy, "Three good things today", 11));
    for (let k = 0; k < 3; k++) {
      const ly = gy + 32 + k * 34;
      out.push(text(lx, ly, `${k + 1}.`, { size: 10, bold: true, color: GREY }));
      out.push(`<line x1="${lx + 16}" y1="${ly + 2}" x2="${lx + lw}" y2="${ly + 2}" stroke="${LIGHT}" stroke-width="0.8"/>`);
    }
  }

  // Right column.
  const rx = M + lw + 16;
  const rw = W - M - rx;
  let y = 182;
  if (p.topApps.length) {
    out.push(heading(rx, y, "Top apps", 11));
    y += 16;
    const max = p.topApps[0]!.minutes;
    for (const a of p.topApps.slice(0, 5)) {
      const name = wrap(a.app, 8, 70, 1)[0] ?? "";
      out.push(text(rx, y, name, { size: 8 }));
      const bar = Math.max(3, (a.minutes / max) * (rw - 120));
      out.push(`<rect x="${rx + 74}" y="${y - 7}" width="${bar.toFixed(1)}" height="8" rx="3" fill="${KIND_COLOR.screen}" opacity="0.8"/>`);
      out.push(text(rx + 78 + bar, y, duration(a.minutes * 60_000), { size: 7.5, color: GREY }));
      y += 13;
    }
    y += 10;
  }
  out.push(heading(rx, y, p.comingLabel, 11));
  y += 15;
  if (!p.coming.length) {
    out.push(text(rx, y, "Nothing scheduled.", { size: 8.5, color: GREY }));
    y += 13;
  }
  for (const c of p.coming.slice(0, 7)) {
    const when = c.at === null ? "all day" : clockLabel(c.at, p.timeZone);
    out.push(text(rx, y, when, { size: 7.5, color: GREY }));
    const lines = wrap(c.text, 8.5, rw - 52, 2);
    lines.forEach((l, k) => out.push(text(rx + 50, y + k * 10, l, { size: 8.5 })));
    y += lines.length * 10 + 3;
  }
  y += 10;
  if (p.habits.length) {
    out.push(heading(rx, y, "Tick as you go", 11));
    y += 15;
    for (const h of p.habits.slice(0, 10)) {
      out.push(`<rect x="${rx}" y="${y - 8}" width="9" height="9" rx="1.5" fill="none" stroke="${INK}" stroke-width="0.9"/>`);
      out.push(text(rx + 15, y, wrap(h, 8.5, rw - 16, 1)[0] ?? "", { size: 8.5 }));
      y += 13.5;
    }
    y += 10;
  }
  y = extrasColumn(p.extras, rx, rw, y, out);
  if (y < 700) {
    out.push(heading(rx, y, "Notes", 11));
    for (let ly = y + 20; ly <= 752; ly += 18) out.push(`<line x1="${rx}" y1="${ly}" x2="${W - M}" y2="${ly}" stroke="${LIGHT}" stroke-width="0.8"/>`);
  }
  return page(out.join("\n"), `Dodo Daily · ${longDay(p.day)} · side 1`);
}

/** Quote, Quizit, birthdays and watch stats in the front's right column, each only if it fits. Returns the new y. */
function extrasColumn(x: PrintExtras | undefined, rx: number, rw: number, y: number, out: string[]): number {
  if (!x) return y;
  const BOTTOM = 748;
  if (x.fit && y + 30 < BOTTOM) {
    out.push(heading(rx, y, "From your watch", 11));
    out.push(text(rx, y + 15, wrap(x.fit, 8.5, rw, 1)[0] ?? "", { size: 8.5 }));
    y += 34;
  }
  if (x.word && y + 62 < BOTTOM) {
    out.push(heading(rx, y, "Quizit · what's the word?", 11));
    const lines = wrap(x.word.definition, 8.5, rw, 2);
    lines.forEach((l, k) => out.push(text(rx, y + 15 + k * 11, l, { size: 8.5, italic: true })));
    const ly = y + 15 + lines.length * 11 + 12;
    const letters = clean(x.word.word).length;
    out.push(text(rx, ly, `${clean(x.word.word)[0]!.toUpperCase()}`, { size: 10, bold: true }));
    out.push(`<line x1="${rx + 12}" y1="${ly + 2}" x2="${rx + rw - 60}" y2="${ly + 2}" stroke="${GREY}" stroke-width="0.7"/>`);
    out.push(text(rx + rw, ly, `${letters} letters`, { size: 7.5, color: GREY, anchor: "end" }));
    y = ly + 22;
  }
  if (x.quote) {
    const q = wrap(`“${clean(x.quote.text)}”`, 8.5, rw, 5);
    const t = x.quote.today ? wrap(`Today: ${x.quote.today}`, 8, rw, 3) : [];
    const need = 18 + q.length * 11 + t.length * 10 + 16;
    if (y + need < BOTTOM) {
      out.push(heading(rx, y, "Quote of the day", 11));
      q.forEach((l, k) => out.push(text(rx, y + 15 + k * 11, l, { size: 8.5, italic: true })));
      const ty = y + 15 + q.length * 11 + 3;
      t.forEach((l, k) => out.push(text(rx, ty + k * 10, l, { size: 8, color: "#444" })));
      y += need;
    }
  }
  if (x.birthdays?.length && y + 30 < BOTTOM) {
    out.push(heading(rx, y, "Birthdays soon", 11));
    y += 15;
    for (const b of x.birthdays.slice(0, 3)) {
      if (y + 12 > BOTTOM) break;
      out.push(text(rx, y, wrap(b, 8.5, rw, 1)[0] ?? "", { size: 8.5 }));
      y += 12;
    }
    y += 10;
  }
  return y;
}

// ───────── back: news and puzzles ─────────

function sudokuSvg(s: number[], x: number, y: number, cell: number, given?: number[]): string {
  const out: string[] = [];
  const size = cell * 9;
  for (let i = 0; i < 81; i++) {
    const v = s[i];
    if (!v) continue;
    const cx = x + (i % 9) * cell + cell / 2;
    const cy = y + Math.floor(i / 9) * cell + cell * 0.7;
    out.push(text(cx, cy, String(v), { size: cell * 0.58, anchor: "middle", bold: !given || Boolean(given[i]), color: given && !given[i] ? GREY : INK }));
  }
  for (let k = 0; k <= 9; k++) {
    const thick = k % 3 === 0;
    const sw = thick ? Math.max(1.2, cell / 14) : 0.5;
    out.push(`<line x1="${x}" y1="${y + k * cell}" x2="${x + size}" y2="${y + k * cell}" stroke="${INK}" stroke-width="${sw}"/>`);
    out.push(`<line x1="${x + k * cell}" y1="${y}" x2="${x + k * cell}" y2="${y + size}" stroke="${INK}" stroke-width="${sw}"/>`);
  }
  return out.join("");
}

function wordSearchSvg(ws: WordSearch, x: number, y: number, cell: number): string {
  const out: string[] = [];
  for (let i = 0; i < ws.grid.length; i++) {
    out.push(text(x + (i % ws.size) * cell + cell / 2, y + Math.floor(i / ws.size) * cell + cell * 0.72, ws.grid[i]!, { size: cell * 0.62, anchor: "middle" }));
  }
  out.push(`<rect x="${x - 3}" y="${y - 3}" width="${ws.size * cell + 6}" height="${ws.size * cell + 6}" rx="6" fill="none" stroke="${LIGHT}"/>`);
  return out.join("");
}

function back(p: PrintInput, side: number): string {
  const out: string[] = [];
  const z = p.puzzles;
  // News
  out.push(heading(M, 58, "Big news this week", 16));
  out.push(text(W - M, 58, "from Wikipedia's \"In the news\"", { size: 7.5, color: GREY, anchor: "end" }));
  out.push(`<rect x="${M}" y="66" width="${CW}" height="1.5" fill="${ACCENT}"/>`);
  let y = 84;
  const budget = 15; // lines
  let used = 0;
  if (!p.world.news.length) {
    out.push(text(M, y, "The news feed didn't answer today. Enjoy the puzzles instead!", { size: 9.5, color: GREY }));
    y += 14;
  }
  for (const n of p.world.news) {
    const lines = wrap(n.text, 9.5, CW - 14, 3);
    if (used + lines.length > budget) break;
    out.push(`<circle cx="${M + 3}" cy="${y - 3.3}" r="2.2" fill="${ACCENT}"/>`);
    lines.forEach((l, k) => out.push(text(M + 12, y + k * 12, l, { size: 9.5 })));
    y += lines.length * 12 + 5;
    used += lines.length;
  }

  // Puzzles row
  y = Math.max(y + 24, 200);
  const cell = 22;
  out.push(heading(M, y, `Sudoku · ${z.sudoku.level}`, 12));
  out.push(text(M, y + 12, "Fill every row, column and box with 1-9.", { size: 7.5, color: GREY }));
  const sy = y + 20;
  out.push(sudokuSvg(z.sudoku.puzzle, M, sy, cell));
  const wx = M + cell * 9 + 26;
  out.push(heading(wx, y, "Word search", 12));
  out.push(text(wx, y + 12, "Some words come from your own day.", { size: 7.5, color: GREY }));
  const wcell = 15.5;
  out.push(wordSearchSvg(z.words, wx + 3, sy + 3, wcell));
  const listX = wx + z.words.size * wcell + 18;
  z.words.words.forEach((w, k) => {
    out.push(`<rect x="${listX}" y="${sy + 6 + k * 15}" width="7" height="7" rx="1" fill="none" stroke="${GREY}" stroke-width="0.7"/>`);
    out.push(text(listX + 11, sy + 13 + k * 15, w, { size: 8 }));
  });

  // Fun row
  y = sy + cell * 9 + 30;
  const colW = (CW - 30) / 3;
  const col = (k: number) => M + k * (colW + 15);
  out.push(heading(col(0), y, "Riddle", 11));
  wrap(z.riddle[0], 9, colW, 5).forEach((l, k) => out.push(text(col(0), y + 15 + k * 11.5, l, { size: 9 })));
  out.push(heading(col(1), y, "Unscramble", 11));
  z.scrambles.forEach((s, k) => {
    out.push(text(col(1), y + 17 + k * 18, s.mixed.split("").join(" "), { size: 10, bold: true }));
    out.push(`<line x1="${col(1) + 82}" y1="${y + 18 + k * 18}" x2="${col(1) + colW}" y2="${y + 18 + k * 18}" stroke="${GREY}" stroke-width="0.7"/>`);
  });
  out.push(heading(col(2), y, "On this day", 11));
  let oy = y + 15;
  for (const o of p.world.onThisDay.slice(0, 3)) {
    const lines = wrap(`${o.year}: ${o.text}`, 7.8, colW, 3);
    if (oy + lines.length * 9.5 > y + 92) break;
    lines.forEach((l, k) => out.push(text(col(2), oy + k * 9.5, l, { size: 7.8 })));
    oy += lines.length * 9.5 + 4;
  }
  if (!p.world.onThisDay.length) out.push(text(col(2), oy, "(no history feed today)", { size: 8, color: GREY }));

  y += 108;
  out.push(`<rect x="${M}" y="${y - 14}" width="${CW}" height="24" rx="6" fill="#fbf7f0"/>`);
  out.push(text(W / 2, y + 2, wrap(z.joke, 9, CW - 20, 1)[0] ?? "", { size: 9, italic: true, anchor: "middle" }));

  // Yesterday's answers, upside down.
  const ay = Math.max(y + 24, H - 98);
  const ah = H - 36 - ay;
  const cx = W / 2;
  const cy = ay + ah / 2;
  const ans: string[] = [];
  ans.push(`<rect x="${M}" y="${ay}" width="${CW}" height="${ah}" rx="6" fill="none" stroke="${LIGHT}" stroke-dasharray="3 3"/>`);
  ans.push(text(M + 10, ay + 14, "Yesterday's answers", { size: 9, bold: true }));
  ans.push(...wrap(`Riddle: ${z.yesterday.riddle[0]} ${z.yesterday.riddle[1]}.`, 8, CW - 90, 2).map((l, k) => text(M + 10, ay + 27 + k * 10, l, { size: 8 })));
  ans.push(text(M + 10, ay + 27 + 22, `Unscramble: ${z.yesterday.scrambles.join(", ")}${p.extras?.word ? `   ·   Today's Quizit: ${clean(p.extras.word.word)}` : ""}`, { size: 8 }));
  const mc = Math.min(5.6, (ah - 8) / 9);
  ans.push(sudokuSvg(z.yesterday.sudoku.solution, W - M - 9 * mc - 6, ay + 4, mc, z.yesterday.sudoku.puzzle));
  out.push(`<g transform="rotate(180 ${cx} ${cy})">${ans.join("")}</g>`);
  return page(out.join("\n"), `Dodo Daily · ${longDay(p.day)} · side ${side}`);
}

// ───────── second sheet: the week / the rest of the day / bonus ─────────

function nestSvg(svg: string, x: number, y: number, w: number, h: number): string {
  return svg.replace(/^<svg ([^>]*?)width="\d+" height="\d+"/, (_, pre: string) => `<svg ${pre}x="${x}" y="${y}" width="${w}" height="${h}"`);
}

function weekSide(p: PrintInput, restEvents: TimelineEvent[]): string {
  const colW = (CW - 20) / 2;
  const rest = rowsFor(restEvents, p.timeZone, colW - 74);
  const out: string[] = [];
  let y = 58;
  if (p.week?.length) {
    out.push(heading(M, y, "Your week", 16));
    out.push(`<rect x="${M}" y="${y + 8}" width="${CW}" height="1.5" fill="${ACCENT}"/>`);
    y += 30;
    const cols = [M, M + 120, M + 230, M + 340, M + 450];
    ["Day", "Screen", "Games", "Habits", "Saved"].forEach((h, k) => out.push(text(cols[k]!, y, h, { size: 8.5, bold: true, color: GREY })));
    y += 14;
    for (const d of p.week) {
      const t = d.totals;
      const name = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d.day}T12:00:00Z`));
      const vals = [name, t.screenMin !== null ? duration(t.screenMin * 60_000) : "–", t.gameMin ? duration(t.gameMin * 60_000) : "–", t.habitsTotal ? `${t.habitsDone}/${t.habitsTotal}` : "–", String(t.saves || "–")];
      vals.forEach((v, k) => out.push(text(cols[k]!, y, v, { size: 9.5 })));
      out.push(`<line x1="${M}" y1="${y + 5}" x2="${W - M}" y2="${y + 5}" stroke="${LIGHT}" stroke-width="0.6"/>`);
      y += 17;
    }
    const bars: Bar[] = p.week.map((d) => ({
      label: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d.day}T12:00:00Z`)),
      value: d.totals.screenMin ?? 0,
      extra: d.totals.gameMin || undefined,
    }));
    if (bars.some((b) => b.value || b.extra)) {
      y += 8;
      out.push(nestSvg(barChartSvg(bars, "Screen time and games", { legend: ["screen time", "games"], width: 900, height: 360 }), M, y, CW, CW * (360 / 900)));
      y += CW * (360 / 900) + 16;
    }
  }
  if (rest.length) {
    out.push(heading(M, y + 4, p.week?.length ? "Your day, continued" : "Your day, continued", 13));
    y += 24;
    // Two columns to fit more.
    let left = rest;
    for (const x of [M, M + colW + 20]) {
      const n = fitRows(left, H - 60 - y);
      out.push(drawRows(left.slice(0, n), x, y, colW));
      left = left.slice(n);
    }
    if (left.length) out.push(text(M, H - 46, `…and ${left.length} more. /timeline in Discord has the full list.`, { size: 8, italic: true, color: GREY }));
  }
  return page(out.join("\n"), `Dodo Daily · ${longDay(p.day)} · side 3`);
}

function bonusSide(p: PrintInput): string {
  const out: string[] = [];
  out.push(heading(M, 58, "Bonus round", 16));
  out.push(`<rect x="${M}" y="66" width="${CW}" height="1.5" fill="${ACCENT}"/>`);
  const s = p.bonus ?? p.puzzles.yesterday.sudoku;
  const cell = 34;
  const gx = (W - cell * 9) / 2;
  out.push(heading(gx, 92, `Big sudoku · ${s.level}`, 12));
  out.push(sudokuSvg(s.puzzle, gx, 102, cell));
  let y = 102 + cell * 9 + 34;
  if (p.world.mostRead.length) {
    out.push(heading(M, y, "What the world looked up on Wikipedia", 11));
    y += 16;
    out.push(...wrap(p.world.mostRead.join(" · "), 9, CW, 3).map((l, k) => text(M, y + k * 12, l, { size: 9 })));
    y += 46;
  }
  out.push(heading(M, y, "Doodle, plan, or write tomorrow's top 3", 11));
  out.push(`<rect x="${M}" y="${y + 8}" width="${CW}" height="${Math.max(40, H - 100 - y - 8)}" rx="8" fill="none" stroke="${LIGHT}"/>`);
  // Bonus answers, upside down and tiny.
  const mc = 5.2;
  const ax = W - M - 9 * mc;
  const ay = H - 90;
  out.push(`<g transform="rotate(180 ${ax + 4.5 * mc} ${ay + 4.5 * mc})">${sudokuSvg(s.solution, ax, ay, mc, s.puzzle)}</g>`);
  return page(out.join("\n"), `Dodo Daily · ${longDay(p.day)} · side 4`);
}

/** The pages as SVG: 2 sides normally, 4 on Sundays or when the day doesn't fit on the front. */
export function printPages(p: PrintInput): string[] {
  const rows = rowsFor(p.events, p.timeZone, 334 - 74);
  const shown = fitRows(rows, 752 - 202 - 6);
  const pages = [front(p, rows, shown), back(p, 2)];
  const rest = p.events.slice(shown);
  if (p.week?.length || rest.length) pages.push(weekSide(p, rest), bonusSide(p));
  return pages;
}

// ───────── PDF ─────────

/** A minimal PDF: one full-page picture per page. Readers on every phone open this. */
export function pdfFromImages(images: { width: number; height: number; rgbDeflated: Buffer }[], pageW = W, pageH = H): Buffer {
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
  // 1 catalog, 2 pages, then per page: page, contents, image.
  const kids = images.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
  obj(2, [`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`]);
  images.forEach((img, i) => {
    const p = 3 + i * 3;
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
    obj(p, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`]);
    obj(p + 1, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
    obj(p + 2, [
      `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.rgbDeflated.length} >>\nstream\n`,
      img.rgbDeflated,
      "\nendstream",
    ]);
  });
  const xref = size;
  const total = 3 + n * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let k = 1; k < total; k++) push(`${String(offsets[k]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(chunks);
}

/** Render the pages (off the main thread) and build the PDF. 170 dpi keeps text crisp and the file small. */
export async function printPdf(p: PrintInput, dpi = 170): Promise<{ pdf: Buffer; pages: number }> {
  const svgs = printPages(p);
  const images = [];
  for (const svg of svgs) {
    const r = await renderAsync(svg, { fitTo: { mode: "width", value: Math.round((W / 72) * dpi) }, font: { loadSystemFonts: true, defaultFontFamily: "DejaVu Sans" }, background: "#ffffff" });
    const rgba = r.pixels;
    const rgb = Buffer.allocUnsafe((rgba.length / 4) * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      rgb[j] = rgba[i]!;
      rgb[j + 1] = rgba[i + 1]!;
      rgb[j + 2] = rgba[i + 2]!;
    }
    images.push({ width: r.width, height: r.height, rgbDeflated: await deflateAsync(rgb, { level: 6 }) });
    await new Promise((resolve) => setImmediate(resolve)); // let Discord events through between pages
  }
  return { pdf: pdfFromImages(images), pages: svgs.length };
}
