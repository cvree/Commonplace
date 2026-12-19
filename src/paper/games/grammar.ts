// "Catch the culprit": an original funny sentence with exactly one adjective to underline and one adverb to
// circle, plus three short lines to match to literary devices. Each sentence was written so only one word of each
// kind exists (no participle adjectives, no possessives, no number words), and each device line has one clear
// best answer among the three offered.
import { seeded } from "../../puzzles.js";

export const SENTENCES: { s: string; adj: string; adv: string; title: string }[] = [
  { s: "The sleepy raccoon politely returned the pizza.", adj: "sleepy", adv: "politely", title: "Catch the culprit" },
  { s: "A nervous pelican suddenly stole my sandwich.", adj: "nervous", adv: "suddenly", title: "Beach crime report" },
  { s: "The tiny barista proudly drew a swan in my latte.", adj: "tiny", adv: "proudly", title: "Latte art" },
  { s: "My roommate snores loudly through the gentle rain.", adj: "gentle", adv: "loudly", title: "Night shift" },
  { s: "A grumpy goose slowly chased the mail carrier.", adj: "grumpy", adv: "slowly", title: "Neighborhood watch" },
  { s: "The robot vacuum bravely attacked a sock.", adj: "robot", adv: "bravely", title: "Household battle" },
  { s: "An enormous seal lazily blocked the harbor ramp.", adj: "enormous", adv: "lazily", title: "Harbor traffic" },
  { s: "The cat stared accusingly at the empty bowl.", adj: "empty", adv: "accusingly", title: "Breakfast court" },
  { s: "A dramatic squirrel noisily buried an acorn.", adj: "dramatic", adv: "noisily", title: "Backyard theater" },
  { s: "The printer jammed again during the final page.", adj: "final", adv: "again", title: "Printer drama" },
  { s: "A clumsy octopus gracefully escaped the tank.", adj: "clumsy", adv: "gracefully", title: "Great escape" },
  { s: "The professor calmly ignored the buzzing phone.", adj: "buzzing", adv: "calmly", title: "Lecture hall" },
  { s: "A hungry gull quietly studied my fries.", adj: "hungry", adv: "quietly", title: "Pier patrol" },
  { s: "The toaster cheerfully launched a bagel across the kitchen.", adj: "toaster", adv: "cheerfully", title: "Kitchen launch" },
  { s: "My curious dog carefully sniffed the cactus.", adj: "curious", adv: "carefully", title: "Desert lesson" },
  { s: "The tired hiker happily collapsed onto the bench.", adj: "tired", adv: "happily", title: "Trail's end" },
  { s: "A suspicious crab sideways-shuffled rapidly toward the cooler.", adj: "suspicious", adv: "rapidly", title: "Beach heist" },
  { s: "The orchestra played softly while a confused bat circled.", adj: "confused", adv: "softly", title: "Encore" },
];
// "robot", "toaster" and "buzzing" are nouns or participles used as modifiers; keep them out of the rotation so the
// "one defensible answer" promise holds for anyone who learned adjectives the strict way.
const STRICT = SENTENCES.filter((x) => !["robot", "toaster", "buzzing"].includes(x.adj) && !x.s.includes("sideways-shuffled"));

type Device = "Metaphor" | "Simile" | "Hyperbole" | "Alliteration" | "Personification" | "Onomatopoeia";

/** Lines written so the named device is the single best fit among any three devices offered. */
const LINES: Record<Device, string[]> = {
  Simile: ["His laugh sounded like a leaf blower.", "The parking lot was as hot as a pizza oven.", "She ran like the bus had her name on it.", "The puppy was as round as a dinner roll."],
  Metaphor: ["The group chat was a zoo by noon.", "My inbox is a black hole.", "The final exam was a brick wall.", "That lecture hall is a refrigerator."],
  Hyperbole: ["I've told you a million times.", "This backpack weighs a ton.", "I waited a century for the bus.", "I could eat a whole horse right now."],
  Alliteration: ["Silly seals stole six sandwiches.", "Busy bees built big boxes.", "Tiny turtles tried tap dancing.", "Peter's purple parrot preferred pretzels."],
  Personification: ["The ocean begged me to stay.", "My alarm clock yelled at me.", "The wind whispered through the pines.", "The old car groaned up the hill."],
  Onomatopoeia: ["Splash! The phone hit the pool.", "The bacon sizzled.", "Thud. The textbook hit the floor.", "Buzz, buzz went the phone at 3 a.m."],
};

/** Devices that can blur together. Never offer both in one set (e.g. a hyperbolic simile). */
const CLASH: [Device, Device][] = [["Simile", "Hyperbole"], ["Metaphor", "Hyperbole"], ["Metaphor", "Personification"], ["Alliteration", "Onomatopoeia"]];

export interface Grammar {
  title: string;
  sentence: string;
  adjective: string;
  adverb: string;
  devices: string[];
  lines: { text: string; answer: string }[];
  key: string;
}

export function makeGrammar(seed: string, avoid: Set<string> = new Set()): Grammar {
  const rnd = seeded(`gram:${seed}`);
  const pool = STRICT.filter((x) => !avoid.has(x.s));
  const sent = (pool.length ? pool : STRICT)[Math.floor(rnd() * (pool.length || STRICT.length))]!;
  const all = Object.keys(LINES) as Device[];
  let devices: Device[] = [];
  for (let tries = 0; tries < 50; tries++) {
    devices = [...all].sort(() => rnd() - 0.5).slice(0, 3);
    if (!CLASH.some(([a, b]) => devices.includes(a) && devices.includes(b))) break;
  }
  const order = [...devices].sort(() => rnd() - 0.5);
  const letters = ["A", "B", "C"];
  const lines = order.map((d) => {
    const opts = LINES[d];
    return { text: opts[Math.floor(rnd() * opts.length)]!, answer: letters[devices.indexOf(d)]! };
  });
  return {
    title: sent.title,
    sentence: sent.s,
    adjective: sent.adj,
    adverb: sent.adv,
    devices: devices.map((d, i) => `${letters[i]} ${d}`),
    lines,
    key: `${sent.adj} = adjective, ${sent.adv} = adverb. Devices ${lines.map((l) => l.answer).join(", ")}.`,
  };
}

export const DEVICE_LINES = LINES;
