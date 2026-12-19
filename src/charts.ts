import { Resvg } from "@resvg/resvg-js";
import type { MetricPoint } from "./db.js";
import { resvgFonts } from "./fonts.js";

const COLORS = ["#ff6b4a", "#3d7bff", "#1fbf8f", "#b05cff", "#f5b400", "#ff4fa3"];

export interface Series {
  label: string;
  points: { at: number; value: number }[];
}

/** Group points into one line per person + measurement, busiest first. */
export function toSeries(points: MetricPoint[], max = 4): Series[] {
  const map = new Map<string, Series>();
  for (const p of points) {
    const label = `${p.author_name} · ${p.name}${p.unit ? ` (${p.unit})` : ""}`;
    const s = map.get(label) ?? { label, points: [] };
    s.points.push({ at: p.at, value: p.value });
    map.set(label, s);
  }
  return [...map.values()].filter((s) => s.points.length >= 2).sort((a, b) => b.points.length - a.points.length).slice(0, max);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A clean line chart as SVG. Each line is scaled to its own range so different units still read clearly. */
export function chartSvg(series: Series[], title: string, timeZone: string, width = 900, height = 480): string {
  const pad = { l: 40, r: 50, t: 70, b: 80 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const legendRows = Math.ceil(series.length / 2);
  const all = series.flatMap((s) => s.points.map((p) => p.at));
  const t0 = Math.min(...all);
  const t1 = Math.max(...all);
  const x = (t: number) => pad.l + (t1 === t0 ? w / 2 : ((t - t0) / (t1 - t0)) * w);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" });
  const svgHeight = pad.t + h + 56 + legendRows * 26 + 10;

  const lines = series
    .map((s, i) => {
      const vals = s.points.map((p) => p.value);
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      const y = (v: number) => pad.t + (hi === lo ? h / 2 : h - ((v - lo) / (hi - lo)) * h);
      const color = COLORS[i % COLORS.length];
      const d = s.points.map((p, j) => `${j ? "L" : "M"}${x(p.at).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
      const dots = s.points.map((p) => `<circle cx="${x(p.at).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="5" fill="${color}"/>`).join("");
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${dots}`;
    })
    .join("");

  const legend = series
    .map((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const lx = pad.l + col * (w / 2);
      const ly = pad.t + h + 56 + row * 26;
      return `<rect x="${lx}" y="${ly - 12}" width="16" height="16" rx="4" fill="${COLORS[i % COLORS.length]}"/><text x="${lx + 24}" y="${ly + 2}" font-size="16" fill="#333">${esc(s.label)} <tspan font-weight="700">· now ${s.points[s.points.length - 1]!.value}</tspan></text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${svgHeight}" font-family="Inter, Helvetica, Arial, sans-serif">
<rect width="100%" height="100%" rx="18" fill="#fffaf3"/>
<text x="${pad.l}" y="44" font-size="26" font-weight="800" fill="#1d1d1f">${esc(title)}</text>
<line x1="${pad.l}" y1="${pad.t + h}" x2="${pad.l + w}" y2="${pad.t + h}" stroke="#e5ddd0" stroke-width="2"/>
<text x="${pad.l}" y="${pad.t + h + 26}" font-size="15" fill="#888">${fmt.format(t0)}</text>
<text x="${pad.l + w}" y="${pad.t + h + 26}" font-size="15" fill="#888" text-anchor="end">${fmt.format(t1)}</text>
${lines}${legend}
</svg>`;
}

export function chartPng(series: Series[], title: string, timeZone: string): Buffer {
  return new Resvg(chartSvg(series, title, timeZone), { font: resvgFonts() }).render().asPng();
}

export interface Bar {
  label: string;
  /** Minutes (or any number); drawn to scale. */
  value: number;
  /** Optional stacked second part, drawn on top in a second color (e.g. game time on top of screen time). */
  extra?: number;
}

const hm = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m}m`;
};

/** A day-by-day bar chart of minutes, with an optional goal line and a second stacked series. */
export function barChartSvg(bars: Bar[], title: string, opts: { goal?: number; legend?: [string, string]; width?: number; height?: number } = {}): string {
  const width = opts.width ?? 900;
  const height = opts.height ?? 460;
  const pad = { l: 40, r: 30, t: 76, b: opts.legend ? 92 : 64 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;
  const max = Math.max(1, opts.goal ?? 0, ...bars.map((b) => b.value + (b.extra ?? 0))) * 1.12;
  const slot = w / Math.max(1, bars.length);
  const bw = Math.min(64, slot * 0.62);
  const y = (v: number) => pad.t + h - (v / max) * h;
  const rects = bars
    .map((b, i) => {
      const cx = pad.l + slot * i + slot / 2;
      const top = y(b.value);
      const extraTop = y(b.value + (b.extra ?? 0));
      const total = b.value + (b.extra ?? 0);
      return [
        b.value > 0 ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${(pad.t + h - top).toFixed(1)}" rx="6" fill="${COLORS[1]}"/>` : "",
        b.extra ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${extraTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${(top - extraTop).toFixed(1)}" rx="6" fill="${COLORS[0]}"/>` : "",
        total > 0 ? `<text x="${cx.toFixed(1)}" y="${(extraTop - 8).toFixed(1)}" font-size="15" font-weight="700" fill="#333" text-anchor="middle">${hm(total)}</text>` : "",
        `<text x="${cx.toFixed(1)}" y="${pad.t + h + 24}" font-size="15" fill="#777" text-anchor="middle">${esc(b.label)}</text>`,
      ].join("");
    })
    .join("");
  const goal = opts.goal
    ? `<line x1="${pad.l}" y1="${y(opts.goal).toFixed(1)}" x2="${pad.l + w}" y2="${y(opts.goal).toFixed(1)}" stroke="${COLORS[2]}" stroke-width="3" stroke-dasharray="8 6"/><text x="${pad.l + w}" y="${(y(opts.goal) - 8).toFixed(1)}" font-size="14" fill="${COLORS[2]}" text-anchor="end" font-weight="700">goal ${hm(opts.goal)}</text>`
    : "";
  const legend = opts.legend
    ? opts.legend
        .map((l, i) => `<rect x="${pad.l + i * 220}" y="${height - 34}" width="16" height="16" rx="4" fill="${COLORS[i === 0 ? 1 : 0]}"/><text x="${pad.l + i * 220 + 24}" y="${height - 21}" font-size="15" fill="#333">${esc(l)}</text>`)
        .join("")
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, DejaVu Sans, Helvetica, Arial, sans-serif">
<rect width="100%" height="100%" rx="18" fill="#fffaf3"/>
<text x="${pad.l}" y="46" font-size="26" font-weight="800" fill="#1d1d1f">${esc(title)}</text>
<line x1="${pad.l}" y1="${pad.t + h}" x2="${pad.l + w}" y2="${pad.t + h}" stroke="#e5ddd0" stroke-width="2"/>
${goal}${rects}${legend}
</svg>`;
}

export function barChartPng(bars: Bar[], title: string, opts: Parameters<typeof barChartSvg>[2] = {}): Buffer {
  return new Resvg(barChartSvg(bars, title, opts), { font: resvgFonts() }).render().asPng();
}
