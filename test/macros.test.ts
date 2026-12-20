import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { FakeBrain } from "./helpers.js";
import { MacroLog, dayTotals, foodPostsFor, looksLikeFood, macroText, mealTotals, postsSig, readFood, resolveMacroDay, usualOf, type MacroDay } from "../src/macros.js";
import type { StoredMessage } from "../src/db.js";

const TZ = "America/Los_Angeles";

test("resolveMacroDay: no year means this year's date unless it's still ahead", () => {
  assert.equal(resolveMacroDay("12.19", "2026-12-20"), "2026-12-19");
  // Next year, after Dec 19: the new year's Dec 19, never last year's.
  assert.equal(resolveMacroDay("12.19", "2027-12-20"), "2027-12-19");
  assert.equal(resolveMacroDay("12.19", "2027-12-19"), "2027-12-19");
  // Early next year, Dec 19 hasn't come yet: the one just past.
  assert.equal(resolveMacroDay("12.19", "2027-01-05"), "2026-12-19");
  assert.equal(resolveMacroDay("12/19", "2026-12-20"), "2026-12-19");
  assert.equal(resolveMacroDay("1-3", "2026-12-20"), "2026-01-03");
});

test("resolveMacroDay: explicit years, words, and nonsense", () => {
  assert.equal(resolveMacroDay("12.19.26", "2027-12-20"), "2026-12-19");
  assert.equal(resolveMacroDay("12/19/2025", "2027-12-20"), "2025-12-19");
  assert.equal(resolveMacroDay("2026-12-19", "2027-12-20"), "2026-12-19");
  assert.equal(resolveMacroDay("", "2026-12-20"), "2026-12-20");
  assert.equal(resolveMacroDay(null, "2026-12-20"), "2026-12-20");
  assert.equal(resolveMacroDay("yesterday", "2027-01-01"), "2026-12-31");
  assert.equal(resolveMacroDay("2.30", "2026-12-20"), null);
  assert.equal(resolveMacroDay("13.1", "2026-12-20"), null);
  assert.equal(resolveMacroDay("steak", "2026-12-20"), null);
  assert.equal(resolveMacroDay("2.29", "2027-03-01"), "2024-02-29");
});

let n = 1;
function msg(content: string, at: string, attachments: { name: string; url: string; type: string }[] = []): StoredMessage {
  return { id: String(n++), guild_id: "g", channel_id: "c", author_id: "u", author_name: "cv", content, attachments: JSON.stringify(attachments), created_at: Date.parse(at), reply_to: null, filed: 0 } as StoredMessage;
}
const photo = [{ name: "IMG_1.jpg", url: "https://cdn/x.jpg", type: "image/jpeg" }];
const photos = (m: StoredMessage) => (JSON.parse(m.attachments) as unknown[]).length;

test("foodPostsFor finds both styles of post and skips other logs and other years", () => {
  const msgs = [
    msg("12.19 food 10am 2 slices bacon\n\n1 delmonico 0.75lb steak\n\n950cal\n80g protein", "2026-12-19T19:56:00Z"),
    msg("12.19\n\n7pm 4 servings of cottage cheese\n\n1.5 scoops of equip chocolate protein powder\n\n5 pieces of this chicken", "2026-12-20T03:24:00Z", photo),
    msg("12.19 weight 178.6 10:20am", "2026-12-19T18:30:00Z"),
    msg("12.19 food 9am 3 eggs", "2025-12-19T17:00:00Z"), // last year
    msg("12.18 food 1 burger", "2026-12-19T01:00:00Z"),
    msg("lunch: chicken bowl", "2026-12-19T21:00:00Z"),
    msg("had a great day", "2026-12-19T22:00:00Z"),
  ];
  const posts = foodPostsFor(msgs, "2026-12-19", TZ, photos);
  assert.deepEqual(posts.map((p) => p.text.split("\n")[0]), ["food 10am 2 slices bacon", "lunch: chicken bowl", "7pm 4 servings of cottage cheese"]);
  assert.equal(posts[2]!.photos, 1);
  // Next year, the 2026 posts don't count for 12.19.
  const next = foodPostsFor([...msgs, msg("12.19 food 2 eggs", "2027-12-19T17:00:00Z")], "2027-12-19", TZ, photos);
  assert.deepEqual(next.map((p) => p.text), ["food 2 eggs"]);
});

test("looksLikeFood", () => {
  assert.ok(looksLikeFood("7pm 4 servings of cottage cheese", false));
  assert.ok(!looksLikeFood("weight 178.6 10:20am", false));
  assert.ok(!looksLikeFood("skin looked clearer", false));
  assert.ok(looksLikeFood("2 of these", true));
});

const reply = JSON.stringify({
  meals: [
    {
      post: 1,
      time: "10:00",
      stated: { calories: 950, protein_g: 80, carbs_g: -1, sugar_g: -1, added_sugar_g: -1, fat_g: -1, sat_fat_g: -1, fiber_g: -1, sodium_mg: -1 },
      items: [
        { name: "Bacon", amount: "2 slices", basis: "estimate", calories: 90, protein_g: 6, carbs_g: 0, sugar_g: 0, added_sugar_g: 0, fat_g: 7, sat_fat_g: 2.5, fiber_g: 0, sodium_mg: 380 },
        { name: "Delmonico steak", amount: "0.75 lb", basis: "estimate", calories: 870, protein_g: 70, carbs_g: 0, sugar_g: 0, added_sugar_g: 0, fat_g: 64, sat_fat_g: 26, fiber_g: 0, sodium_mg: 200 },
      ],
    },
    {
      post: 2,
      time: "19:00",
      stated: { calories: 0, protein_g: 0, carbs_g: 0, sugar_g: 0, added_sugar_g: 0, fat_g: 0, sat_fat_g: 0, fiber_g: 0, sodium_mg: 0 },
      items: [
        { name: "Kalona whole milk cottage cheese", amount: "4 servings", basis: "label", calories: 480, protein_g: 52, carbs_g: 20, sugar_g: 16, added_sugar_g: 0, fat_g: 20, sat_fat_g: 12, fiber_g: 0, sodium_mg: 1400 },
        { name: "Perdue air fryer wings", amount: "5 pieces", basis: "label", calories: 450, protein_g: 40, carbs_g: 4, sugar_g: 0, added_sugar_g: 0, fat_g: 30, sat_fat_g: 8, fiber_g: 0, sodium_mg: 1100 },
      ],
    },
    { post: 9, time: "", stated: {}, items: [] },
  ],
  note: "",
});

test("readFood sends posts and photos once, and your own totals win", async () => {
  const msgs = [msg("12.19 food 10am bacon, steak 950cal 80g protein", "2026-12-19T19:56:00Z"), msg("12.19\n7pm 4 servings cottage cheese, 5 pieces of this chicken", "2026-12-20T03:24:00Z", photo)];
  const posts = foodPostsFor(msgs, "2026-12-19", TZ, photos);
  const brain = new FakeBrain(() => reply);
  const pics = new Map([[posts[1]!.id, [{ inlineData: { mimeType: "image/jpeg", data: "AAAA" } }]]]);
  const day = await readFood(brain, posts, pics, "2026-12-19");
  assert.equal(brain.calls.length, 1);
  assert.ok((brain.calls[0]!.input as unknown[]).some((p) => "inlineData" in (p as object)));
  assert.equal(day.meals.length, 2);
  const first = mealTotals(day.meals[0]!);
  assert.equal(first.calories, 950); // you wrote 950, items add to 960
  assert.equal(first.protein_g, 80);
  assert.equal(first.fat_g, 71); // not written: sum of items
  const t = dayTotals(day);
  assert.equal(t.calories, 950 + 930);
  assert.equal(t.protein_g, 80 + 92);
  assert.equal(day.meals[1]!.time, "7 PM");

  const text = macroText(day, null, { lb: 178.6, day: "2026-12-18" });
  assert.match(text, /1,880 cal · 172 g protein · 16 g sugar/);
  assert.match(text, /g protein per lb of bodyweight \(178\.6 lb on 12\.18\)/);
  assert.match(text, /Eating window 10 AM to 7 PM \(9h\), 2 meals/);
  assert.match(text, /sodium is over/);
  assert.match(text, /your numbers/);
  assert.match(text, /🏷️/);
  assert.ok(text.length < 2000);
});

test("usual compares with earlier days and kept results are reused only while posts match", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE messages (id TEXT, guild_id TEXT, channel_id TEXT, author_id TEXT, author_name TEXT, content TEXT, attachments TEXT, created_at INTEGER, reply_to TEXT, filed INTEGER)");
  const log = new MacroLog(db);
  const mk = (day: string, cal: number, protein: number): MacroDay => ({
    day,
    note: "",
    meals: [{ postId: day, time: "", minute: null, stated: { calories: cal, protein_g: protein }, items: [] }],
  });
  for (const [d, c, p] of [["2026-12-10", 2000, 150], ["2026-12-12", 2200, 160], ["2026-12-15", 2400, 170], ["2026-11-01", 9000, 900]] as const) log.save("g", "u", mk(d, c, p), "s");
  const today = mk("2026-12-19", 2500, 200);
  const usual = usualOf("2026-12-19", dayTotals(today), log.totals("g", "u", "2026-11-21", "2026-12-18"));
  assert.ok(usual);
  assert.equal(usual.days, 3);
  assert.equal(Math.round(usual.avg.calories), 2200);
  assert.equal(usual.rankProtein, 0);
  assert.match(macroText(today, usual, null), /vs your usual\*\* \(3 days\): \+300 cal · protein \+40 g/);
  assert.ok(log.get("g", "u", "2026-12-10", "s"));
  assert.equal(log.get("g", "u", "2026-12-10", "changed"), null);
  assert.ok(log.has("g", "u", "2026-12-12"));
});

test("postsSig changes when a post is edited", () => {
  const a = [{ id: "1", channelId: "c", at: 1, text: "2 eggs", photos: 0 }];
  const b = [{ id: "1", channelId: "c", at: 1, text: "3 eggs", photos: 0 }];
  assert.notEqual(postsSig(a), postsSig(b));
});
