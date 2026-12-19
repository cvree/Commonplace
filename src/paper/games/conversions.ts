// Four conversions across at least three kinds of measurement. Every answer is computed from exact factors and
// rounded ONCE at the end; the key prints the unit. U.S. customary liquid measures are named as such.
import { seeded } from "../../puzzles.js";
import type { Conversion } from "../types.js";

type Kind = "length" | "mass" | "volume" | "time" | "temperature" | "kitchen";

interface Rule {
  id: string;
  kind: Kind;
  fromUnit: string;
  toUnit: string;
  /** Converts a value in fromUnit to toUnit exactly. */
  f: (x: number) => number;
  values: number[];
  decimals: number;
  /** How to print the given value ("2½ cups"). */
  show?: (x: number) => string;
  note?: string;
}

const MI_KM = 1.609344; // exact
const IN_CM = 2.54; // exact
const LB_KG = 0.45359237; // exact
const OZ_G = 28.349523125; // exact avoirdupois ounce
const USCUP_ML = 236.5882365; // exact U.S. customary cup
const FLOZ_ML = 29.5735295625; // exact U.S. fluid ounce

const frac = (x: number) => {
  const whole = Math.floor(x);
  const part = x - whole;
  const sym = part === 0.5 ? "½" : part === 0.25 ? "¼" : part === 0.75 ? "¾" : part === 0 ? "" : String(part);
  return `${whole || ""}${sym}` || "0";
};

export const RULES: Rule[] = [
  { id: "mi-km", kind: "length", fromUnit: "miles", toUnit: "km", f: (x) => x * MI_KM, values: [1, 3, 5, 6.2, 13.1, 26.2], decimals: 1 },
  { id: "km-mi", kind: "length", fromUnit: "km", toUnit: "miles", f: (x) => x / MI_KM, values: [5, 10, 21.1, 42.2, 8], decimals: 1 },
  { id: "in-cm", kind: "length", fromUnit: "inches", toUnit: "cm", f: (x) => x * IN_CM, values: [6, 12, 15.6, 27, 65], decimals: 1 },
  { id: "ft-m", kind: "length", fromUnit: "feet", toUnit: "m", f: (x) => (x * 12 * IN_CM) / 100, values: [6, 10, 29, 100, 5280], decimals: 1 },
  { id: "yd-m", kind: "length", fromUnit: "yards", toUnit: "m", f: (x) => (x * 36 * IN_CM) / 100, values: [10, 40, 100], decimals: 1 },
  { id: "in-ft", kind: "length", fromUnit: "inches", toUnit: "feet", f: (x) => x / 12, values: [30, 42, 66, 90], decimals: 1 },
  { id: "lb-kg", kind: "mass", fromUnit: "lb", toUnit: "kg", f: (x) => x * LB_KG, values: [5, 25, 45, 135, 225], decimals: 1 },
  { id: "kg-lb", kind: "mass", fromUnit: "kg", toUnit: "lb", f: (x) => x / LB_KG, values: [1, 2.5, 20, 70], decimals: 1 },
  { id: "oz-g", kind: "mass", fromUnit: "oz (weight)", toUnit: "g", f: (x) => x * OZ_G, values: [1, 4, 8, 16], decimals: 0 },
  { id: "g-oz", kind: "mass", fromUnit: "g", toUnit: "oz (weight)", f: (x) => x / OZ_G, values: [100, 250, 500], decimals: 1 },
  { id: "ml-l", kind: "volume", fromUnit: "mL", toUnit: "L", f: (x) => x / 1000, values: [330, 500, 750, 1890], decimals: 2 },
  { id: "l-ml", kind: "volume", fromUnit: "L", toUnit: "mL", f: (x) => x * 1000, values: [0.25, 1.5, 2.2], decimals: 0 },
  { id: "floz-ml", kind: "volume", fromUnit: "U.S. fl oz", toUnit: "mL", f: (x) => x * FLOZ_ML, values: [8, 12, 16, 20], decimals: 0 },
  { id: "min-h", kind: "time", fromUnit: "minutes", toUnit: "hours", f: (x) => x / 60, values: [45, 90, 135, 200], decimals: 2 },
  { id: "h-min", kind: "time", fromUnit: "hours", toUnit: "minutes", f: (x) => x * 60, values: [1.25, 2.4, 3.75], decimals: 0 },
  { id: "s-min", kind: "time", fromUnit: "seconds", toUnit: "minutes", f: (x) => x / 60, values: [150, 420, 1000], decimals: 1 },
  { id: "f-c", kind: "temperature", fromUnit: "°F", toUnit: "°C", f: (x) => ((x - 32) * 5) / 9, values: [32, 68, 98.6, 350, 425], decimals: 0 },
  { id: "c-f", kind: "temperature", fromUnit: "°C", toUnit: "°F", f: (x) => (x * 9) / 5 + 32, values: [-40, 20, 37, 180], decimals: 0 },
  { id: "cup-floz", kind: "kitchen", fromUnit: "U.S. cups", toUnit: "U.S. fl oz", f: (x) => x * 8, values: [0.75, 1.5, 2.5, 3], decimals: 0, show: (x) => `${frac(x)} cups` },
  { id: "cup-ml", kind: "kitchen", fromUnit: "U.S. cups", toUnit: "mL", f: (x) => x * USCUP_ML, values: [0.5, 1, 2, 3], decimals: 0, show: (x) => `${frac(x)} ${x === 1 ? "cup" : "cups"}` },
  { id: "tbsp-tsp", kind: "kitchen", fromUnit: "tbsp", toUnit: "tsp", f: (x) => x * 3, values: [2, 4, 5.5], decimals: 1 },
  { id: "tbsp-cup", kind: "kitchen", fromUnit: "tbsp", toUnit: "U.S. cups", f: (x) => x / 16, values: [4, 8, 12], decimals: 2 },
];

function fmt(x: number, decimals: number): string {
  const r = Math.round(x * 10 ** decimals) / 10 ** decimals;
  const s = r.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: decimals });
  return s === "-0" ? "0" : s;
}

const UNIT_SHORT: Record<string, string> = { "U.S. cups": "cups", "oz (weight)": "oz", "U.S. fl oz": "fl oz" };

export interface ConversionSet {
  rows: Conversion[];
  kinds: Kind[];
  ruleIds: string[];
  note: string;
}

/** Pick four conversions across ≥ 3 kinds, avoiding rule ids used recently. */
export function makeConversions(seed: string, avoid: Set<string> = new Set()): ConversionSet {
  const rnd = seeded(`conv:${seed}`);
  const pool = RULES.filter((r) => !avoid.has(r.id));
  const usable = pool.length >= 8 ? pool : RULES;
  const order = [...usable].sort(() => rnd() - 0.5);
  const picked: Rule[] = [];
  const kinds = new Set<Kind>();
  // First pass: one per kind until we have 3 kinds; then fill.
  for (const r of order) {
    if (picked.length >= 3) break;
    if (!kinds.has(r.kind)) picked.push(r), kinds.add(r.kind);
  }
  for (const r of order) {
    if (picked.length >= 4) break;
    if (!picked.includes(r) && !picked.some((p) => p.kind === r.kind && p.fromUnit === r.toUnit)) picked.push(r), kinds.add(r.kind);
  }
  const decimalsUsed = new Set(picked.map((p) => p.decimals));
  const rows = picked.map((r) => {
    const v = r.values[Math.floor(rnd() * r.values.length)]!;
    const given = r.show ? r.show(v) : `${fmt(v, 2)} ${r.fromUnit === "U.S. fl oz" ? "fl oz" : r.fromUnit}`;
    const unit = UNIT_SHORT[r.toUnit] ?? r.toUnit;
    return { from: given, unit, answer: `${fmt(r.f(v), r.decimals)} ${unit}`, decimals: r.decimals };
  });
  const only = [...decimalsUsed][0];
  const note = decimalsUsed.size === 1
    ? `U.S. units. Round once, at the end, to ${only === 0 ? "a whole number" : only === 1 ? "one decimal place" : "two decimal places"}.`
    : "U.S. units. Round once, at the end, as marked on each line.";
  return {
    rows: rows.map((r) => ({ from: r.from, unit: r.unit, answer: r.answer, round: r.decimals === 0 ? "whole" : r.decimals === 1 ? "nearest 0.1" : "nearest 0.01" })),
    kinds: [...kinds],
    ruleIds: picked.map((p) => p.id),
    note,
  };
}

/** For tests: recompute a rule. */
export function convert(ruleId: string, x: number): number {
  const r = RULES.find((q) => q.id === ruleId);
  if (!r) throw new Error(`no rule ${ruleId}`);
  return r.f(x);
}
