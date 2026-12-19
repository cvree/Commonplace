// Renders sample printouts (a busy weekday and a Sunday) with made-up data, to check the layout by eye.
// npx tsx scripts/sample-printout.ts <out dir>
import { writeFileSync } from "node:fs";
import { printPages, printPdf, renderPage, type PrintInput } from "../src/print.js";
import { buildTimeline, dayBounds, dayTotals, type DayData } from "../src/timeline.js";
import { dailyPuzzles, makeSudoku } from "../src/puzzles.js";
import { deflateSync } from "node:zlib";

const out = process.argv[2] ?? ".";
const TZ = "America/Los_Angeles";
const DAY = "2026-12-18";
const b = dayBounds(DAY, TZ);
const h = (hh: number, mm = 0) => b.from + (hh * 60 + mm) * 60_000;
const titles = ["Cozy cabin build ideas", "How to make cold brew at home", "Ceramic mug shop on Etsy", "Leg day routine (no gym)", "Best budget mechanical keyboards", "Tokyo food guide", "Vocab: sonder", "Retinol beginner tips", "Minecraft redstone door tutorial", "Gift idea: pottery class", "Lo-fi playlist for studying", "Science of sleep (Kurzgesagt)", "Overnight oats 5 ways", "The Last of Us soundtrack", "Desk setup inspo", "How black holes evaporate", "Skincare order AM/PM", "Valorant crosshair codes", "Birthday cake for Mom", "Learn Japanese hiragana"];
const cols = ["Links", "Ideas", "Gifts", "Recipes", "Videos"];
const data: DayData = {
  day: DAY,
  games: [
    { game: "Valorant", started_at: h(13, 10), ended_at: h(14, 40) },
    { game: "Minecraft", started_at: h(19), ended_at: h(21, 15) },
    { game: "Stardew Valley", started_at: h(22), ended_at: h(23, 20) },
  ],
  habits: [
    { name: "Water", emoji: "", at: h(8, 5), result: "done" },
    { name: "Skincare AM", emoji: "", at: h(8, 20), result: "done" },
    { name: "Workout", emoji: "", at: h(17, 30), result: "done" },
    { name: "Read 20 min", emoji: "", at: h(22, 40), result: "skip" },
  ],
  openHabits: [{ name: "Journal", emoji: "" }, { name: "Skincare PM", emoji: "" }],
  saves: Array.from({ length: 34 }, (_, k) => ({ title: titles[k % titles.length]!, collection: cols[k % 5]!, emoji: "", at: h(7 + ((k * 37) % 16), (k * 13) % 60) })),
  reminders: [{ text: "Call grandma", due_at: h(17), done: true }, { text: "Pay phone bill", due_at: h(12), done: false }],
  calendar: [
    { summary: "Chem 201 lecture", start: h(9), end: h(10, 15), allDay: false },
    { summary: "Dentist", start: h(15), end: h(16), allDay: false },
    { summary: "Dinner with Alex", start: h(18, 30), end: h(19), allDay: false },
  ],
  screen: { total_min: 274, pickups: 88, apps: [{ app: "Instagram", minutes: 82 }, { app: "YouTube", minutes: 64 }, { app: "Discord", minutes: 51 }, { app: "TikTok", minutes: 40 }, { app: "Safari", minutes: 22 }] },
};
const events = buildTimeline(data, b);
const totals = dayTotals(data, events);
const base: PrintInput = {
  name: "cv",
  day: DAY,
  edition: "evening",
  timeZone: TZ,
  events,
  totals,
  topApps: data.screen!.apps,
  coming: [
    { at: null, text: "Mom's birthday" },
    { at: h(24 + 10), text: "Study group, library 2nd floor" },
    { at: h(24 + 14), text: "Pick up dry cleaning" },
  ],
  comingLabel: "Tomorrow",
  habits: ["Water", "Skincare AM", "Workout", "Read 20 min", "Journal", "Skincare PM", "Stretch"],
  world: {
    news: [
      { text: "Astronomers confirm water vapor in the atmosphere of a temperate super-Earth 120 light-years away." },
      { text: "The UN climate summit closes with a new agreement on methane cuts signed by 140 countries." },
      { text: "A record-breaking heat wave grips southern Australia as temperatures top 47 degrees Celsius." },
      { text: "The James Webb Space Telescope captures the most distant galaxy cluster ever observed." },
      { text: "Japan launches its first crewed lunar mission in partnership with NASA's Artemis program." },
    ],
    onThisDay: [
      { year: 1865, text: "The Thirteenth Amendment to the U.S. Constitution is proclaimed, abolishing slavery." },
      { year: 1958, text: "Project SCORE, the world's first communications satellite, is launched." },
      { year: 2010, text: "A Tunisian street vendor's protest sparks the Arab Spring." },
      { year: 1892, text: "Tchaikovsky's The Nutcracker premieres in Saint Petersburg." },
      { year: 1932, text: "The Chinese Red Army establishes a base in Sichuan." },
    ],
    mostRead: ["Avatar: Fire and Ash", "Christmas", "Taylor Swift", "2026 FIFA World Cup", "Bitcoin"],
  },
  puzzles: dailyPuzzles(`${DAY}:u1`, "2026-12-17:u1", 5, ["Valorant", "Minecraft", "Instagram", "Workout", "Water"]),
  extras: {
    word: { word: "laconic", definition: "Using very few words; brief and to the point." },
    quote: { text: "How we spend our days is, of course, how we spend our lives.", today: "Swap one scroll session for a walk." },
    birthdays: ["Mom · Dec 19 (tomorrow)", "Jordan · Dec 27 (in 9 days)"],
    fit: "8,430 steps · 6.8 h sleep · 178.6 lb",
  },
};
const sunday: PrintInput = {
  ...base,
  edition: "sunday",
  week: Array.from({ length: 7 }, (_, k) => ({ day: `2026-12-${12 + k}`, totals: { ...totals, screenMin: 180 + ((k * 47) % 120), gameMin: (k * 53) % 200, habitsDone: 2 + (k % 4), habitsTotal: 6, saves: 5 + ((k * 7) % 30) } })),
  bonus: makeSudoku("bonus", "tricky"),
};
const quiet: PrintInput = { ...base, events: [], totals: { screenMin: null, gameMin: 0, habitsDone: 0, habitsTotal: 0, saves: 0, reminders: 0 }, topApps: [], extras: undefined };
for (const [name, p] of [["weekday", base], ["sunday", sunday], ["quiet", quiet]] as const) {
  const { pdf, pages } = await printPdf(p);
  writeFileSync(`${out}/${name}.pdf`, pdf);
  const svgs = printPages(p);
  for (let i = 0; i < svgs.length; i++) {
    const r = await renderPage(svgs[i]!, 110);
    // PNG via a tiny encoder: resvg already gives RGBA, so wrap it.
    writeFileSync(`${out}/${name}-${i + 1}.png`, png(r.width, r.height, r.pixels));
  }
  console.log(name, pages, "pages", Math.round(pdf.length / 1024), "KB");
}

function png(w: number, hgt: number, rgba: Buffer): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, body: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); const tb = Buffer.concat([Buffer.from(type), body]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(tb)); return Buffer.concat([len, tb, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(hgt, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * hgt);
  for (let y = 0; y < hgt; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
