import { test } from "node:test";
import assert from "node:assert/strict";
import { extractUrls, parseHtml, platformOf, renderSummary, summarizeLink, worthSummarizing } from "../src/links.js";
import { renderList } from "../src/lists.js";
import { planLayout, renderPlan } from "../src/setup.js";
import { collectionForChannel, defaultModeFor } from "../src/collections.js";
import { localNow, nextRepeat, utcOffset } from "../src/time.js";
import { Limiter, QuotaError } from "../src/brain/limiter.js";
import { Store, type Entry } from "../src/db.js";
import { FakeBrain } from "./helpers.js";

test("finds links and knows where they're from", () => {
  const urls = extractUrls("look https://www.instagram.com/reel/Cx1/?igsh=abc, and (https://youtu.be/xyz).");
  assert.deepEqual(urls, ["https://www.instagram.com/reel/Cx1/?igsh=abc", "https://youtu.be/xyz"]);
  assert.equal(platformOf(urls[0]!), "instagram");
  assert.equal(platformOf(urls[1]!), "youtube");
  assert.equal(platformOf("https://example.com/a"), "web");
  assert.equal(worthSummarizing("https://tenor.com/view/cat"), false);
});

test("reads title, description and text from a page", () => {
  const page = parseHtml(`<html><head><title>Fallback</title><meta property="og:title" content="Best Pasta &amp; Sauce">
    <meta name="description" content="Quick dinner"></head><body><script>junk()</script><p>Boil water.</p></body></html>`);
  assert.equal(page.title, "Best Pasta & Sauce");
  assert.equal(page.description, "Quick dinner");
  assert.equal(page.text, "Boil water.");
});

test("YouTube links are sent to the AI directly as video", async () => {
  const brain = new FakeBrain(() => JSON.stringify({ title: "T", creator: "C", takeaways: ["a"], verdict: "v", tags: [] }));
  await summarizeLink(brain, "https://youtu.be/xyz");
  const input = brain.calls[0]!.input as any[];
  assert.deepEqual(input[0], { fileData: { fileUri: "https://youtu.be/xyz" } });
  assert.equal(brain.calls[0]!.lowMediaDetail, true);
});

test("summary card is short and plain", () => {
  const text = renderSummary({ title: "Pasta", creator: "Chef", takeaways: ["Salt the water", "Save pasta water"], verdict: "Weeknight cooks", tags: [] }, "https://x.y");
  assert.equal(text, "**Pasta** — Chef\n• Salt the water\n• Save pasta water\n**Worth it?** Weeknight cooks\n<https://x.y>");
});

const entry = (id: string, title: string, group: string | null): Entry & { channel_id: string } => ({
  message_id: id, kind: "idea", collection: "gifts", title, summary: "", tags: [], group_key: group,
  card_channel_id: null, card_message_id: null, created_at: 0, channel_id: "c",
});

test("gift list is grouped by person, unsorted last", () => {
  const text = renderList("g", "gifts", [entry("1", "Candles", "mom"), entry("2", "Socks", null), entry("3", "Book", "Alex")]);
  const order = ["**Alex**", "**Mom**", "**Unsorted**"].map((h) => text.indexOf(h));
  assert.ok(order[0]! < order[1]! && order[1]! < order[2]!, text);
  assert.match(text, /\[Candles\]\(<https:\/\/discord\.com\/channels\/g\/c\/1>\)/);
});

test("long lists are trimmed to fit one Discord message", () => {
  const many = Array.from({ length: 200 }, (_, i) => entry(String(i), `Idea number ${i}`, "mom"));
  const text = renderList("g", "gifts", many);
  assert.ok(text.length <= 1900);
  assert.match(text, /more\. Ask me/);
});

test("setup reuses existing channels and adds a private journal per person", () => {
  const plan = planLayout(["general", "Quotes", "skin"], [{ id: "1", name: "Sam" }, { id: "2", name: "Alex" }]);
  const all = plan.flatMap((c) => c.channels);
  assert.equal(all.find((c) => c.name === "quotes")!.exists, true);
  assert.equal(all.find((c) => c.name === "skin")!.exists, true);
  assert.equal(all.find((c) => c.name === "inbox")!.exists, false);
  const sam = plan.find((c) => c.privateTo?.id === "1")!;
  assert.equal(sam.channels[0]!.name, "sam-journal");
  assert.equal(sam.channels[0]!.mode, "save");
  assert.match(renderPlan(plan), /✔️ #quotes/);
});

test("channel names map to collections; private-sounding ones start save-only", () => {
  assert.equal(collectionForChannel("gift-ideas"), "gifts");
  assert.equal(collectionForChannel("📚-quotes"), "quotes");
  assert.equal(collectionForChannel("sam-skin"), "skin");
  assert.equal(collectionForChannel("random"), null);
  assert.equal(defaultModeFor("my-journal"), "save");
  assert.equal(defaultModeFor("videos"), "full");
});

test("time helpers", () => {
  const winter = new Date("2026-12-13T18:00:00Z");
  assert.equal(utcOffset("America/Los_Angeles", winter), "-08:00");
  assert.equal(utcOffset("America/Los_Angeles", new Date("2026-07-01T18:00:00Z")), "-07:00");
  assert.equal(localNow("America/Los_Angeles", winter), "2026-12-13T10:00:00-08:00 (Sunday)");
  const fri = Date.parse("2026-12-18T17:00:00Z");
  assert.equal(new Date(nextRepeat(fri, "weekdays")).getUTCDay(), 1); // Friday -> Monday
  assert.equal(nextRepeat(fri, "weekly") - fri, 7 * 86_400_000);
});

test("limiter paces per minute, caps per day, and protects the live reserve", async () => {
  const store = new Store(":memory:");
  let now = Date.parse("2026-12-13T12:00:00Z");
  const waits: number[] = [];
  const limiter = new Limiter(store, 2, () => now, async (ms) => { waits.push(ms); now += ms; });
  const limits = { model: "m", perMinute: 2, perDay: 5 };
  await limiter.acquire(limits);
  await limiter.acquire(limits);
  await limiter.acquire(limits); // third in the same minute has to wait
  assert.equal(waits.length, 1);
  assert.equal(limiter.remaining(limits), 2);
  await assert.rejects(limiter.acquire(limits, { background: true }), QuotaError); // reserve kept for live use
  await limiter.acquire(limits);
  await limiter.acquire(limits);
  await assert.rejects(limiter.acquire(limits), QuotaError); // day is used up
});
