// The printable "Dodo Daily": ONE double-sided US Letter sheet (front: your day; back: the world and puzzles),
// and a second sheet only on Sundays (your week, plus a bonus round). A busy day never adds pages: the front
// squeezes, groups what you saved, and points to /timeline for the rest.
// Drawn as SVG with fonts that ship in the repo (see fonts.ts), rendered by resvg off the main thread, and
// wrapped in a tiny hand-written PDF so it opens and prints straight from Discord on a phone.
import { renderAsync } from "@resvg/resvg-js";
import { deflate } from "node:zlib";
import { promisify } from "node:util";
import { barChartSvg, type Bar } from "./charts.js";
import { resvgFonts } from "./fonts.js";
import { duration } from "./games.js";
import type { WorldFeed } from "./news.js";
import type { Daily, Sudoku, WordSearch } from "./puzzles.js";
import { clockLabel, dayBounds, longDay, type DayTotals, type TimelineEvent, type TimelineKind } from "./timeline.js";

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

export interface PrintExtras {
  quote?: { text: string; today?: string };
  /** The answer is printed upside down on the back. */
  word?: { word: string; definition: string };
  birthdays?: string[];
  /** "8,430 steps · 6.8 h sleep · 182.4 lb" */
  fit?: string;
}

// Page geometry in points (1/72 inch): US Letter.
const W = 612;
const H = 792;
const M = 32;
const CW = W - 2 * M;
const BOTTOM = 752; // content stops here; the footer sits below
const FONT = "Inter";
const DISPLAY = "Fredoka";
const NAVY = "#1B2236";
const INK = "#1d1d1f";
const GREY = "#6b6b6b";
const SOFT = "#9a948a";
const LIGHT = "#e2dbcd";
const PAPER = "#faf6ef";
const ACCENT = "#FF6F3C";
const SUN = "#FFD15C";
const KIND_COLOR: Record<TimelineKind, string> = {
  calendar: "#3d7bff",
  reminder: "#e8a800",
  habit: "#1fbf8f",
  save: "#a35cff",
  game: "#FF6F3C",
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

/** One line that fits, cut with "…" if needed. */
const fit1 = (s: string, size: number, width: number, bold = false) => wrap(s, size, width, 1, bold)[0] ?? "";

interface TextOpts {
  size?: number;
  bold?: boolean;
  semi?: boolean;
  color?: string;
  anchor?: "start" | "middle" | "end";
  italic?: boolean;
  display?: boolean;
}
function text(x: number, y: number, s: string, o: TextOpts = {}): string {
  const weight = o.bold || o.display ? ' font-weight="700"' : o.semi ? ' font-weight="600"' : "";
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.size ?? 10}"${o.display ? ` font-family="${DISPLAY}"` : ""}${weight}${o.italic ? ' font-style="italic"' : ""} fill="${o.color ?? INK}"${o.anchor && o.anchor !== "start" ? ` text-anchor="${o.anchor}"` : ""}>${esc(s)}</text>`;
}

const line = (x1: number, y1: number, x2: number, y2: number, color = LIGHT, w = 0.7, dash = "") =>
  `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;

/** A section heading: a colored tab, the name, and a hairline to the edge of the column. */
function section(x: number, y: number, label: string, width: number, color = ACCENT, size = 12.5): string {
  const tw = textWidth(label, size) * 0.9;
  return [
    `<rect x="${x}" y="${(y - size * 0.72).toFixed(1)}" width="4" height="${(size * 0.8).toFixed(1)}" rx="1.5" fill="${color}"/>`,
    text(x + 9, y, label, { size, display: true, color: NAVY }),
    x + 9 + tw + 8 < x + width ? line(x + 9 + tw + 8, y - size * 0.3, x + width, y - size * 0.3, LIGHT, 0.7) : "",
  ].join("");
}

/** Dodo, the mascot: a round blue-grey dodo, drawn in a 48x48 box. */
function dodo(x: number, y: number, size: number): string {
  const s = size / 48;
  return `<g transform="translate(${x} ${y}) scale(${s.toFixed(3)})">
<path d="M9 31 Q2 27 3 35 Q6 38 11 36 Z" fill="#7d93a9"/>
<ellipse cx="21" cy="32" rx="15" ry="12.5" fill="#9fb4c9"/>
<rect x="26" y="17" width="8.5" height="13" rx="4" fill="#9fb4c9"/>
<circle cx="31" cy="15" r="9" fill="#9fb4c9"/>
<path d="M14 31 Q21 24 28 31 Q21 37 14 31 Z" fill="#7d93a9"/>
<path d="M38 11 Q48 11.5 47.5 18 Q47 22.5 43 22 Q44.5 18.5 41 18 L37.5 18 Z" fill="${ACCENT}"/>
<circle cx="33" cy="13" r="2.2" fill="${NAVY}"/><circle cx="33.7" cy="12.3" r="0.7" fill="#fff"/>
<path d="M17 43 L16 47.5 M25 43.5 L25.5 47.5" stroke="${ACCENT}" stroke-width="2.2" stroke-linecap="round"/>
</g>`;
}

function page(body: string, footer: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<rect width="${W}" height="${H}" fill="#ffffff"/>
${body}
${line(M, H - 32, W - M, H - 32, LIGHT, 0.6)}
${text(M, H - 20, "Dodo Daily", { size: 7.5, display: true, color: SOFT })}
${text(W - M, H - 20, footer, { size: 7, color: SOFT, anchor: "end" })}
</svg>`;
}

/** The small masthead on every side but the front. Returns where content can start. */
function miniHead(out: string[], title: string, right: string): number {
  out.push(dodo(M, 22, 30));
  out.push(text(M + 36, 46, title, { size: 20, display: true, color: NAVY }));
  out.push(text(W - M, 46, right, { size: 8.5, color: GREY, anchor: "end" }));
  out.push(`<rect x="${M}" y="56" width="${CW}" height="2.5" rx="1" fill="${ACCENT}"/>`);
  out.push(line(M, 61.5, W - M, 61.5, NAVY, 0.5));
  return 84;
}

const weekdayName = (day: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const monthDay = (day: string) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
function dayOfYear(day: string): number {
  const d = Date.parse(`${day}T12:00:00Z`);
  return Math.round((d - Date.parse(`${day.slice(0, 4)}-01-01T12:00:00Z`)) / 86_400_000) + 1;
}

// ───────── front: your day ─────────

interface Row {
  time: string;
  kind: TimelineKind;
  lines: string[];
}

const LH = 10.4;
const TIME_W = 58;

function rowsFor(events: TimelineEvent[], timeZone: string, width: number): Row[] {
  return events.map((e) => {
    const time = e.allDay ? "all day" : e.end && e.end - e.at >= 60_000 ? `${clockLabel(e.at, timeZone)}–${clockLabel(e.end, timeZone)}` : clockLabel(e.at, timeZone);
    const extra = e.kind === "game" && e.detail ? ` · ${e.detail}` : e.kind === "reminder" && e.detail ? " (done)" : "";
    return { time, kind: e.kind, lines: wrap(`${e.title}${extra}`, 8.6, width - TIME_W - 8, 2) };
  });
}

function rowHeight(r: Row): number {
  return Math.max(r.lines.length * LH, r.time.includes("–") ? 18 : 0) + 3.5;
}

function drawRows(rows: Row[], x: number, y: number): string {
  const out: string[] = [];
  let yy = y;
  for (const r of rows) {
    const [start, end] = r.time.split("–");
    out.push(text(x, yy, start!, { size: 7.3, color: GREY }));
    if (end) out.push(text(x, yy + 8.6, `–${end}`, { size: 7.3, color: GREY }));
    out.push(`<circle cx="${x + TIME_W - 3}" cy="${yy - 3}" r="3" fill="${KIND_COLOR[r.kind]}"/>`);
    r.lines.forEach((l, k) => out.push(text(x + TIME_W + 5, yy + k * LH, l, { size: 8.6 })));
    yy += rowHeight(r);
  }
  return out.join("\n");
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

function statTile(x: number, y: number, w: number, value: string, label: string, color: string): string {
  return [
    `<rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="48" rx="9" fill="${PAPER}" stroke="${LIGHT}" stroke-width="0.8"/>`,
    `<circle cx="${(x + 13).toFixed(1)}" cy="${y + 15}" r="4" fill="${color}"/>`,
    text(x + 21, y + 18.5, label.toUpperCase(), { size: 6.6, semi: true, color: GREY }),
    text(x + 10, y + 38, fit1(value, 16, w - 16), { size: 16, display: true, color: NAVY }),
  ].join("");
}

/** The day as a strip: plans, games, habits and saves on one clock, so the shape of the day shows at a glance. */
function dayStrip(p: PrintInput, y: number): { svg: string; height: number } {
  const { from, to } = dayBounds(p.day, p.timeZone);
  const timed = p.events.filter((e) => !e.allDay && e.at >= from && e.at < to);
  const all: { name: string; kinds: TimelineKind[] }[] = [
    { name: "Plans", kinds: ["calendar", "reminder"] },
    { name: "Games", kinds: ["game"] },
    { name: "Habits", kinds: ["habit"] },
    { name: "Saved", kinds: ["save"] },
  ];
  const lanes = all.filter((l) => timed.some((e) => l.kinds.includes(e.kind)));
  if (!lanes.length) return { svg: "", height: 0 };
  const hourOf = (t: number) => (t - from) / 3_600_000;
  const startH = Math.min(6, Math.floor(Math.min(...timed.map((e) => hourOf(e.at)))));
  const endH = (to - from) / 3_600_000;
  const x0 = M + 44;
  const x1 = W - M;
  const X = (h: number) => x0 + ((Math.max(startH, Math.min(endH, h)) - startH) / (endH - startH)) * (x1 - x0);
  const out: string[] = [section(M, y, "Your day at a glance", CW, NAVY)];
  const top = y + 12;
  const laneH = 12;
  const height = lanes.length * laneH;
  out.push(`<rect x="${x0}" y="${top - 2}" width="${x1 - x0}" height="${height + 2}" rx="4" fill="${PAPER}"/>`);
  for (let h = Math.ceil(startH / 3) * 3; h <= endH; h += 3) {
    const xx = X(h);
    out.push(line(xx, top - 2, xx, top + height, "#ffffff", 1.2));
    const hr = h % 24;
    const label = hr === 0 ? "12a" : hr === 12 ? "12p" : hr < 12 ? `${hr}a` : `${hr - 12}p`;
    out.push(text(xx, top + height + 9, label, { size: 6.5, color: SOFT, anchor: "middle" }));
  }
  lanes.forEach((l, k) => {
    const ly = top + k * laneH;
    out.push(text(M, ly + 7.5, l.name, { size: 7, semi: true, color: GREY }));
    for (const e of timed.filter((e) => l.kinds.includes(e.kind))) {
      const c = KIND_COLOR[e.kind];
      if (e.end && e.end - e.at >= 5 * 60_000) {
        const a = X(hourOf(e.at));
        const b = X(hourOf(e.end));
        out.push(`<rect x="${a.toFixed(1)}" y="${ly + 1}" width="${Math.max(2.5, b - a).toFixed(1)}" height="8" rx="2.5" fill="${c}" opacity="0.85"/>`);
      } else {
        out.push(`<rect x="${(X(hourOf(e.at)) - 1).toFixed(1)}" y="${ly + 1}" width="2" height="8" rx="1" fill="${c}" opacity="0.75"/>`);
      }
    }
  });
  return { svg: out.join("\n"), height: 12 + height + 14 };
}

interface SaveGroup {
  name: string;
  titles: string[];
}

function saveGroups(events: TimelineEvent[]): SaveGroup[] {
  const by = new Map<string, string[]>();
  for (const e of events) {
    if (e.kind !== "save") continue;
    const k = clean(e.detail ?? "") || "Saved";
    by.set(k, [...(by.get(k) ?? []), e.title]);
  }
  return [...by.entries()].map(([name, titles]) => ({ name, titles })).sort((a, b) => b.titles.length - a.titles.length);
}

/** What you saved, grouped by collection, two titles per line. Stops at maxH and says how many are left. */
function drawSaves(groups: SaveGroup[], x: number, y: number, w: number, maxH: number): { svg: string; used: number } {
  const out: string[] = [];
  const colW = (w - 12) / 2;
  let yy = y;
  let left = groups.reduce((n, g) => n + g.titles.length, 0);
  for (const g of groups) {
    if (yy - y + 12 + LH > maxH) break;
    out.push(text(x, yy, fit1(g.name, 8.2, w - 40, true), { size: 8.2, bold: true, color: "#6d3fc0" }));
    out.push(text(x + w, yy, String(g.titles.length), { size: 7.5, semi: true, color: SOFT, anchor: "end" }));
    yy += 11;
    for (let i = 0; i < g.titles.length; i += 2) {
      if (yy - y + LH > maxH - (left > 2 ? 11 : 0)) break;
      for (const k of [0, 1]) {
        const t = g.titles[i + k];
        if (t === undefined) continue;
        const cx = x + k * (colW + 12);
        out.push(`<circle cx="${cx + 2}" cy="${yy - 2.8}" r="1.3" fill="${KIND_COLOR.save}"/>`);
        out.push(text(cx + 7, yy, fit1(t, 7.8, colW - 8), { size: 7.8 }));
        left--;
      }
      yy += 10;
    }
    yy += 4;
  }
  if (left > 0) {
    out.push(text(x, yy, `+${left} more. /timeline in Discord has every one.`, { size: 7.5, italic: true, color: GREY }));
    yy += 11;
  }
  return { svg: out.join("\n"), used: yy - y };
}

function front(p: PrintInput): string {
  const out: string[] = [];
  const t = p.totals;
  const editionName = { evening: "Evening edition", morning: "Morning edition", sunday: "Sunday edition" }[p.edition];

  // Masthead
  out.push(dodo(M - 2, 22, 50));
  out.push(text(M + 54, 58, "Dodo Daily", { size: 34, display: true, color: NAVY }));
  out.push(text(M + 56, 74, `No. ${dayOfYear(p.day)} · ${editionName.toLowerCase()} · made for ${clean(p.name) || "you"}`, { size: 7.8, color: GREY }));
  out.push(text(W - M, 48, weekdayName(p.day), { size: 20, display: true, color: ACCENT, anchor: "end" }));
  out.push(text(W - M, 64, monthDay(p.day), { size: 10.5, semi: true, color: NAVY, anchor: "end" }));
  out.push(`<rect x="${M}" y="84" width="${CW}" height="3" rx="1" fill="${ACCENT}"/>`);
  out.push(line(M, 90, W - M, 90, NAVY, 0.5));
  const note = wrap(dayNote(t, p.events), 10, CW, 2);
  note.forEach((l, k) => out.push(text(M, 106 + k * 12.5, l, { size: 10, italic: true, color: "#3b3b3b" })));
  let y = 106 + (note.length - 1) * 12.5 + 12;

  // Stat tiles
  const fitBits = p.extras?.fit?.split("·").map((s) => s.trim()).filter(Boolean) ?? [];
  const tiles: [string, string, string][] = [
    [t.screenMin !== null ? duration(t.screenMin * 60_000) : "–", "screen time", KIND_COLOR.screen],
    [t.gameMin ? duration(t.gameMin * 60_000) : "–", "games", KIND_COLOR.game],
    [t.habitsTotal ? `${t.habitsDone} of ${t.habitsTotal}` : "–", "habits", KIND_COLOR.habit],
    [String(t.saves || "–"), "saved", KIND_COLOR.save],
    fitBits[0]
      ? [fitBits[0].replace(/\s*steps?$/i, ""), /steps?$/i.test(fitBits[0]) ? "steps" : "watch", SUN]
      : [String(t.reminders || "–"), "reminders", KIND_COLOR.reminder],
  ];
  const tw = (CW - 4 * 8) / 5;
  tiles.forEach(([v, l, c], k) => out.push(statTile(M + k * (tw + 8), y, tw, v, l, c)));
  y += 48 + 22;

  // The day at a glance
  const strip = dayStrip(p, y);
  if (strip.height) {
    out.push(strip.svg);
    y += strip.height + 12;
  }

  // Left column: timeline, then what you saved.
  const lx = M;
  const lw = 322;
  const timeline = p.events.filter((e) => e.kind !== "save" && e.kind !== "screen");
  const rows = rowsFor(timeline, p.timeZone, lw);
  const groups = saveGroups(p.events);
  let ly = y;
  const avail = BOTTOM - ly;
  const savesFull = groups.length ? drawSaves(groups, lx, 0, lw, 1e9).used + 22 : 0;
  const rowsFull = rows.reduce((n, r) => n + rowHeight(r), 0) + 20;
  // Both fit, or the timeline gets at least half and what you saved gets the rest.
  const rowsRoom = rowsFull + savesFull > avail ? Math.min(rowsFull, Math.max(avail * 0.5, avail - savesFull)) : rowsFull;
  const kinds = [...new Set(timeline.map((e) => e.kind))];
  let kx = lx + lw;
  for (const k of [...kinds].reverse()) {
    kx -= textWidth(KIND_NAME[k], 6.8) + 12;
    out.push(`<circle cx="${kx}" cy="${ly - 5.5}" r="2.6" fill="${KIND_COLOR[k]}"/>`);
    out.push(text(kx + 5, ly - 3, KIND_NAME[k], { size: 6.8, color: GREY }));
  }
  out.push(section(lx, ly, "Timeline", kx - lx - 10, KIND_COLOR.calendar));
  ly += 18;
  if (!rows.length) {
    const msg = groups.length
      ? "No plans, games or habits logged for this day yet. Your saves are below."
      : "Nothing logged yet for this day. Tick habits in your check-in, save things, and turn on /games on and /screentime on: it fills in by itself.";
    wrap(msg, 9, lw, 4).forEach((l, k) => out.push(text(lx, ly + k * 12, l, { size: 9, color: GREY })));
    ly += wrap(msg, 9, lw, 4).length * 12 + 10;
  } else {
    const all = fitRows(rows, rowsRoom - 20);
    const n = all < rows.length ? fitRows(rows, rowsRoom - 32) : all; // leave a line for "+N more"
    out.push(drawRows(rows.slice(0, n), lx, ly));
    ly += rows.slice(0, n).reduce((s, r) => s + rowHeight(r), 0);
    if (n < rows.length) {
      out.push(text(lx + TIME_W + 5, ly + 2, `+${rows.length - n} more. /timeline in Discord has the full day.`, { size: 7.5, italic: true, color: GREY }));
      ly += 12;
    }
    ly += 10;
  }
  if (groups.length) {
    ly += 6;
    out.push(section(lx, ly, `Saved today · ${t.saves}`, lw, KIND_COLOR.save));
    ly += 16;
    const s = drawSaves(groups, lx, ly, lw, Math.max(30, BOTTOM - ly));
    out.push(s.svg);
    ly += s.used + 8;
  }
  // A quiet day leaves room: an hour-by-hour planner for tomorrow, to fill in by hand.
  if (BOTTOM - ly > 330) {
    ly += 8;
    out.push(section(lx, ly, `Plan ${p.comingLabel.toLowerCase()}`, lw, KIND_COLOR.calendar, 11.5));
    ly += 10;
    const hours = Math.min(16, Math.floor((BOTTOM - 140 - ly) / 17));
    for (let k = 0; k < hours; k++) {
      const hr = 7 + k;
      const yy = ly + 14 + k * 17;
      out.push(text(lx, yy, `${hr % 12 || 12} ${hr < 12 || hr === 24 ? "am" : "pm"}`, { size: 7.3, color: GREY }));
      out.push(line(lx + 30, yy + 2, lx + lw, yy + 2));
    }
    ly += 14 + hours * 17;
  }
  // Room left under the day: a small reflection to fill in by hand.
  if (BOTTOM - ly > 96) {
    const gy = Math.max(ly + 14, BOTTOM - 130);
    out.push(section(lx, gy, "Three good things today", lw, SUN, 11.5));
    for (let k = 0; k < 3; k++) {
      const yy = gy + 28 + k * 30;
      out.push(text(lx, yy, `${k + 1}`, { size: 10, display: true, color: SOFT }));
      out.push(line(lx + 14, yy + 2, lx + lw, yy + 2));
    }
  }

  // Right column.
  const rx = M + lw + 22;
  const rw = W - M - rx;
  out.push(line(rx - 11, y - 12, rx - 11, BOTTOM, LIGHT, 0.6));
  let ry = y;
  if (p.topApps.length) {
    out.push(section(rx, ry, "Top apps", rw, KIND_COLOR.screen, 11.5));
    ry += 16;
    const max = p.topApps[0]!.minutes || 1;
    for (const a of p.topApps.slice(0, 5)) {
      out.push(text(rx, ry, fit1(a.app, 8, 62), { size: 8 }));
      const bar = Math.max(3, (a.minutes / max) * (rw - 112));
      out.push(`<rect x="${rx + 66}" y="${ry - 7}" width="${bar.toFixed(1)}" height="8" rx="3" fill="${KIND_COLOR.screen}" opacity="0.75"/>`);
      out.push(text(rx + 70 + bar, ry, duration(a.minutes * 60_000), { size: 7.3, color: GREY }));
      ry += 12.5;
    }
    ry += 12;
  }
  out.push(section(rx, ry, p.comingLabel, rw, KIND_COLOR.calendar, 11.5));
  ry += 16;
  if (!p.coming.length) {
    out.push(text(rx, ry, "Nothing scheduled. A clear day!", { size: 8.5, color: GREY }));
    ry += 13;
  }
  for (const c of p.coming.slice(0, 6)) {
    const when = c.at === null ? "all day" : clockLabel(c.at, p.timeZone);
    out.push(text(rx, ry, when, { size: 7.3, color: GREY }));
    const lines = wrap(c.text, 8.5, rw - 50, 2);
    lines.forEach((l, k) => out.push(text(rx + 48, ry + k * 10, l, { size: 8.5 })));
    ry += lines.length * 10 + 3.5;
  }
  ry += 12;
  if (p.habits.length) {
    out.push(section(rx, ry, "Tick as you go", rw, KIND_COLOR.habit, 11.5));
    ry += 16;
    const hs = p.habits.slice(0, 10);
    const two = hs.length > 5;
    const colW = two ? (rw - 8) / 2 : rw;
    hs.forEach((h, k) => {
      const cx = rx + (two ? (k % 2) * (colW + 8) : 0);
      const cy = ry + (two ? Math.floor(k / 2) : k) * 13;
      out.push(`<rect x="${cx}" y="${cy - 8}" width="9" height="9" rx="2" fill="none" stroke="${NAVY}" stroke-width="0.9"/>`);
      out.push(text(cx + 14, cy, fit1(h, 8.3, colW - 15), { size: 8.3 }));
    });
    ry += Math.ceil(hs.length / (two ? 2 : 1)) * 13 + 10;
  }
  ry = extrasColumn(p.extras, rx, rw, ry, out);
  if (ry < BOTTOM - 50) {
    out.push(section(rx, ry, "Notes", rw, SOFT, 11.5));
    for (let yy = ry + 20; yy <= BOTTOM; yy += 17) out.push(line(rx, yy, W - M, yy));
  }
  return page(out.join("\n"), `${longDay(p.day)} · side 1 of ${p.week?.length ? 4 : 2}`);
}

/** Quizit, quote, birthdays and watch stats in the front's right column, each only if it fits. Returns the new y. */
function extrasColumn(x: PrintExtras | undefined, rx: number, rw: number, y: number, out: string[]): number {
  if (!x) return y;
  const END = BOTTOM - 4;
  if (x.word && y + 62 < END) {
    out.push(section(rx, y, "Quizit · what's the word?", rw, SUN, 11.5));
    const lines = wrap(x.word.definition, 8.5, rw, 2);
    lines.forEach((l, k) => out.push(text(rx, y + 16 + k * 11, l, { size: 8.5, italic: true })));
    const ly = y + 16 + lines.length * 11 + 12;
    const w = clean(x.word.word);
    const n = Math.min(w.length, 14);
    const box = Math.min(13, (rw - 4) / n - 2);
    for (let i = 0; i < n; i++) {
      const bx = rx + i * (box + 2);
      out.push(`<rect x="${bx.toFixed(1)}" y="${ly - box + 2}" width="${box.toFixed(1)}" height="${box.toFixed(1)}" rx="2" fill="${i ? "none" : PAPER}" stroke="${GREY}" stroke-width="0.6"/>`);
      if (i === 0) out.push(text(bx + box / 2, ly - 1, w[0]!.toUpperCase(), { size: box * 0.68, bold: true, anchor: "middle" }));
    }
    y = ly + 20;
  }
  if (x.quote) {
    const q = wrap(`“${clean(x.quote.text)}”`, 8.6, rw - 8, 5);
    const t = x.quote.today ? wrap(`Today: ${x.quote.today}`, 8, rw - 8, 3) : [];
    const need = 18 + q.length * 11 + t.length * 10 + 16;
    if (y + need < END) {
      out.push(section(rx, y, "Quote of the day", rw, ACCENT, 11.5));
      out.push(`<rect x="${rx}" y="${y + 7}" width="2" height="${q.length * 11 + t.length * 10}" fill="${LIGHT}"/>`);
      q.forEach((l, k) => out.push(text(rx + 8, y + 16 + k * 11, l, { size: 8.6, italic: true })));
      const ty = y + 16 + q.length * 11 + 2;
      t.forEach((l, k) => out.push(text(rx + 8, ty + k * 10, l, { size: 8, color: "#444" })));
      y += need;
    }
  }
  if (x.birthdays?.length && y + 30 < END) {
    out.push(section(rx, y, "Birthdays soon", rw, "#ff4fa3", 11.5));
    y += 16;
    for (const b of x.birthdays.slice(0, 3)) {
      if (y + 12 > END) break;
      out.push(text(rx, y, fit1(b, 8.5, rw), { size: 8.5 }));
      y += 12;
    }
    y += 10;
  }
  if (x.fit && y + 30 < END) {
    out.push(section(rx, y, "From your watch", rw, SUN, 11.5));
    out.push(text(rx, y + 16, fit1(x.fit, 8.5, rw), { size: 8.5 }));
    y += 34;
  }
  return y;
}

// ───────── back: the world and puzzles ─────────

function sudokuSvg(s: number[], x: number, y: number, cell: number, given?: number[]): string {
  const out: string[] = [];
  const size = cell * 9;
  for (let i = 0; i < 81; i++) {
    const v = s[i];
    if (!v) continue;
    const cx = x + (i % 9) * cell + cell / 2;
    const cy = y + Math.floor(i / 9) * cell + cell * 0.7;
    out.push(text(cx, cy, String(v), { size: cell * 0.58, anchor: "middle", semi: !given || Boolean(given[i]), color: given && !given[i] ? GREY : INK }));
  }
  for (let k = 0; k <= 9; k++) {
    const thick = k % 3 === 0;
    const sw = thick ? Math.max(1.2, cell / 14) : 0.5;
    out.push(line(x, y + k * cell, x + size, y + k * cell, thick ? NAVY : "#8b8b8b", sw));
    out.push(line(x + k * cell, y, x + k * cell, y + size, thick ? NAVY : "#8b8b8b", sw));
  }
  return out.join("");
}

function wordSearchSvg(ws: WordSearch, x: number, y: number, cell: number): string {
  const out: string[] = [];
  out.push(`<rect x="${x - 4}" y="${y - 4}" width="${ws.size * cell + 8}" height="${ws.size * cell + 8}" rx="7" fill="${PAPER}" stroke="${LIGHT}"/>`);
  for (let i = 0; i < ws.grid.length; i++) {
    out.push(text(x + (i % ws.size) * cell + cell / 2, y + Math.floor(i / ws.size) * cell + cell * 0.72, ws.grid[i]!, { size: cell * 0.6, anchor: "middle", semi: true, color: NAVY }));
  }
  return out.join("");
}

function back(p: PrintInput, side: number, of: number): string {
  const out: string[] = [];
  const z = p.puzzles;
  let y = miniHead(out, "The world & puzzles", `${weekdayName(p.day)}, ${monthDay(p.day)}`);

  // News
  out.push(section(M, y, "Big news this week", CW - 130, ACCENT, 13));
  out.push(text(W - M, y - 3, "from Wikipedia's \"In the news\"", { size: 6.8, color: SOFT, anchor: "end" }));
  y += 20;
  if (!p.world.news.length) {
    out.push(text(M, y, "The news feed didn't answer today. Enjoy the puzzles instead!", { size: 9.5, color: GREY }));
    y += 14;
  }
  let used = 0;
  p.world.news.forEach((n, i) => {
    const lines = wrap(n.text, 9.2, CW - 20, 3);
    if (used + lines.length > 12) return;
    out.push(`<circle cx="${M + 6}" cy="${y - 3.3}" r="6" fill="${i === 0 ? ACCENT : PAPER}" stroke="${i === 0 ? ACCENT : LIGHT}"/>`);
    out.push(text(M + 6, y - 0.6, String(i + 1), { size: 7, bold: true, color: i === 0 ? "#fff" : NAVY, anchor: "middle" }));
    lines.forEach((l, k) => out.push(text(M + 18, y + k * 11.5, l, { size: 9.2, semi: i === 0 && k === 0 && lines.length === 1 })));
    y += lines.length * 11.5 + 5;
    used += lines.length;
  });
  if (p.world.mostRead.length) {
    out.push(text(M, y + 2, fit1(`Most looked up: ${p.world.mostRead.slice(0, 5).join(" · ")}`, 7.8, CW), { size: 7.8, italic: true, color: GREY }));
    y += 12;
  }

  // Puzzles row
  y += 22;
  const cell = 24;
  out.push(section(M, y, `Sudoku · ${z.sudoku.level}`, cell * 9, NAVY, 12));
  out.push(text(M, y + 12, "Fill every row, column and box with 1-9.", { size: 7.2, color: GREY }));
  const sy = y + 20;
  out.push(sudokuSvg(z.sudoku.puzzle, M, sy, cell));
  const wx = M + cell * 9 + 24;
  out.push(section(wx, y, "Word search", W - M - wx, KIND_COLOR.save, 12));
  out.push(text(wx, y + 12, "Some words come from your own day.", { size: 7.2, color: GREY }));
  const wcell = 15.5;
  out.push(wordSearchSvg(z.words, wx + 4, sy + 4, wcell));
  const listX = wx + z.words.size * wcell + 20;
  z.words.words.forEach((w, k) => {
    out.push(`<rect x="${listX}" y="${sy + 6 + k * 15}" width="7" height="7" rx="1.5" fill="none" stroke="${GREY}" stroke-width="0.7"/>`);
    out.push(text(listX + 11, sy + 13 + k * 15, fit1(w, 7.8, W - M - listX - 11), { size: 7.8 }));
  });

  // Fun row
  y = sy + cell * 9 + 30;
  const colW = (CW - 30) / 3;
  const col = (k: number) => M + k * (colW + 15);
  out.push(section(col(0), y, "Riddle", colW, SUN, 11));
  wrap(z.riddle[0], 8.8, colW, 5).forEach((l, k) => out.push(text(col(0), y + 16 + k * 11.2, l, { size: 8.8 })));
  out.push(section(col(1), y, "Unscramble", colW, KIND_COLOR.habit, 11));
  z.scrambles.forEach((s, k) => {
    out.push(text(col(1), y + 18 + k * 19, s.mixed.toUpperCase().split("").join(" "), { size: 10, display: true, color: NAVY }));
    out.push(line(col(1) + 84, y + 19 + k * 19, col(1) + colW, y + 19 + k * 19, GREY, 0.7));
  });
  out.push(section(col(2), y, "On this day", colW, KIND_COLOR.calendar, 11));
  let oy = y + 16;
  for (const o of p.world.onThisDay.slice(0, 3)) {
    const lines = wrap(`${o.year}: ${o.text}`, 7.7, colW, 3);
    if (oy + lines.length * 9.4 > y + 94) break;
    lines.forEach((l, k) => out.push(text(col(2), oy + k * 9.4, l, { size: 7.7 })));
    oy += lines.length * 9.4 + 4;
  }
  if (!p.world.onThisDay.length) out.push(text(col(2), oy, "(no history feed today)", { size: 8, color: GREY }));

  y += 102;
  const joke = wrap(z.joke, 8.8, CW - 60, 2);
  const jh = 14 + joke.length * 11;
  out.push(`<rect x="${M}" y="${y - 12}" width="${CW}" height="${jh}" rx="8" fill="${PAPER}"/>`);
  out.push(text(M + 12, y + 1, "HA!", { size: 10, display: true, color: ACCENT }));
  joke.forEach((l, k) => out.push(text(W / 2 + 12, y + k * 11, l, { size: 8.8, italic: true, anchor: "middle" })));
  y += jh;

  // Room before the answers: tomorrow's top 3, by hand.
  const ay = Math.max(y + 10, BOTTOM - 56);
  if (ay - y > 60) {
    y += 14;
    out.push(section(M, y, "Tomorrow's top 3", CW, SUN, 11));
    const gap = Math.max(16, Math.min(26, (ay - y - 30) / 3));
    for (let k = 0; k < 3; k++) {
      const yy = y + 20 + k * gap;
      out.push(`<rect x="${M}" y="${yy - 9}" width="10" height="10" rx="2" fill="none" stroke="${NAVY}" stroke-width="0.9"/>`);
      out.push(line(M + 18, yy + 1, W - M, yy + 1));
    }
  }
  // Yesterday's answers, upside down.
  const ah = BOTTOM - ay;
  const cx = W / 2;
  const cy = ay + ah / 2;
  const ans: string[] = [];
  ans.push(`<rect x="${M}" y="${ay}" width="${CW}" height="${ah}" rx="8" fill="none" stroke="${LIGHT}" stroke-dasharray="3 3"/>`);
  ans.push(text(M + 10, ay + 13, "Yesterday's answers", { size: 8.5, display: true, color: NAVY }));
  const riddle = wrap(`Riddle: ${z.yesterday.riddle[0]} ${z.yesterday.riddle[1]}.`, 7.8, CW - 90, 2);
  riddle.forEach((l, k) => ans.push(text(M + 10, ay + 24 + k * 9.5, l, { size: 7.8 })));
  ans.push(text(M + 10, ay + 24 + riddle.length * 9.5, `Unscramble: ${z.yesterday.scrambles.join(", ")}`, { size: 7.8 }));
  if (p.extras?.word) ans.push(text(M + 10, ay + 24 + riddle.length * 9.5 + 9.5, `Today's Quizit: ${clean(p.extras.word.word)}`, { size: 7.8, semi: true }));
  const mc = Math.min(6, (ah - 8) / 9);
  ans.push(sudokuSvg(z.yesterday.sudoku.solution, W - M - 9 * mc - 6, ay + 4, mc, z.yesterday.sudoku.puzzle));
  out.push(`<g transform="rotate(180 ${cx} ${cy})">${ans.join("")}</g>`);
  return page(out.join("\n"), `${longDay(p.day)} · side ${side} of ${of}`);
}

// ───────── Sunday's second sheet: the week, and a bonus round ─────────

function nestSvg(svg: string, x: number, y: number, w: number, h: number): string {
  return svg.replace(/^<svg ([^>]*?)width="\d+" height="\d+"/, (_, pre: string) => `<svg ${pre}x="${x}" y="${y}" width="${w}" height="${h}"`);
}

function weekSide(p: PrintInput): string {
  const out: string[] = [];
  const week = p.week ?? [];
  let y = miniHead(out, "Your week", `${monthDay(week[0]?.day ?? p.day).replace(/, \d{4}$/, "")} to ${monthDay(week.at(-1)?.day ?? p.day)}`);
  const sum = (f: (t: DayTotals) => number) => week.reduce((n, d) => n + f(d.totals), 0);
  const screenDays = week.filter((d) => d.totals.screenMin !== null);
  const screen = sum((t) => t.screenMin ?? 0);
  const games = sum((t) => t.gameMin);
  const hDone = sum((t) => t.habitsDone);
  const hTotal = sum((t) => t.habitsTotal);
  const saves = sum((t) => t.saves);
  const tw = (CW - 3 * 8) / 4;
  const tiles: [string, string, string][] = [
    [screenDays.length ? duration((screen / screenDays.length) * 60_000) : "–", "screen a day", KIND_COLOR.screen],
    [games ? duration(games * 60_000) : "–", "games, total", KIND_COLOR.game],
    [hTotal ? `${hDone} of ${hTotal}` : "–", "habits done", KIND_COLOR.habit],
    [String(saves || "–"), "things saved", KIND_COLOR.save],
  ];
  tiles.forEach(([v, l, c], k) => out.push(statTile(M + k * (tw + 8), y - 6, tw, v, l, c)));
  y += 64;

  out.push(section(M, y, "Day by day", CW, NAVY));
  y += 18;
  const cols = [M + 8, M + 150, M + 250, M + 350, M + 450];
  out.push(`<rect x="${M}" y="${y - 10}" width="${CW}" height="15" rx="4" fill="${PAPER}"/>`);
  ["Day", "Screen", "Games", "Habits", "Saved"].forEach((h, k) => out.push(text(cols[k]!, y, h.toUpperCase(), { size: 7, semi: true, color: GREY })));
  y += 17;
  const bestHabits = Math.max(0, ...week.map((d) => (d.totals.habitsTotal ? d.totals.habitsDone / d.totals.habitsTotal : 0)));
  for (const d of week) {
    const t = d.totals;
    const name = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${d.day}T12:00:00Z`));
    const vals = [name, t.screenMin !== null ? duration(t.screenMin * 60_000) : "–", t.gameMin ? duration(t.gameMin * 60_000) : "–", t.habitsTotal ? `${t.habitsDone}/${t.habitsTotal}` : "–", String(t.saves || "–")];
    vals.forEach((v, k) => out.push(text(cols[k]!, y, v, { size: 9.2, semi: k === 0 })));
    if (bestHabits > 0 && t.habitsTotal && t.habitsDone / t.habitsTotal === bestHabits) out.push(`<circle cx="${cols[3]! - 6}" cy="${y - 3}" r="2.6" fill="${KIND_COLOR.habit}"/>`);
    out.push(line(M, y + 5.5, W - M, y + 5.5, LIGHT, 0.6));
    y += 17.5;
  }
  const bars: Bar[] = week.map((d) => ({
    label: new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d.day}T12:00:00Z`)),
    value: d.totals.screenMin ?? 0,
    extra: d.totals.gameMin || undefined,
  }));
  if (bars.some((b) => b.value || b.extra)) {
    y += 14;
    const h = CW * (340 / 900);
    out.push(nestSvg(barChartSvg(bars, "Screen time and games", { legend: ["screen time", "games"], width: 900, height: 340 }), M, y, CW, h));
    y += h + 14;
  }
  if (BOTTOM - y > 90) {
    y += 6;
    out.push(section(M, y, "Next week, I want to…", CW, SUN));
    for (let yy = y + 26; yy <= BOTTOM - 4; yy += 24) out.push(line(M, yy, W - M, yy));
  }
  return page(out.join("\n"), `${longDay(p.day)} · side 3 of 4`);
}

function bonusSide(p: PrintInput): string {
  const out: string[] = [];
  let y = miniHead(out, "Bonus round", "a slower puzzle for a slow Sunday");
  const s = p.bonus ?? p.puzzles.yesterday.sudoku;
  const cell = 34;
  const gx = (W - cell * 9) / 2;
  out.push(section(gx, y + 4, `Big sudoku · ${s.level}`, cell * 9, NAVY, 12.5));
  out.push(sudokuSvg(s.puzzle, gx, y + 16, cell));
  y += 16 + cell * 9 + 34;
  if (p.world.onThisDay.length > 3) {
    out.push(section(M, y, "More from this day in history", CW, KIND_COLOR.calendar, 11.5));
    y += 16;
    for (const o of p.world.onThisDay.slice(3, 6)) {
      const lines = wrap(`${o.year}: ${o.text}`, 8.5, CW, 2);
      lines.forEach((l, k) => out.push(text(M, y + k * 10.5, l, { size: 8.5 })));
      y += lines.length * 10.5 + 4;
    }
    y += 14;
  }
  out.push(section(M, y, "Doodle, plan, or write tomorrow's top 3", CW, ACCENT, 11.5));
  out.push(`<rect x="${M}" y="${y + 10}" width="${CW}" height="${Math.max(40, BOTTOM - 58 - y - 10)}" rx="9" fill="none" stroke="${LIGHT}"/>`);
  // Bonus answers, upside down and tiny.
  const mc = 5.2;
  const ax = W - M - 9 * mc;
  const ay = BOTTOM - 9 * mc;
  out.push(`<g transform="rotate(180 ${ax + 4.5 * mc} ${ay + 4.5 * mc})">${sudokuSvg(s.solution, ax, ay, mc, s.puzzle)}</g>`);
  out.push(text(ax - 8, ay + 4.5 * mc + 3, "answers (upside down)", { size: 6.5, color: SOFT, anchor: "end" }));
  return page(out.join("\n"), `${longDay(p.day)} · side 4 of 4`);
}

/** The pages as SVG: always one double-sided sheet, plus a second sheet on Sundays. */
export function printPages(p: PrintInput): string[] {
  const sunday = Boolean(p.week?.length);
  const pages = [front(p), back(p, 2, sunday ? 4 : 2)];
  if (sunday) pages.push(weekSide(p), bonusSide(p));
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

/** Render one page to pixels with the bundled fonts. */
export async function renderPage(svg: string, dpi: number): Promise<{ width: number; height: number; pixels: Buffer }> {
  const r = await renderAsync(svg, { fitTo: { mode: "width", value: Math.round((W / 72) * dpi) }, font: resvgFonts(), background: "#ffffff" });
  return { width: r.width, height: r.height, pixels: r.pixels };
}

/** Render the pages (off the main thread) and build the PDF. 170 dpi keeps text crisp and the file small. */
export async function printPdf(p: PrintInput, dpi = 170): Promise<{ pdf: Buffer; pages: number }> {
  const svgs = printPages(p);
  const images = [];
  for (const svg of svgs) {
    const r = await renderPage(svg, dpi);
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
