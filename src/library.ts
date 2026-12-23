// The Instagram saves library. Instagram has no API for your saved posts, so they come in two ways:
// 1. any Instagram post or reel you share to Dodo (it already summarizes those), and
// 2. a one-time import of Instagram's "Download your information" file (links, saved dates, your collections).
// Saves live in folders (your Instagram collections come over as folders) and you search them by meaning.
// Pure parts and the store live here; saves.ts is the Discord side.
import type { DatabaseSync } from "node:sqlite";
import { inflateRawSync } from "node:zlib";
import { parseJson, type Brain } from "./brain/brain.js";

// ───────────────────────── links ─────────────────────────

export interface IgPost {
  /** Instagram's shortcode: the stable id of a post or reel. */
  code: string;
  kind: "post" | "reel";
  url: string;
}

const IG_POST = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(p|reels?|tv)\/([A-Za-z0-9_-]{5,})/i;

/** An Instagram post or reel link, cleaned to one canonical form. Profiles, stories and other links are null. */
export function igPost(url: string): IgPost | null {
  const m = url.match(IG_POST);
  if (!m) return null;
  const kind = m[1]!.toLowerCase() === "p" ? "post" : "reel";
  const code = m[2]!;
  return { code, kind, url: `https://www.instagram.com/${kind === "post" ? "p" : "reel"}/${code}/` };
}

// ───────────────────────── the export file ─────────────────────────

export interface ImportedSave extends IgPost {
  author: string;
  /** When you saved it, ms. Null when the file didn't say. */
  savedAt: number | null;
  folder: string | null;
}

export interface ParsedExport {
  saves: ImportedSave[];
  /** Your Instagram collections, in the order the file lists them. */
  folders: string[];
  /** Which files inside were read. */
  files: string[];
}

/** Read Instagram's export: a .zip, or the saved_posts / saved_collections .json (or .html) on its own. */
export function parseExport(name: string, data: Buffer): ParsedExport {
  const files: { name: string; text: string }[] = [];
  if (isZip(data)) {
    for (const f of readZip(data, (n) => /(^|\/)saved[^/]*\.(json|html?)$/i.test(n))) files.push({ name: f.name, text: f.data.toString("utf8") });
  } else {
    files.push({ name, text: data.toString("utf8") });
  }
  const out = new Map<string, ImportedSave>();
  const folders: string[] = [];
  const used: string[] = [];
  // Collections last, so their folder lands on saves the posts file already listed.
  files.sort((a, b) => Number(/collection/i.test(a.name)) - Number(/collection/i.test(b.name)));
  for (const f of files) {
    const t = f.text.trimStart();
    let found: { saves: ImportedSave[]; folders: string[] };
    if (t.startsWith("{") || t.startsWith("[")) {
      try {
        found = fromJson(JSON.parse(t) as unknown);
      } catch {
        continue;
      }
    } else if (/<html|<a\s/i.test(t)) found = fromHtml(t);
    else continue;
    if (!found.saves.length && !found.folders.length) continue;
    used.push(f.name);
    for (const fo of found.folders) if (!folders.includes(fo)) folders.push(fo);
    for (const s of found.saves) {
      const had = out.get(s.code);
      if (!had) out.set(s.code, s);
      else {
        had.folder = had.folder ?? s.folder;
        if (s.savedAt && (!had.savedAt || s.savedAt < had.savedAt)) had.savedAt = s.savedAt;
        if (!had.author && s.author) had.author = s.author;
      }
    }
  }
  return { saves: [...out.values()], folders, files: used };
}

interface Scan {
  urls: string[];
  times: number[];
  names: string[];
}

/** Every link, timestamp and name-ish value inside one record, however Instagram nested it this year. */
function scan(v: unknown, out: Scan = { urls: [], times: [], names: [] }, label = ""): Scan {
  if (typeof v === "string") {
    if (/instagram\.com\//i.test(v)) out.urls.push(v);
    else if (/^(name|username|owner|value|title)$/i.test(label) && v.trim()) out.names.push(v.trim());
  } else if (typeof v === "number") {
    if (/time|date|saved on|added/i.test(label) && v > 1e9) out.times.push(v < 1e12 ? v * 1000 : v);
  } else if (Array.isArray(v)) {
    for (const x of v) scan(x, out, label);
  } else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    // label_values style: { label: "Name", value: "Recipes" }
    const lab = typeof o.label === "string" ? o.label : null;
    for (const [k, x] of Object.entries(o)) {
      if (k === "label") continue;
      scan(x, out, lab && (k === "value" || k === "href" || k === "timestamp_value") ? lab : k === "value" || k === "href" || k === "timestamp" ? label || k : k);
    }
  }
  return out;
}

/** Records: the objects in the file's top-level arrays (saved_saved_media, saved_saved_collections, …). */
function records(json: unknown): Record<string, unknown>[] {
  if (Array.isArray(json)) return json.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object");
  if (json && typeof json === "object") {
    const out: Record<string, unknown>[] = [];
    for (const v of Object.values(json as Record<string, unknown>)) if (Array.isArray(v)) out.push(...records(v));
    return out;
  }
  return [];
}

function fromJson(json: unknown): { saves: ImportedSave[]; folders: string[] } {
  const saves: ImportedSave[] = [];
  const folders: string[] = [];
  let folder: string | null = null;
  for (const r of records(json)) {
    const s = scan(r);
    const post = s.urls.map(igPost).find(Boolean) ?? null;
    const title = typeof r.title === "string" ? r.title.trim() : "";
    if (!post) {
      // A collection's header row: { title: "Collection", string_map_data: { Name: { value: "Recipes" }, "Creation Time": … } }
      const named = nameOf(r) ?? (title && !/^collection$/i.test(title) ? title : null);
      if (named) {
        folder = cleanFolder(named);
        if (folder && !folders.includes(folder)) folders.push(folder);
      }
      continue;
    }
    const author = (title && !/^collection$/i.test(title) ? title : s.names.find((n) => !/instagram\.com/i.test(n)) ?? "").replace(/^@/, "");
    saves.push({ ...post, author: author.slice(0, 60), savedAt: s.times.length ? Math.min(...s.times) : null, folder });
  }
  return { saves, folders };
}

/** The "Name" of a collection header row, in either of Instagram's shapes. */
function nameOf(r: Record<string, unknown>): string | null {
  const smd = r.string_map_data as Record<string, { value?: unknown }> | undefined;
  const v = smd?.Name?.value;
  if (typeof v === "string" && v.trim()) return v.trim();
  const lv = r.label_values;
  if (Array.isArray(lv)) {
    const hit = lv.find((x) => x && typeof x === "object" && /^name$/i.test(String((x as { label?: unknown }).label)));
    const val = hit ? (hit as { value?: unknown }).value : null;
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return null;
}

/** HTML exports have links but no clean dates or collections. Better than nothing; JSON is better. */
function fromHtml(html: string): { saves: ImportedSave[]; folders: string[] } {
  const saves: ImportedSave[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/href="([^"]+)"/gi)) {
    const p = igPost(m[1]!.replace(/&amp;/g, "&"));
    if (!p || seen.has(p.code)) continue;
    seen.add(p.code);
    saves.push({ ...p, author: "", savedAt: null, folder: null });
  }
  return { saves, folders: [] };
}

export function cleanFolder(name: string): string {
  return name.replace(/\s+/g, " ").replace(/[`*_~|]/g, "").trim().slice(0, 40);
}

// ───────────────────────── zip ─────────────────────────

export function isZip(b: Buffer): boolean {
  return b.length > 22 && b.readUInt32LE(0) === 0x04034b50;
}

/** A tiny zip reader: just the files `want` asks for (Node has inflate but no zip). No zip64. */
export function readZip(b: Buffer, want: (name: string) => boolean, maxBytes = 40_000_000): { name: string; data: Buffer }[] {
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70_000); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("That zip file looks broken. Try downloading it again.");
  const count = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  const out: { name: string; data: Buffer }[] = [];
  for (let n = 0; n < count && p + 46 <= b.length; n++) {
    if (b.readUInt32LE(p) !== 0x02014b50) break;
    const method = b.readUInt16LE(p + 10);
    const size = b.readUInt32LE(p + 20);
    const full = b.readUInt32LE(p + 24);
    const nameLen = b.readUInt16LE(p + 28);
    const extraLen = b.readUInt16LE(p + 30);
    const commentLen = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const name = b.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/") || !want(name) || full > maxBytes) continue;
    if (b.readUInt32LE(local) !== 0x04034b50) continue;
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const raw = b.subarray(start, start + size);
    if (method === 0) out.push({ name, data: Buffer.from(raw) });
    else if (method === 8) out.push({ name, data: inflateRawSync(raw, { maxOutputLength: maxBytes }) });
  }
  return out;
}

// ───────────────────────── captions ─────────────────────────

/**
 * The caption from an Instagram page's preview tags, when Instagram shows one without a login:
 * og:description is like `1,234 likes, 5 comments - pastaqueen on March 3, 2024: "Garlic butter noodles…"`.
 */
export function captionFrom(title: string, description: string): { caption: string; author: string } {
  const src = description || title;
  const author = src.match(/-\s*([A-Za-z0-9_.]{2,30}) on /)?.[1] ?? title.match(/^(.*?) on Instagram/)?.[1]?.trim() ?? "";
  const quoted = src.match(/:\s*["“](.*)["”]\s*\.?\s*$/s)?.[1] ?? title.match(/on Instagram:\s*["“](.*)["”]/s)?.[1] ?? "";
  const caption = quoted.replace(/\s+/g, " ").trim().slice(0, 1200);
  return { caption, author: author.replace(/^@/, "").slice(0, 60) };
}

// ───────────────────────── meaning ─────────────────────────

/** Small vectors are plenty for a personal library, and keep the database light on a 1 GB server. */
export const EMBED_DIMS = 256;

export function normalize(v: number[]): Float32Array {
  const a = Float32Array.from(v);
  let n = 0;
  for (const x of a) n += x * x;
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < a.length; i++) a[i]! /= n;
  return a;
}

export function toBlob(v: Float32Array): Uint8Array {
  return new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength));
}

export function fromBlob(b: Uint8Array): Float32Array {
  const copy = new Uint8Array(b); // aligned
  return new Float32Array(copy.buffer, 0, Math.floor(copy.byteLength / 4));
}

export function dot(a: Float32Array, b: Float32Array): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i]! * b[i]!;
  return s;
}

/** What a save is "about", for search: its title, caption, summary and who posted it. */
export function saveText(s: Pick<SaveRow, "title" | "caption" | "summary" | "author">): string {
  return [s.title, s.caption, s.summary, s.author ? `by @${s.author}` : ""].filter(Boolean).join("\n").slice(0, 2000);
}

const WORD = /[\p{L}\p{N}]{3,}/gu;
function words(s: string): string[] {
  return [...new Set((s.toLowerCase().normalize("NFKD").match(WORD) ?? []).filter((w) => !STOP.has(w)))];
}
const STOP = new Set("the and for that this with from your you are was were have has about what saved save reel reels post posts instagram find show where".split(" "));

/** Share of the query's words found in the text (0 to 1). */
export function keywordScore(query: string, text: string): number {
  const q = words(query);
  if (!q.length) return 0;
  const t = text.toLowerCase();
  return q.filter((w) => t.includes(w)).length / q.length;
}

export interface Hit {
  save: SaveRow;
  score: number;
}

/**
 * Rank saves for a search. With a query vector, meaning leads and exact words nudge;
 * saves not read yet (no vector) can still match on words, folder or who posted them.
 */
export function rank(query: string, qv: Float32Array | null, saves: SaveRow[], limit = 8): Hit[] {
  const hits: Hit[] = [];
  for (const s of saves) {
    const text = `${saveText(s)} ${s.folder ?? ""}`;
    const kw = keywordScore(query, text);
    const sem = qv && s.embedding ? dot(qv, fromBlob(s.embedding)) : null;
    const score = sem !== null ? sem + 0.15 * kw : kw * 0.6;
    if (sem === null && kw === 0) continue;
    hits.push({ save: s, score });
  }
  hits.sort((a, b) => b.score - a.score);
  if (!hits.length) return [];
  // Keep the close ones: meaning scores bunch together, so cut what trails far behind the best.
  const best = hits[0]!.score;
  return hits.filter((h) => h.score >= best - 0.12).slice(0, limit);
}

/** Up to 100 texts in one call. Null when this AI can't make vectors. */
export async function embed(brain: Brain, texts: string[], task: "document" | "query"): Promise<Float32Array[] | null> {
  if (!brain.embed || !texts.length) return null;
  const vs = await brain.embed(texts, task);
  return vs.map(normalize);
}

// ───────────────────────── sorting into folders ─────────────────────────

const SORT_SCHEMA = {
  type: "object",
  properties: {
    folders: {
      type: "array",
      items: {
        type: "object",
        properties: { n: { type: "integer", description: "The save's number" }, folder: { type: "string", description: "Folder name, 1-3 words, Title Case" } },
        required: ["n", "folder"],
      },
    },
  },
  required: ["folders"],
};

/**
 * One AI call puts up to 40 saves into folders: your existing folders first, a few new broad ones
 * only when nothing fits. Saves with nothing to go on are left alone.
 */
export async function sortIntoFolders(brain: Brain, saves: SaveRow[], existing: string[]): Promise<Map<string, string>> {
  const usable = saves.filter((s) => s.caption || s.summary || s.title).slice(0, 40);
  if (!usable.length) return new Map();
  const list = usable.map((s, i) => `${i + 1}. ${saveText(s).replace(/\n/g, " · ").slice(0, 300)}`).join("\n");
  const text = await brain.generate({
    tier: "fast",
    background: true,
    system:
      "You sort someone's saved Instagram posts into folders, like a tidy librarian. Prefer their existing folders. " +
      "Only make a new folder when nothing fits, keep folder names broad (Recipes, Workouts, Travel, Style, Funny, Skincare, Home, Learning) " +
      "and never more than 12 folders in total. Skip a save if you can't tell what it is.",
    input: `Existing folders: ${existing.length ? existing.join(", ") : "(none yet)"}\n\nSaves:\n${list}`,
    json: SORT_SCHEMA,
  });
  const out = new Map<string, string>();
  const known = new Map(existing.map((f) => [f.toLowerCase(), f]));
  for (const { n, folder } of parseJson<{ folders: { n: number; folder: string }[] }>(text).folders ?? []) {
    const s = usable[n - 1];
    const name = cleanFolder(folder ?? "");
    if (!s || !name) continue;
    out.set(s.code, known.get(name.toLowerCase()) ?? name);
  }
  return out;
}

// ───────────────────────── store ─────────────────────────

export interface SaveRow {
  guild_id: string;
  user_id: string;
  code: string;
  url: string;
  kind: string;
  author: string;
  caption: string;
  title: string;
  summary: string;
  folder: string | null;
  saved_at: number;
  source: "import" | "share";
  message_id: string | null;
  added_at: number;
  /** 0 = caption not looked up yet, 1 = has text, 2 = Instagram showed nothing. */
  enriched: number;
  sorted: number;
  embedding: Uint8Array | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS saves (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  code TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  folder TEXT,
  saved_at INTEGER NOT NULL,
  source TEXT NOT NULL,
  message_id TEXT,
  added_at INTEGER NOT NULL,
  enriched INTEGER NOT NULL DEFAULT 0,
  sorted INTEGER NOT NULL DEFAULT 0,
  embedding BLOB,
  PRIMARY KEY (guild_id, user_id, code)
);
CREATE INDEX IF NOT EXISTS saves_user ON saves(guild_id, user_id, saved_at);
CREATE INDEX IF NOT EXISTS saves_todo ON saves(enriched, added_at);
CREATE TABLE IF NOT EXISTS save_folders (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, name)
);
`;

/** Columns for lists and search, without the vector (it's only read for search). */
const LIGHT = "guild_id, user_id, code, url, kind, author, caption, title, summary, folder, saved_at, source, message_id, added_at, enriched, sorted, NULL AS embedding";

export interface FolderCount {
  name: string | null;
  n: number;
}

export class Library {
  constructor(private db: DatabaseSync) {
    db.exec(SCHEMA);
  }

  /**
   * Add imported saves, a few hundred per transaction so the bot keeps answering on a small server.
   * Saves you already have keep their captions; a collection fills in a missing folder. Returns how many were new.
   */
  async importSaves(guildId: string, userId: string, saves: ImportedSave[], folders: string[], now = Date.now()): Promise<number> {
    for (const f of folders) this.addFolder(guildId, userId, f, now);
    const before = this.count(guildId, userId);
    const ins = this.db.prepare(
      `INSERT INTO saves (guild_id, user_id, code, url, kind, author, folder, saved_at, source, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'import', ?)
       ON CONFLICT (guild_id, user_id, code) DO UPDATE SET
         folder = COALESCE(saves.folder, excluded.folder),
         author = CASE WHEN saves.author = '' THEN excluded.author ELSE saves.author END,
         saved_at = MIN(saves.saved_at, excluded.saved_at)`,
    );
    for (let i = 0; i < saves.length; i += 250) {
      this.db.exec("BEGIN");
      try {
        for (const s of saves.slice(i, i + 250)) ins.run(guildId, userId, s.code, s.url, s.kind, s.author, s.folder, s.savedAt ?? now, now);
        this.db.exec("COMMIT");
      } catch (e) {
        this.db.exec("ROLLBACK");
        throw e;
      }
      await new Promise<void>((r) => setImmediate(r));
    }
    return this.count(guildId, userId) - before;
  }

  /** A post or reel you shared to Dodo. True when it's new to your library. */
  addShared(guildId: string, userId: string, post: IgPost, messageId: string, at: number, now = Date.now()): boolean {
    const had = this.get(guildId, userId, post.code) !== null;
    this.db
      .prepare(
        `INSERT INTO saves (guild_id, user_id, code, url, kind, saved_at, source, message_id, added_at) VALUES (?, ?, ?, ?, ?, ?, 'share', ?, ?)
         ON CONFLICT (guild_id, user_id, code) DO UPDATE SET message_id = COALESCE(saves.message_id, excluded.message_id)`,
      )
      .run(guildId, userId, post.code, post.url, post.kind, at, messageId, now);
    return !had;
  }

  /** Dodo's summary of a shared reel becomes its text, and it gets searched again. */
  setSummary(messageId: string, url: string, title: string, summary: string, author: string): void {
    const p = igPost(url);
    if (!p) return;
    this.db
      .prepare(
        `UPDATE saves SET title = ?, summary = ?, author = CASE WHEN author = '' THEN ? ELSE author END, enriched = 1, embedding = NULL
         WHERE code = ? AND message_id = ?`,
      )
      .run(title.slice(0, 200), summary.slice(0, 1500), author.slice(0, 60), p.code, messageId);
  }

  get(guildId: string, userId: string, code: string): SaveRow | null {
    return (this.db.prepare(`SELECT ${LIGHT} FROM saves WHERE guild_id = ? AND user_id = ? AND code = ?`).get(guildId, userId, code) as unknown as SaveRow) ?? null;
  }

  count(guildId: string, userId: string): number {
    return (this.db.prepare("SELECT COUNT(*) n FROM saves WHERE guild_id = ? AND user_id = ?").get(guildId, userId) as { n: number }).n;
  }

  /** How many saves are still waiting to be read, and how many can be found by meaning. */
  progress(guildId: string, userId: string): { total: number; waiting: number; searchable: number } {
    const r = this.db
      .prepare(
        `SELECT COUNT(*) total, SUM(enriched = 0) waiting, SUM(embedding IS NOT NULL) searchable FROM saves WHERE guild_id = ? AND user_id = ?`,
      )
      .get(guildId, userId) as { total: number; waiting: number | null; searchable: number | null };
    return { total: r.total, waiting: r.waiting ?? 0, searchable: r.searchable ?? 0 };
  }

  /** Folders with their counts (folders you made but haven't filled show 0), then unsorted as name null. */
  folders(guildId: string, userId: string): FolderCount[] {
    const counts = this.db
      .prepare("SELECT folder name, COUNT(*) n FROM saves WHERE guild_id = ? AND user_id = ? GROUP BY folder")
      .all(guildId, userId) as unknown as FolderCount[];
    const names = (this.db.prepare("SELECT name FROM save_folders WHERE guild_id = ? AND user_id = ? ORDER BY created_at, name").all(guildId, userId) as { name: string }[]).map((r) => r.name);
    const byName = new Map(counts.map((c) => [c.name, c.n]));
    const out: FolderCount[] = names.map((name) => ({ name, n: byName.get(name) ?? 0 }));
    for (const c of counts) if (c.name !== null && !names.includes(c.name)) out.push(c);
    out.sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name)));
    const loose = byName.get(null);
    if (loose) out.push({ name: null, n: loose });
    return out;
  }

  folderNames(guildId: string, userId: string): string[] {
    return this.folders(guildId, userId).flatMap((f) => (f.name ? [f.name] : []));
  }

  /** Newest first. folder: a name, null for unsorted, undefined for everything. */
  list(guildId: string, userId: string, folder: string | null | undefined, offset: number, limit: number): SaveRow[] {
    const where = folder === undefined ? "" : folder === null ? "AND folder IS NULL" : "AND folder = ?";
    const args: (string | number)[] = [guildId, userId];
    if (folder) args.push(folder);
    return this.db
      .prepare(`SELECT ${LIGHT} FROM saves WHERE guild_id = ? AND user_id = ? ${where} ORDER BY saved_at DESC LIMIT ? OFFSET ?`)
      .all(...args, limit, offset) as unknown as SaveRow[];
  }

  countIn(guildId: string, userId: string, folder: string | null | undefined): number {
    const where = folder === undefined ? "" : folder === null ? "AND folder IS NULL" : "AND folder = ?";
    const args: string[] = [guildId, userId];
    if (folder) args.push(folder);
    return (this.db.prepare(`SELECT COUNT(*) n FROM saves WHERE guild_id = ? AND user_id = ? ${where}`).get(...args) as { n: number }).n;
  }

  /** Everything one person saved, vectors included, for a search. */
  forSearch(guildId: string, userId: string): SaveRow[] {
    return this.db.prepare("SELECT * FROM saves WHERE guild_id = ? AND user_id = ?").all(guildId, userId) as unknown as SaveRow[];
  }

  random(guildId: string, userId: string): SaveRow | null {
    return (this.db.prepare(`SELECT ${LIGHT} FROM saves WHERE guild_id = ? AND user_id = ? ORDER BY RANDOM() LIMIT 1`).get(guildId, userId) as unknown as SaveRow) ?? null;
  }

  addFolder(guildId: string, userId: string, name: string, now = Date.now()): string {
    const clean = cleanFolder(name);
    const same = this.folderNames(guildId, userId).find((f) => f.toLowerCase() === clean.toLowerCase());
    if (same) return same;
    this.db.prepare("INSERT OR IGNORE INTO save_folders (guild_id, user_id, name, created_at) VALUES (?, ?, ?, ?)").run(guildId, userId, clean, now);
    return clean;
  }

  move(guildId: string, userId: string, code: string, folder: string | null): void {
    const name = folder ? this.addFolder(guildId, userId, folder) : null;
    this.db.prepare("UPDATE saves SET folder = ? WHERE guild_id = ? AND user_id = ? AND code = ?").run(name, guildId, userId, code);
  }

  renameFolder(guildId: string, userId: string, from: string, to: string): string {
    const name = cleanFolder(to);
    if (!name) return from;
    this.db.prepare("INSERT OR IGNORE INTO save_folders (guild_id, user_id, name, created_at) SELECT guild_id, user_id, ?, created_at FROM save_folders WHERE guild_id = ? AND user_id = ? AND name = ?").run(name, guildId, userId, from);
    this.db.prepare("DELETE FROM save_folders WHERE guild_id = ? AND user_id = ? AND name = ?").run(guildId, userId, from);
    this.db.prepare("UPDATE saves SET folder = ? WHERE guild_id = ? AND user_id = ? AND folder = ?").run(name, guildId, userId, from);
    return name;
  }

  /** The folder goes; its saves stay, unsorted. */
  removeFolder(guildId: string, userId: string, name: string): void {
    this.db.prepare("DELETE FROM save_folders WHERE guild_id = ? AND user_id = ? AND name = ?").run(guildId, userId, name);
    this.db.prepare("UPDATE saves SET folder = NULL WHERE guild_id = ? AND user_id = ? AND folder = ?").run(guildId, userId, name);
  }

  remove(guildId: string, userId: string, code: string): void {
    this.db.prepare("DELETE FROM saves WHERE guild_id = ? AND user_id = ? AND code = ?").run(guildId, userId, code);
  }

  forget(guildId: string, userId: string): number {
    const n = Number(this.db.prepare("DELETE FROM saves WHERE guild_id = ? AND user_id = ?").run(guildId, userId).changes);
    this.db.prepare("DELETE FROM save_folders WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
    return n;
  }

  // ── background work ──

  /** Saves whose caption hasn't been looked up, oldest import first. */
  toRead(limit: number): SaveRow[] {
    // A shared reel normally gets Dodo's summary; one that couldn't be summarized in 6 hours is read like an import.
    return this.db
      .prepare(`SELECT ${LIGHT} FROM saves WHERE enriched = 0 AND (source = 'import' OR added_at < ?) ORDER BY added_at, saved_at DESC LIMIT ?`)
      .all(Date.now() - 6 * 3_600_000, limit) as unknown as SaveRow[];
  }

  setRead(s: Pick<SaveRow, "guild_id" | "user_id" | "code">, caption: string, author: string): void {
    this.db
      .prepare(
        `UPDATE saves SET caption = ?, author = CASE WHEN author = '' THEN ? ELSE author END, enriched = ?, embedding = NULL
         WHERE guild_id = ? AND user_id = ? AND code = ?`,
      )
      .run(caption, author, caption ? 1 : 2, s.guild_id, s.user_id, s.code);
  }

  /** Saves with something to search by and no vector yet. A shared reel waits for its summary first. */
  toEmbed(limit: number): SaveRow[] {
    return this.db
      .prepare(`SELECT ${LIGHT} FROM saves WHERE embedding IS NULL AND (enriched > 0 OR (source = 'share' AND added_at < ?)) AND (caption != '' OR summary != '' OR title != '' OR author != '') ORDER BY added_at DESC LIMIT ?`)
      .all(Date.now() - 6 * 3_600_000, limit) as unknown as SaveRow[];
  }

  setEmbedding(s: Pick<SaveRow, "guild_id" | "user_id" | "code">, v: Float32Array): void {
    this.db.prepare("UPDATE saves SET embedding = ? WHERE guild_id = ? AND user_id = ? AND code = ?").run(toBlob(v), s.guild_id, s.user_id, s.code);
  }

  /** Read saves without a folder, for "Sort for me". */
  unsortedRead(guildId: string, userId: string, limit: number): SaveRow[] {
    return this.db
      .prepare(`SELECT ${LIGHT} FROM saves WHERE guild_id = ? AND user_id = ? AND folder IS NULL AND enriched = 1 AND sorted = 0 ORDER BY saved_at DESC LIMIT ?`)
      .all(guildId, userId, limit) as unknown as SaveRow[];
  }

  /** Tried once by "Sort for me", whether or not it found a folder, so it isn't asked about again. */
  markSorted(guildId: string, userId: string, codes: string[]): void {
    const st = this.db.prepare("UPDATE saves SET sorted = 1 WHERE guild_id = ? AND user_id = ? AND code = ?");
    for (const c of codes) st.run(guildId, userId, c);
  }
}
