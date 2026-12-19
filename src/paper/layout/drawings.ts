// Original monochrome drawings for the paper. Each is drawn in a 200 × 150 box and placed with a transform.
// Gray fills keep ink light; outlines are thin so back-side show-through stays faint.
import { circle, INK, text } from "./svg.js";

const G1 = "#d9d9d9";
const G2 = "#b5b5b5";
const G3 = "#7d7d7d";
const G4 = "#3c3c3c";

const S = (d: string, fill = "none", stroke = INK, sw = 1.2) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;

export const DRAWINGS: Record<string, string> = {
  octopus: [
    S("M70 70 C70 30 130 30 130 70 C130 88 118 96 100 96 C82 96 70 88 70 70 Z", G1),
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const x = 74 + i * 10.5;
      const dir = i < 3 ? -1 : 1;
      return S(`M${x} 92 C${x + dir * 6} 112 ${x + dir * 22} 118 ${x + dir * (30 + i * 3)} ${130 - (i % 2) * 8}`, "none", INK, 2.2);
    }),
    ...[0, 1, 2, 3].map((k) => circle(64 - k * 9, 104 + k * 9, 2.1, "#ffffff", INK, 0.8)),
    circle(88, 66, 5, "#ffffff"),
    circle(112, 66, 5, "#ffffff"),
    circle(89, 67, 2.2, G4, G4),
    circle(113, 67, 2.2, G4, G4),
  ].join(""),
  jellyfish: [
    S("M50 70 C50 25 150 25 150 70 C135 64 122 74 108 68 C96 74 82 64 66 72 C60 70 55 70 50 70 Z", G1),
    S("M56 69 C70 62 84 72 98 66 C112 72 126 62 144 69", "none", G3, 1),
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => S(`M${62 + i * 13} 72 C${58 + i * 13} 92 ${70 + i * 13} 106 ${62 + i * 13} 140`, "none", G3, 0.9)),
    ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => circle(56 + i * 11, 70 - Math.sin((i / 8) * Math.PI) * 3, 1.8, "#ffffff", INK, 0.8)),
  ].join(""),
  moon: [
    circle(100, 75, 58, G1, INK, 1.2),
    S("M70 52 C80 44 96 48 98 58 C100 70 84 76 74 70 C66 66 64 58 70 52 Z", G2, G3, 0.8),
    S("M108 82 C118 74 136 80 136 92 C136 104 118 108 110 100 C104 94 104 88 108 82 Z", G2, G3, 0.8),
    S("M88 96 C94 92 100 96 98 104 C96 110 88 110 86 104 C85 100 85 98 88 96 Z", G2, G3, 0.8),
    S("M116 46 C122 44 128 48 126 54 C124 58 118 58 116 54 Z", G2, G3, 0.8),
    circle(80, 110, 4, "none", G3, 0.8),
    circle(128, 66, 3, "none", G3, 0.8),
  ].join(""),
  camel: [
    S("M40 92 C40 78 52 72 62 74 C66 58 80 56 86 70 C92 58 106 58 110 72 C118 74 124 76 128 70 L136 52 C138 46 146 44 150 48 L156 50 C158 52 156 56 152 56 L146 56 L140 80 C136 92 128 96 118 96 L50 96 C44 96 40 95 40 92 Z", G1),
    S("M52 96 L50 128 M64 96 L66 128 M106 96 L104 128 M118 96 L120 128", "none", INK, 2.2),
    S("M40 90 C34 92 32 100 34 106", "none", INK, 1.2),
    circle(149, 50, 1.4, G4, G4),
  ].join(""),
  fish: [
    S("M40 75 C60 50 120 48 150 75 C120 102 60 100 40 75 Z", G1),
    S("M150 75 L178 58 L172 75 L178 92 Z", G2),
    S("M70 58 C78 66 78 84 70 92", "none", G3, 0.9),
    circle(58, 72, 3.2, "#ffffff"),
    circle(58, 72, 1.4, G4, G4),
    S("M90 60 C100 66 112 66 124 62", "none", G3, 0.8),
    ...[0, 1, 2].map((i) => S(`M${20 + i * 6} ${110 + i * 6} C${40 + i * 10} ${104 + i * 4} ${70 + i * 10} ${112 + i * 2} ${100 + i * 20} ${108 + i * 4}`, "none", G2, 1)),
  ].join(""),
  waves: [
    S("M20 45 C40 20 60 20 80 45 C100 70 120 70 140 45 C160 20 180 20 190 32", "none", INK, 1.6),
    S("M20 85 C40 110 60 110 80 85 C100 60 120 60 140 85 C160 110 180 110 190 98", "none", G3, 1.6),
    S("M20 130 L190 130", "none", INK, 1.6),
    text(196, 49, "noise", { face: "sansSemi", size: 9, anchor: "end" }),
    text(196, 102, "inverse", { face: "sansSemi", size: 9, anchor: "end", fill: G3 }),
    text(196, 144, "together", { face: "sansSemi", size: 9, anchor: "end" }),
  ].join(""),
  runner: [
    circle(118, 32, 10, G1),
    S("M112 44 L98 82 L72 96 M98 82 L110 104 L100 132 M108 52 L134 64 L150 54 M108 52 L84 62 L74 50", "none", INK, 3),
    S("M30 136 L180 136", "none", G2, 1),
    S("M40 70 L60 70 M34 82 L54 82 M44 94 L60 94", "none", G2, 1.4),
  ].join(""),
  notes: [
    S("M30 110 L180 110 M30 96 L180 96 M30 82 L180 82 M30 68 L180 68 M30 54 L180 54", "none", G2, 0.8),
    S("M70 104 L70 50 L120 40 L120 92", "none", INK, 1.8),
    `<ellipse cx="63" cy="104" rx="8" ry="6" fill="${G4}" transform="rotate(-20 63 104)"/>`,
    `<ellipse cx="113" cy="93" rx="8" ry="6" fill="${G4}" transform="rotate(-20 113 93)"/>`,
    S("M70 58 L120 48", "none", INK, 4),
    S("M140 80 C150 70 160 70 168 78", "none", G3, 1.2),
  ].join(""),
  patch: [
    S("M30 100 C50 60 90 60 110 100", "none", INK, 0),
    S("M40 112 C40 80 70 64 100 70 C112 72 116 78 110 82 C80 82 62 96 58 116 C56 122 42 122 40 112 Z", G1),
    circle(150, 86, 26, G2, INK, 1),
    circle(150, 86, 17, "#ffffff", G4, 1),
    circle(150, 86, 8, G3, G4, 1),
    S("M126 86 C136 70 160 70 170 82", "none", G4, 1),
    text(150, 130, "“toaster”", { face: "italic", size: 10, anchor: "middle" }),
  ].join(""),
  layers: [
    ...[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="60" y="${40 + i * 12}" width="80" height="11" fill="${i % 2 ? G1 : G2}" stroke="${INK}" stroke-width="0.6"/>`),
    S("M100 34 L100 14 M92 22 L100 14 L108 22", "none", INK, 1.6),
    S("M100 130 L100 150 M92 142 L100 150 L108 142", "none", INK, 1.6),
    text(150, 30, "weak", { face: "sansSemi", size: 9 }),
    S("M30 80 L54 80 M146 80 L170 80", "none", G3, 1.4),
    text(176, 84, "strong", { face: "sansSemi", size: 9 }),
  ].join(""),
  curve: [
    S("M30 20 L30 130 L190 130", "none", INK, 1),
    S("M30 26 C42 80 60 104 90 112 C120 118 150 120 186 121", "none", INK, 2),
    S("M70 105 C74 60 80 46 86 40 C90 70 110 90 140 98", "none", G3, 1.3),
    text(34, 16, "remembered", { face: "sansSemi", size: 8 }),
    text(190, 145, "time", { face: "sansSemi", size: 8, anchor: "end" }),
    text(146, 92, "with a review", { face: "italic", size: 8, fill: G3 }),
  ].join(""),
  seal: [
    S("M30 100 C40 70 80 60 120 66 C150 70 170 84 176 98 C178 106 170 110 160 106 C150 102 140 104 130 110 C100 120 60 118 30 100 Z", G1),
    S("M150 80 C158 70 172 72 176 84", "none", INK, 1.2),
    circle(160, 80, 1.8, G4, G4),
    S("M60 112 L52 126 L72 122 Z", G2),
  ].join(""),
};

/** A small, expressive dodo in three poses (original drawing, facing right). */
export function dodo(x: number, y: number, s: number, pose: "read" | "pencil" | "wave" = "read"): string {
  const parts = [
    // tail tuft
    S("M14 40 C6 36 4 28 9 24 M16 36 C10 30 11 23 16 21 M18 33 C15 27 18 21 22 21", "none", INK, 1.3),
    // body
    S("M16 44 C12 30 22 20 36 20 C44 20 48 23 50 27 C56 28 60 34 60 42 C60 54 50 60 38 60 C26 60 18 54 16 44 Z", G2, INK, 1.4),
    // neck and head
    S("M44 28 C42 18 46 8 56 7 C64 6 69 12 68 19 C67 25 62 28 56 29", G2, INK, 1.4),
    // big hooked beak
    S("M64 12 C72 10 82 13 84 19 C85 23 82 25 78 24 C74 23 70 22 66 23", G1, INK, 1.3),
    S("M84 19 C85 23 82 26 78 25", "none", INK, 1.3),
    // eye and cheek
    circle(60, 14, 2.6, "#ffffff", INK, 1),
    circle(60.8, 14.2, 1.2, INK, INK),
    // wing
    S("M28 36 C34 32 44 34 46 42 C40 46 32 46 28 42 Z", G1, INK, 1.1),
    // legs
    S("M32 60 L31 70 M44 60 L46 70 M27 70 L35 70 M42 70 L50 70", "none", INK, 1.6),
  ];
  if (pose === "read")
    parts.push(`<rect x="44" y="34" width="22" height="16" fill="#ffffff" stroke="${INK}" stroke-width="1.1" transform="rotate(-10 55 42)"/>`, S("M55 34 L54 50", "none", INK, 0.8), S("M47 39 L52 38.5 M47 43 L52 42.5 M57 38 L62 37 M57 42 L62 41", "none", G3, 0.7));
  if (pose === "pencil") parts.push(S("M48 6 L60 0", "none", INK, 2.6), S("M60 0 L63 -1.4", "none", G3, 2.6));
  if (pose === "wave") parts.push(S("M30 34 C30 22 38 16 44 18 C42 26 38 32 32 38", G1, INK, 1.1));
  return `<g transform="translate(${x} ${y}) scale(${s})">${parts.join("")}</g>`;
}

export function weatherIcon(kind: string, x: number, y: number, r = 6): string {
  const sun = [circle(x, y, r * 0.55, "#ffffff", INK, 1.1), ...Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return `<line x1="${(x + Math.cos(a) * r * 0.8).toFixed(1)}" y1="${(y + Math.sin(a) * r * 0.8).toFixed(1)}" x2="${(x + Math.cos(a) * r * 1.15).toFixed(1)}" y2="${(y + Math.sin(a) * r * 1.15).toFixed(1)}" stroke="${INK}" stroke-width="1.1"/>`;
  })].join("");
  const cloud = (cx: number, cy: number) => S(`M${cx - r} ${cy + r * 0.4} C${cx - r * 1.2} ${cy - r * 0.3} ${cx - r * 0.4} ${cy - r * 0.6} ${cx - r * 0.1} ${cy - r * 0.3} C${cx + r * 0.1} ${cy - r} ${cx + r} ${cy - r * 0.8} ${cx + r * 0.9} ${cy - r * 0.1} C${cx + r * 1.4} ${cy} ${cx + r * 1.3} ${cy + r * 0.5} ${cx + r * 0.9} ${cy + r * 0.5} Z`, "#ffffff", INK, 1.1);
  switch (kind) {
    case "partly":
      return `<g>${sun.replace(new RegExp(`cx="${x.toFixed(1)}"`, "g"), `cx="${(x - r * 0.4).toFixed(1)}"`)}${cloud(x + r * 0.3, y + r * 0.3)}</g>`;
    case "cloud":
    case "fog":
      return cloud(x, y);
    case "rain":
      return `${cloud(x, y - r * 0.2)}${[0, 1, 2].map((i) => `<line x1="${x - r * 0.6 + i * r * 0.6}" y1="${y + r * 0.6}" x2="${x - r * 0.8 + i * r * 0.6}" y2="${y + r * 1.1}" stroke="${INK}" stroke-width="1"/>`).join("")}`;
    case "wind":
      return S(`M${x - r} ${y - r * 0.3} L${x + r * 0.5} ${y - r * 0.3} C${x + r} ${y - r * 0.3} ${x + r} ${y - r} ${x + r * 0.5} ${y - r} M${x - r} ${y + r * 0.3} L${x + r * 0.8} ${y + r * 0.3} C${x + r * 1.3} ${y + r * 0.3} ${x + r * 1.3} ${y + r} ${x + r * 0.8} ${y + r}`, "none", INK, 1.1);
    default:
      return sun;
  }
}

/** Ventura County, simplified: coastline, towns as dots. Used by the map mystery and local stories. */
export function countyMap(x: number, y: number, w: number, h: number, towns: { label: string; lat: number; lon: number; name?: string }[], showNames: boolean): string {
  const lon0 = -119.35;
  const lon1 = -118.7;
  const lat0 = 34.1;
  const lat1 = 34.5;
  const px = (lon: number) => x + ((lon - lon0) / (lon1 - lon0)) * w;
  const py = (lat: number) => y + h - ((lat - lat0) / (lat1 - lat0)) * h;
  // Approximate coastline from Carpinteria-ish to Point Mugu and on toward Malibu (simplified).
  const coast: [number, number][] = [[34.42, -119.35], [34.37, -119.29], [34.32, -119.26], [34.28, -119.24], [34.24, -119.22], [34.2, -119.2], [34.15, -119.2], [34.12, -119.14], [34.1, -119.06]];
  const d = coast.map(([la, lo], i) => `${i ? "L" : "M"}${px(lo).toFixed(1)} ${py(la).toFixed(1)}`).join(" ");
  const sea = `${d} L${px(-119.06)} ${y + h} L${x} ${y + h} L${x} ${py(34.42)} Z`;
  const parts = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#ffffff" stroke="${G2}" stroke-width="0.6"/>`, `<path d="${sea}" fill="${G1}" stroke="none"/>`, `<path d="${d}" fill="none" stroke="${G4}" stroke-width="1"/>`];
  parts.push(text(x + 8, y + h - 8, "Pacific", { face: "italic", size: 8, fill: G3 }));
  parts.push(S(`M${x + w - 14} ${y + 22} L${x + w - 14} ${y + 8} M${x + w - 18} ${y + 13} L${x + w - 14} ${y + 8} L${x + w - 10} ${y + 13}`, "none", INK, 1), text(x + w - 14, y + 31, "N", { face: "sansBold", size: 7, anchor: "middle" }));
  for (const t of towns) {
    const cx = px(t.lon);
    const cy = py(t.lat);
    parts.push(circle(cx, cy, 3.2, INK, INK, 0.8));
    parts.push(text(cx + 5, cy + 3.5, showNames && t.name ? `${t.label} ${t.name}` : t.label, { face: "sansBold", size: 9 }));
  }
  return parts.join("");
}

/** Arrows showing Santa Ana flow over a sketch of the coast. */
export function santaAnaMap(x: number, y: number, w: number, h: number): string {
  const parts = [countyMap(x, y, w, h, [{ label: "", lat: 34.275, lon: -119.229, name: "" }], false)];
  for (const [ax, ay] of [[0.85, 0.15], [0.7, 0.3], [0.55, 0.45]] as const) {
    const sx = x + ax * w;
    const sy = y + ay * h;
    parts.push(S(`M${sx} ${sy} L${sx - 34} ${sy + 26} M${sx - 34} ${sy + 26} L${sx - 24} ${sy + 24} M${sx - 34} ${sy + 26} L${sx - 32} ${sy + 16}`, "none", INK, 1.6));
  }
  parts.push(text(x + w - 8, y + 14, "high desert", { face: "sansSemi", size: 8, anchor: "end" }));
  return parts.join("");
}

export function drawing(id: string, x: number, y: number, w: number): string {
  const body = DRAWINGS[id];
  if (!body) return "";
  const s = w / 200;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})">${body}</g>`;
}
