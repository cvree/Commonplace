// One practical math question, freshman–sophomore level. Each template computes its own answer from the numbers
// it draws, so the key can't drift from the question. Units are always stated; no trick depends on ambiguity.
import { seeded } from "../../puzzles.js";

export type MathKind = "discount" | "unitprice" | "proportion" | "algebra" | "probability" | "time" | "geometry" | "average" | "tip";

export interface MathQ {
  kind: MathKind;
  title: string;
  question: string;
  blanks: string[]; // labels for the answer lines
  answer: string;
  /** Numeric answers for tests. */
  values: number[];
}

const money = (x: number) => `$${x.toFixed(2).replace(/\.00$/, "")}`;
const pick = <T,>(rnd: () => number, a: T[]): T => a[Math.floor(rnd() * a.length)]!;

const TEMPLATES: Record<MathKind, (rnd: () => number) => MathQ> = {
  discount: (rnd) => {
    const price = pick(rnd, [24, 36, 48, 60, 72, 85, 120]);
    const pct = pick(rnd, [15, 20, 25, 30, 40]);
    const save = (price * pct) / 100;
    const item = pick(rnd, ["hoodie", "pair of running shoes", "desk lamp", "backpack", "rain jacket"]);
    return { kind: "discount", title: `The ${item.replace("pair of ", "")} is ${pct}% off`, question: `The tag on a ${item} says ${money(price)}. Before tax, what do you pay and how much do you save?`, blanks: ["Pay $", "Save $"], answer: `Pay ${money(price - save)}, save ${money(save)}.`, values: [price - save, save] };
  },
  unitprice: (rnd) => {
    const a = pick(rnd, [{ oz: 12, p: 3.99 }, { oz: 16, p: 4.79 }, { oz: 18, p: 5.49 }]);
    let b = pick(rnd, [{ oz: 24, p: 6.99 }, { oz: 32, p: 9.29 }, { oz: 28, p: 8.49 }]);
    const item = pick(rnd, ["peanut butter", "oats", "salsa", "coffee"]);
    const ua = a.p / a.oz;
    let ub = b.p / b.oz;
    if (Math.abs(ua - ub) < 0.005) b = { oz: b.oz, p: b.p - 0.6 }, (ub = b.p / b.oz);
    const better = ua < ub ? "small" : "big";
    return {
      kind: "unitprice",
      title: "Which jar is the better deal?",
      question: `A ${a.oz} oz jar of ${item} costs ${money(a.p)}. A ${b.oz} oz jar costs ${money(b.p)}. Which costs less per ounce, and by how many cents per ounce (nearest cent)?`,
      blanks: ["Jar", "¢ per oz cheaper"],
      answer: `The ${better === "small" ? `${a.oz} oz` : `${b.oz} oz`} jar, by ${Math.round(Math.abs(ua - ub) * 100)}¢ per oz.`,
      values: [Math.round(Math.abs(ua - ub) * 100)],
    };
  },
  proportion: (rnd) => {
    const base = pick(rnd, [12, 16, 18, 24]);
    const lb = pick(rnd, [2, 3, 4]);
    const want = pick(rnd, [30, 36, 40, 45].filter((w) => w !== base));
    const ans = Math.round(((lb * want) / base) * 100) / 100;
    return { kind: "proportion", title: "Scale the recipe", question: `A recipe makes ${base} tacos with ${lb} lb of chicken. How many pounds for ${want} tacos?`, blanks: ["lb"], answer: `${ans} lb (${lb} × ${want} ÷ ${base}).`, values: [ans] };
  },
  algebra: (rnd) => {
    const fee = pick(rnd, [5, 8, 10, 12]);
    const per = pick(rnd, [2, 3, 4]);
    const n = pick(rnd, [6, 7, 9, 11]);
    const total = fee + per * n;
    return { kind: "algebra", title: "How many games?", question: `Bowling costs $${fee} for shoes plus $${per} per game. You spent $${total}. How many games did you bowl?`, blanks: ["games"], answer: `${n} games: ${fee} + ${per}g = ${total}, so g = ${n}.`, values: [n] };
  },
  probability: (rnd) => {
    const red = pick(rnd, [3, 4, 5]);
    const blue = pick(rnd, [5, 6, 7]);
    const green = pick(rnd, [2, 3]);
    const total = red + blue + green;
    const g = gcd(blue, total);
    return { kind: "probability", title: "Grab a marble", question: `A bag holds ${red} red, ${blue} blue and ${green} green marbles. Without looking, what's the chance you pull a blue one? Give a fraction in lowest terms.`, blanks: ["Chance"], answer: `${blue / g}/${total / g}.`, values: [blue / total] };
  },
  time: (rnd) => {
    const startH = pick(rnd, [7, 8, 9]);
    const startM = pick(rnd, [10, 25, 40, 50]);
    const durH = pick(rnd, [1, 2]);
    const durM = pick(rnd, [35, 45, 55]);
    const end = startH * 60 + startM + durH * 60 + durM;
    const eh = Math.floor(end / 60);
    const em = end % 60;
    const label = (h: number, m: number) => `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
    return { kind: "time", title: "When does it end?", question: `A lab session starts at ${label(startH, startM)} and runs ${durH} hour${durH > 1 ? "s" : ""} ${durM} minutes. What time does it end?`, blanks: ["Ends at"], answer: `${label(eh, em)}.`, values: [end] };
  },
  geometry: (rnd) => {
    const w = pick(rnd, [8, 10, 12]);
    const l = pick(rnd, [11, 14, 15]);
    const rug = pick(rnd, [4, 5, 6]);
    const area = w * l - rug * rug;
    return { kind: "geometry", title: "How much floor shows?", question: `A room is ${w} ft by ${l} ft. A square rug ${rug} ft on each side sits in the middle. How many square feet of floor are still bare?`, blanks: ["sq ft"], answer: `${area} sq ft (${w * l} − ${rug * rug}).`, values: [area] };
  },
  average: (rnd) => {
    const scores = [pick(rnd, [78, 82, 85]), pick(rnd, [88, 90, 91]), pick(rnd, [70, 74, 76])];
    const target = pick(rnd, [82, 84, 85]);
    const need = target * 4 - scores.reduce((a, b) => a + b, 0);
    if (need > 100 || need < 0) return TEMPLATES.discount(rnd);
    return { kind: "average", title: "What do you need on the last quiz?", question: `Your quiz scores are ${scores.join(", ")}. What score on the fourth quiz brings your average to exactly ${target}?`, blanks: ["Score"], answer: `${need} (${target} × 4 − ${scores.reduce((a, b) => a + b, 0)}).`, values: [need] };
  },
  tip: (rnd) => {
    const bill = pick(rnd, [42, 56, 64, 78, 95]);
    const pct = pick(rnd, [15, 18, 20]);
    const people = pick(rnd, [2, 3, 4]);
    const total = bill * (1 + pct / 100);
    const each = Math.round((total / people) * 100) / 100;
    return { kind: "tip", title: "Split the bill", question: `Dinner is ${money(bill)} before tip. You add ${pct}% and split it evenly ${people} ways. What does each person pay, to the cent?`, blanks: ["Each $"], answer: `${money(each)} (${money(total)} ÷ ${people}).`, values: [each] };
  },
};

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

export const MATH_KINDS = Object.keys(TEMPLATES) as MathKind[];

export function makeMath(seed: string, avoidKinds: Set<string> = new Set()): MathQ {
  const rnd = seeded(`math:${seed}`);
  const kinds = MATH_KINDS.filter((k) => !avoidKinds.has(k));
  const kind = pick(rnd, kinds.length ? kinds : MATH_KINDS);
  return TEMPLATES[kind](rnd);
}
