import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { FakeBrain, freshStore } from "./helpers.js";
import { Library, captionFrom, igPost, normalize, parseExport, rank, readZip, sortIntoFolders, type SaveRow } from "../src/library.js";
import { SavesUi, folderArg, folderFrom, homeCard, importCard, moveCard, pageCard, resultsCard, LIB_WORDS } from "../src/saves.js";
import { FEATURES } from "../src/roles.js";
import type { Card } from "../src/setup.js";

// Instagram's two JSON shapes, trimmed from real exports.
const POSTS = {
  saved_saved_media: [
    { title: "pastaqueen", string_map_data: { "Saved on": { href: "https://www.instagram.com/p/C1aBcDeFgH/", timestamp: 1_700_000_000 } } },
    { title: "stretchlab", string_map_data: { "Saved on": { href: "https://www.instagram.com/reel/C2xYzAbCdE/?igsh=abc", timestamp: 1_710_000_000 } } },
  ],
};
const COLLECTIONS = {
  saved_saved_collections: [
    { title: "Collection", string_map_data: { Name: { value: "Recipes" }, "Creation Time": { timestamp: 1_690_000_000 } } },
    { title: "pastaqueen", string_map_data: { Name: { href: "https://www.instagram.com/p/C1aBcDeFgH/", value: "pastaqueen" }, "Added Time": { timestamp: 1_700_000_000 } } },
    { title: "Collection", string_map_data: { Name: { value: "Travel ✈️" } } },
    { title: "wanderer", string_map_data: { Name: { href: "https://www.instagram.com/p/C3TrAvElXy/", value: "wanderer" }, "Added Time": { timestamp: 1_720_000_000 } } },
  ],
};
// The newer label_values shape.
const LABELED = [
  { timestamp: 1_730_000_000, label_values: [{ label: "URL", value: "https://www.instagram.com/reel/C4NeWsHaPe/", href: "https://www.instagram.com/reel/C4NeWsHaPe/" }, { label: "Username", value: "newshape" }] },
];

/** A real zip (deflated), as Instagram sends it. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = deflateRawSync(raw);
    const nm = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nm.length, 28);
    ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, data);
    centrals.push(ch, nm);
    off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

const ids = (c: Card) => c.components.flatMap((r) => r.toJSON().components.map((x) => ("custom_id" in x ? x.custom_id : "url" in x ? x.url : "")));

test("igPost: posts and reels in one clean form; profiles and other links are not saves", () => {
  assert.deepEqual(igPost("https://instagram.com/reels/C2xYzAbCdE/?igsh=1"), { code: "C2xYzAbCdE", kind: "reel", url: "https://www.instagram.com/reel/C2xYzAbCdE/" });
  assert.equal(igPost("https://www.instagram.com/someone/p/C1aBcDeFgH/")?.url, "https://www.instagram.com/p/C1aBcDeFgH/");
  assert.equal(igPost("https://www.instagram.com/pastaqueen/"), null);
  assert.equal(igPost("https://youtube.com/watch?v=x"), null);
});

test("parseExport: the zip with posts and collections gives saves, dates, authors and folders", () => {
  const file = zip({
    "your_instagram_activity/saved/saved_posts.json": JSON.stringify(POSTS),
    "your_instagram_activity/saved/saved_collections.json": JSON.stringify(COLLECTIONS),
    "media/photo.jpg": "not read",
  });
  const p = parseExport("instagram-me-2026-12-23.zip", file);
  assert.equal(p.saves.length, 3);
  assert.deepEqual(p.folders, ["Recipes", "Travel ✈️"]);
  const pasta = p.saves.find((s) => s.code === "C1aBcDeFgH")!;
  assert.equal(pasta.author, "pastaqueen");
  assert.equal(pasta.folder, "Recipes");
  assert.equal(pasta.savedAt, 1_700_000_000_000);
  assert.equal(p.saves.find((s) => s.code === "C2xYzAbCdE")!.folder, null);
  assert.equal(p.saves.find((s) => s.code === "C3TrAvElXy")!.folder, "Travel ✈️");
  assert.equal(p.files.length, 2);
});

test("parseExport: the newer label_values shape, a bare JSON file, and HTML links", () => {
  const p = parseExport("saved_posts.json", Buffer.from(JSON.stringify(LABELED)));
  assert.equal(p.saves[0]!.code, "C4NeWsHaPe");
  assert.equal(p.saves[0]!.author, "newshape");
  assert.equal(p.saves[0]!.savedAt, 1_730_000_000_000);
  const h = parseExport("saved_posts.html", Buffer.from('<html><a href="https://www.instagram.com/p/C1aBcDeFgH/">x</a><a href="https://www.instagram.com/p/C1aBcDeFgH/">again</a></html>'));
  assert.equal(h.saves.length, 1);
  assert.equal(parseExport("notes.json", Buffer.from('{"hello": 1}')).saves.length, 0);
});

test("readZip skips files it isn't asked for", () => {
  const out = readZip(zip({ "a/saved_posts.json": "{}", "a/messages.json": "{}" }), (n) => n.includes("saved"));
  assert.deepEqual(out.map((f) => f.name), ["a/saved_posts.json"]);
});

test("captionFrom reads Instagram's preview text", () => {
  const c = captionFrom("Pasta Queen on Instagram: \"Garlic butter noodles\"", '1,234 likes, 56 comments - pastaqueen on March 3, 2024: "Garlic butter noodles in 10 minutes 🍝 #dinner".');
  assert.equal(c.author, "pastaqueen");
  assert.equal(c.caption, "Garlic butter noodles in 10 minutes 🍝 #dinner");
  assert.deepEqual(captionFrom("Instagram", ""), { caption: "", author: "" });
});

test("Library: import is safe to repeat, keeps folders, and counts what's new", async () => {
  const store = freshStore();
  const lib = new Library(store.db);
  const p = parseExport("x.zip", zip({ "saved/saved_posts.json": JSON.stringify(POSTS), "saved/saved_collections.json": JSON.stringify(COLLECTIONS) }));
  assert.equal(await lib.importSaves("g", "u1", p.saves, p.folders), 3);
  assert.equal(await lib.importSaves("g", "u1", p.saves, p.folders), 0);
  assert.equal(lib.count("g", "u2"), 0, "saves are per person");
  const folders = lib.folders("g", "u1");
  assert.deepEqual(folders.map((f) => [f.name, f.n]), [["Recipes", 1], ["Travel ✈️", 1], [null, 1]]);
  lib.move("g", "u1", "C2xYzAbCdE", "recipes"); // same folder, any case
  assert.equal(lib.get("g", "u1", "C2xYzAbCdE")!.folder, "Recipes");
  assert.equal(lib.renameFolder("g", "u1", "Recipes", "Food"), "Food");
  assert.equal(lib.countIn("g", "u1", "Food"), 2);
  lib.removeFolder("g", "u1", "Food");
  assert.equal(lib.countIn("g", "u1", null), 2, "removing a folder keeps its saves");
  assert.equal(lib.forget("g", "u1"), 3);
});

test("Library: a shared reel joins the library and takes Dodo's summary as its text", () => {
  const store = freshStore();
  const lib = new Library(store.db);
  const ui = new SavesUi({ store, brain: new FakeBrain(() => "{}"), library: lib, guildFor: () => null, log: () => {} });
  assert.equal(ui.onShared({ id: "m1", guild_id: "g", author_id: "u1", content: "lol https://www.instagram.com/reel/C2xYzAbCdE/?igsh=x and https://www.instagram.com/someone/", created_at: 5 }), 1);
  assert.equal(ui.onShared({ id: "m2", guild_id: "g", author_id: "u1", content: "again https://instagram.com/reel/C2xYzAbCdE", created_at: 6 }), 0);
  ui.onSummary("m1", "https://www.instagram.com/reel/C2xYzAbCdE/?igsh=x", "Desk stretches", "Five stretches for your lower back", "stretchlab");
  const s = lib.get("g", "u1", "C2xYzAbCdE")!;
  assert.equal(s.title, "Desk stretches");
  assert.equal(s.author, "stretchlab");
  assert.equal(lib.toEmbed(10).length, 1);
});

test("rank: meaning leads, words help, and unread saves still match by name", () => {
  const row = (code: string, caption: string, v: number[] | null, author = ""): SaveRow => ({
    guild_id: "g", user_id: "u", code, url: `https://www.instagram.com/p/${code}/`, kind: "post", author, caption, title: "", summary: "",
    folder: null, saved_at: 0, source: "import", message_id: null, added_at: 0, enriched: 1, sorted: 0,
    embedding: v ? new Uint8Array(normalize(v).buffer) : null,
  });
  const saves = [row("a", "garlic noodles", [1, 0, 0]), row("b", "back stretches", [0, 1, 0]), row("c", "", null, "pastaqueen")];
  assert.equal(rank("pasta dinner", normalize([0.9, 0.1, 0]), saves)[0]!.save.code, "a");
  assert.equal(rank("pastaqueen", null, saves)[0]!.save.code, "c");
  assert.equal(rank("zzz", null, saves).length, 0);
});

test("sortIntoFolders prefers your folders and skips saves with nothing to go on", async () => {
  const brain = new FakeBrain(() => JSON.stringify({ folders: [{ n: 1, folder: "recipes" }, { n: 2, folder: "Workouts" }, { n: 9, folder: "Nope" }] }));
  const base = { guild_id: "g", user_id: "u", url: "", kind: "post", author: "", title: "", summary: "", folder: null, saved_at: 0, source: "import" as const, message_id: null, added_at: 0, enriched: 1, sorted: 0, embedding: null };
  const out = await sortIntoFolders(brain, [{ ...base, code: "a", caption: "noodles" }, { ...base, code: "b", caption: "squats" }, { ...base, code: "c", caption: "" }], ["Recipes"]);
  assert.deepEqual([...out], [["a", "Recipes"], ["b", "Workouts"]]);
  assert.ok(brain.calls[0]!.background, "sorting never eats live quota");
});

test("search uses meaning vectors when the AI has them", async () => {
  const store = freshStore();
  const lib = new Library(store.db);
  const brain = new FakeBrain(() => "{}") as FakeBrain & { embed: (t: string[]) => Promise<number[][]> };
  brain.embed = async (texts) => texts.map((t) => (/pasta|noodle/i.test(t) ? [1, 0] : [0, 1]));
  const ui = new SavesUi({ store, brain, library: lib, guildFor: () => null, log: () => {} });
  await lib.importSaves("g", "u", [
    { code: "AAAAA1", kind: "post", url: "https://www.instagram.com/p/AAAAA1/", author: "", savedAt: 1, folder: null },
    { code: "BBBBB2", kind: "post", url: "https://www.instagram.com/p/BBBBB2/", author: "", savedAt: 2, folder: null },
  ], []);
  lib.setRead({ guild_id: "g", user_id: "u", code: "AAAAA1" }, "Garlic noodles", "cook");
  lib.setRead({ guild_id: "g", user_id: "u", code: "BBBBB2" }, "Hip mobility flow", "coach");
  await ui.tick(); // makes the vectors (no captions to fetch: both are read)
  assert.equal(lib.progress("g", "u").searchable, 2);
  const found = await ui.search("g", "u", "that pasta one");
  const text = JSON.stringify(found.embeds[0]!.toJSON());
  assert.ok(text.includes("AAAAA1"));
  assert.ok(!text.includes("BBBBB2") || text.indexOf("AAAAA1") < text.indexOf("BBBBB2"));
});

test("cards: the empty library opens the import walkthrough, with Instagram's page and buttons", () => {
  const empty = homeCard({ total: 0, waiting: 0, searchable: 0, folders: [], sortOn: false });
  assert.ok(ids(empty).includes("lib:ready"));
  assert.ok(ids(empty).some((x) => x.startsWith("https://accountscenter.instagram.com/")));
  assert.match(JSON.stringify(importCard(true).embeds[0]!.toJSON()), /JSON/);
  const full = homeCard({ total: 30, waiting: 10, searchable: 12, folders: [{ name: "Recipes", n: 20 }, { name: null, n: 10 }], sortOn: false });
  for (const id of ["lib:find", "lib:page:-:0", "lib:open", "lib:sort:on", "lib:import"]) assert.ok(ids(full).includes(id), id);
  assert.match(JSON.stringify(full.embeds[0]!.toJSON()), /20 of 30/);
  for (const c of [full, importCard(false), pageCard("Recipes", [], 0, 0), resultsCard("x", [], { total: 1, searchable: 1 })])
    for (const r of c.components) assert.ok(r.toJSON().components.length <= 5);
});

test("cards: folder pages page, and a save can be moved", () => {
  const s: SaveRow = { guild_id: "g", user_id: "u", code: "AAAAA1", url: "https://www.instagram.com/p/AAAAA1/", kind: "post", author: "cook", caption: "Garlic noodles", title: "", summary: "", folder: "Recipes", saved_at: 1_700_000_000_000, source: "import", message_id: null, added_at: 0, enriched: 1, sorted: 0, embedding: null };
  const p = pageCard("Recipes", [s], 0, 25);
  assert.ok(ids(p).includes(`lib:page:${folderArg("Recipes")}:1`));
  assert.ok(ids(p).includes("lib:pick"));
  const m = moveCard(s, [{ name: "Recipes", n: 1 }, { name: "Travel", n: 2 }]);
  assert.ok(ids(m).includes("lib:mv:AAAAA1"));
  assert.ok(ids(m).includes("lib:mvnew:AAAAA1"));
  for (const f of [undefined, null, "Travel ✈️"]) assert.equal(folderFrom(folderArg(f)), f);
});

test("the routines menu has the library, and questions about reels go to it", () => {
  assert.ok(FEATURES.some((f) => f.key === "library" && f.emoji === "🔖"));
  assert.ok(LIB_WORDS.test("find that pasta reel I saved"));
  assert.ok(LIB_WORDS.test("what was on my instagram about squats"));
  assert.ok(!LIB_WORDS.test("what did I save about retinol"));
});
