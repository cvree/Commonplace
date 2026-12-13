// How well does the bot sort? Runs the labeled examples in eval/messages.json through the real AI.
// Usage: npm run eval      (uses your .env; costs about 4 AI requests)
import { readFileSync } from "node:fs";
import { loadConfig } from "../src/config.js";
import { Store } from "../src/db.js";
import { Limiter } from "../src/brain/limiter.js";
import { GeminiBrain } from "../src/brain/gemini.js";
import { triage } from "../src/triage.js";

interface Example {
  channel: string;
  content: string;
  collection: string;
  kind: string;
}

const examples = JSON.parse(readFileSync("eval/messages.json", "utf8")) as Example[];
const config = loadConfig();
const brain = new GeminiBrain(config, new Limiter(new Store(":memory:"), 0));

let collectionHits = 0;
let kindHits = 0;
const misses: string[] = [];

for (let i = 0; i < examples.length; i += 10) {
  const batch = examples.slice(i, i + 10).map((e, j) => ({ ...e, id: String(i + j) }));
  const items = await triage(
    brain,
    batch.map((e) => ({ id: e.id, channel: e.channel, author: "Sam", content: e.content, attachments: [] })),
    config.timezone,
  );
  for (const e of batch) {
    const got = items.find((it) => it.id === e.id);
    const okC = got?.collection === e.collection;
    const okK = got?.kind === e.kind;
    if (okC) collectionHits++;
    if (okK) kindHits++;
    if (!okC || !okK) {
      misses.push(`  "${e.content.slice(0, 60)}"\n     wanted ${e.collection}/${e.kind}, got ${got?.collection ?? "?"}/${got?.kind ?? "?"}`);
    }
  }
}

const pct = (n: number) => `${Math.round((n / examples.length) * 100)}%`;
console.log(`\nModel: ${config.fast.model}`);
console.log(`Right bucket: ${pct(collectionHits)} (${collectionHits}/${examples.length})`);
console.log(`Right kind:   ${pct(kindHits)} (${kindHits}/${examples.length})`);
if (misses.length) console.log(`\nMisses:\n${misses.join("\n")}`);
console.log("\nTip: add your own real messages to eval/messages.json to make this score mean more.");
