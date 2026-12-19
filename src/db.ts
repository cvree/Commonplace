import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

/**
 * How Dodo treats a channel.
 * - full: saved, searchable, and read by the AI (filing, summaries, answers)
 * - save: saved and keyword-searchable, but NEVER sent to the AI
 * - off:  ignored completely; nothing is saved
 */
export type ChannelMode = "full" | "save" | "off";
export const CHANNEL_MODES: ChannelMode[] = ["full", "save", "off"];

export interface StoredMessage {
  id: string;
  guild_id: string;
  channel_id: string;
  author_id: string;
  author_name: string;
  content: string;
  attachments: string; // JSON array of {name, url, type}
  created_at: number;
  reply_to: string | null;
  filed: number; // 0 = not yet, 1 = filed, 2 = nothing to file
}

export interface Entry {
  message_id: string;
  kind: string;
  collection: string;
  title: string;
  summary: string;
  tags: string[];
  group_key: string | null;
  card_channel_id: string | null;
  card_message_id: string | null;
  created_at: number;
}

export interface LinkRow {
  message_id: string;
  url: string;
  platform: string;
  status: "pending" | "done" | "failed";
  title: string | null;
  summary: string | null;
  attempts: number;
}

export interface Reminder {
  id: number;
  guild_id: string;
  user_id: string;
  channel_id: string;
  text: string;
  due_at: number;
  repeat: string | null;
  source_message_id: string | null;
  status: "pending" | "done";
}

export interface MetricPoint {
  author_name: string;
  name: string;
  value: number;
  unit: string;
  at: number;
}

export interface StoredChannel {
  id: string;
  name: string;
  mode: ChannelMode;
  collection: string | null;
  area: string | null;
  owner_id: string | null;
}

export interface LifeUser {
  guild_id: string;
  user_id: string;
  user_name: string;
  /** Where check-ins go: the #today channel, a DM, or nowhere. */
  digest: "today" | "dm" | "off";
  start_day: string;
}

export interface Birthday {
  key: string;
  name: string;
  month: number;
  day: number;
  added_by: string;
  source_message_id: string | null;
}

export interface SearchHit {
  message_id: string;
  channel_id: string;
  author_name: string;
  content: string;
  created_at: number;
  title: string | null;
  summary: string | null;
  collection: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'full',
  collection TEXT,
  last_backfilled_id TEXT
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  attachments TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  reply_to TEXT,
  filed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS messages_channel ON messages(channel_id, created_at);
CREATE INDEX IF NOT EXISTS messages_unfiled ON messages(filed, created_at);
CREATE TABLE IF NOT EXISTS entries (
  message_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  collection TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  group_key TEXT,
  card_channel_id TEXT,
  card_message_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS entries_collection ON entries(collection, created_at);
CREATE TABLE IF NOT EXISTS links (
  message_id TEXT NOT NULL,
  url TEXT NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  title TEXT,
  summary TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (message_id, url)
);
CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  text TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  repeat TEXT,
  source_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders(status, due_at);
CREATE TABLE IF NOT EXISTS lists (
  guild_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  PRIMARY KEY (guild_id, collection)
);
CREATE TABLE IF NOT EXISTS usage (
  day TEXT NOT NULL,
  model TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, model)
);
CREATE TABLE IF NOT EXISTS state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
  message_id TEXT PRIMARY KEY,
  description TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS metrics (
  message_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  name TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL,
  PRIMARY KEY (message_id, name)
);
CREATE INDEX IF NOT EXISTS metrics_at ON metrics(guild_id, at);
CREATE TABLE IF NOT EXISTS calendars (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  calendar_id TEXT NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS life_users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  digest TEXT NOT NULL DEFAULT 'today',
  start_day TEXT NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS life_state (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  system_id TEXT NOT NULL,
  is_on INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, system_id)
);
CREATE TABLE IF NOT EXISTS life_log (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  system_id TEXT NOT NULL,
  day TEXT NOT NULL,
  result TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, system_id, day)
);
CREATE TABLE IF NOT EXISTS people (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  month INTEGER NOT NULL,
  day INTEGER NOT NULL,
  added_by TEXT NOT NULL,
  source_message_id TEXT,
  PRIMARY KEY (guild_id, key)
);
CREATE TABLE IF NOT EXISTS layout_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(
  message_id UNINDEXED,
  channel_id UNINDEXED,
  body,
  tokenize = 'porter unicode61'
);
-- Finds a message's row in the search index without scanning it (FTS5 can't index message_id).
CREATE TABLE IF NOT EXISTS search_ids (
  message_id TEXT PRIMARY KEY,
  fts_rowid INTEGER NOT NULL
);
`;

export class Store {
  readonly db: DatabaseSync;
  private txDepth = 0;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    // NORMAL is safe with WAL and skips a disk flush on every write, which matters on slow cloud disks.
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
    this.db.exec(SCHEMA);
    this.migrate();
  }

  /** Add columns that newer versions need to databases made by older ones. */
  private migrate(): void {
    const cols = new Set((this.db.prepare("PRAGMA table_info(channels)").all() as { name: string }[]).map((c) => c.name));
    if (!cols.has("area")) this.db.exec("ALTER TABLE channels ADD COLUMN area TEXT");
    if (!cols.has("owner_id")) this.db.exec("ALTER TABLE channels ADD COLUMN owner_id TEXT");
    if (this.getState("search_ids_v1") === null) {
      this.transaction(() => {
        this.db.exec("INSERT OR REPLACE INTO search_ids (message_id, fts_rowid) SELECT message_id, rowid FROM search");
        this.setState("search_ids_v1", "1");
      });
    }
  }

  /** Run many writes as one transaction: one disk flush instead of one per write. Nested calls join the outer one. */
  transaction<T>(fn: () => T): T {
    if (this.txDepth > 0) return fn();
    this.db.exec("BEGIN");
    this.txDepth++;
    try {
      const out = fn();
      this.db.exec("COMMIT");
      return out;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    } finally {
      this.txDepth--;
    }
  }

  // ---------- channels ----------

  upsertChannel(id: string, guildId: string, name: string, defaultMode: ChannelMode): void {
    this.db
      .prepare(
        `INSERT INTO channels (id, guild_id, name, mode) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name`,
      )
      .run(id, guildId, name, defaultMode);
  }

  channelMode(id: string): ChannelMode | null {
    const row = this.db.prepare("SELECT mode FROM channels WHERE id = ?").get(id) as
      | { mode: ChannelMode }
      | undefined;
    return row?.mode ?? null;
  }

  setChannelMode(id: string, mode: ChannelMode): void {
    this.db.prepare("UPDATE channels SET mode = ? WHERE id = ?").run(mode, id);
    if (mode === "off") this.forgetChannel(id);
  }

  setChannelCollection(id: string, collection: string | null): void {
    this.db.prepare("UPDATE channels SET collection = ? WHERE id = ?").run(collection, id);
  }

  channels(guildId: string): StoredChannel[] {
    return this.db
      .prepare("SELECT id, name, mode, collection, area, owner_id FROM channels WHERE guild_id = ? ORDER BY name")
      .all(guildId) as any;
  }

  /** Where the gardener put a channel: its life area and (for personal channels) whose it is. */
  setChannelPlace(id: string, area: string | null, ownerId: string | null): void {
    this.db.prepare("UPDATE channels SET area = ?, owner_id = ? WHERE id = ?").run(area, ownerId, id);
  }

  /** Human messages saved per channel since a time. */
  messageCountsSince(guildId: string, since: number): Map<string, number> {
    const rows = this.db
      .prepare("SELECT channel_id, COUNT(*) n FROM messages WHERE guild_id = ? AND created_at >= ? GROUP BY channel_id")
      .all(guildId, since) as { channel_id: string; n: number }[];
    return new Map(rows.map((r) => [r.channel_id, r.n]));
  }

  /** One person's messages per channel since a time. */
  authorMessageCountsSince(guildId: string, authorId: string, since: number): Map<string, number> {
    const rows = this.db
      .prepare("SELECT channel_id, COUNT(*) n FROM messages WHERE guild_id = ? AND author_id = ? AND created_at >= ? GROUP BY channel_id")
      .all(guildId, authorId, since) as { channel_id: string; n: number }[];
    return new Map(rows.map((r) => [r.channel_id, r.n]));
  }

  channelsWithMode(guildId: string, mode: ChannelMode): string[] {
    return (
      this.db.prepare("SELECT id FROM channels WHERE guild_id = ? AND mode = ?").all(guildId, mode) as {
        id: string;
      }[]
    ).map((r) => r.id);
  }

  lastBackfilled(id: string): string | null {
    const row = this.db.prepare("SELECT last_backfilled_id FROM channels WHERE id = ?").get(id) as
      | { last_backfilled_id: string | null }
      | undefined;
    return row?.last_backfilled_id ?? null;
  }

  setLastBackfilled(id: string, messageId: string): void {
    this.db.prepare("UPDATE channels SET last_backfilled_id = ? WHERE id = ?").run(messageId, id);
  }

  /** After a channel's messages were moved into another one: what Dodo saved from it now belongs there. */
  moveChannelMessages(fromId: string, toId: string): number {
    const r = this.db.prepare("UPDATE messages SET channel_id = ? WHERE channel_id = ?").run(toId, fromId);
    this.db.prepare("UPDATE metrics SET channel_id = ? WHERE channel_id = ?").run(toId, fromId);
    return Number(r.changes);
  }

  /** Delete everything saved from a channel (used when a channel is switched off). */
  forgetChannel(id: string): void {
    const ids = (
      this.db.prepare("SELECT id FROM messages WHERE channel_id = ?").all(id) as { id: string }[]
    ).map((r) => r.id);
    for (const mid of ids) this.deleteMessage(mid);
    this.db.prepare("UPDATE channels SET last_backfilled_id = NULL WHERE id = ?").run(id);
  }

  // ---------- messages ----------

  saveMessage(m: Omit<StoredMessage, "filed"> & { filed?: number }): boolean {
    const result = this.db
      .prepare(
        `INSERT INTO messages (id, guild_id, channel_id, author_id, author_name, content, attachments, created_at, reply_to, filed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
      )
      .run(
        m.id,
        m.guild_id,
        m.channel_id,
        m.author_id,
        m.author_name,
        m.content,
        m.attachments,
        m.created_at,
        m.reply_to,
        m.filed ?? 0,
      );
    if (result.changes > 0) this.reindex(m.id);
    return result.changes > 0;
  }

  updateMessageContent(id: string, content: string): void {
    this.db.prepare("UPDATE messages SET content = ? WHERE id = ?").run(content, id);
    this.reindex(id);
  }

  message(id: string): StoredMessage | null {
    return (this.db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as unknown as StoredMessage) ?? null;
  }

  deleteMessage(id: string): void {
    this.db.prepare("DELETE FROM messages WHERE id = ?").run(id);
    this.db.prepare("DELETE FROM entries WHERE message_id = ?").run(id);
    this.db.prepare("DELETE FROM links WHERE message_id = ?").run(id);
    this.db.prepare("DELETE FROM media WHERE message_id = ?").run(id);
    this.db.prepare("DELETE FROM metrics WHERE message_id = ?").run(id);
    this.unindex(id);
  }

  markFiled(id: string, value: 0 | 1 | 2): void {
    this.db.prepare("UPDATE messages SET filed = ? WHERE id = ?").run(value, id);
  }

  /** Oldest unfiled messages from AI-readable ("full") channels. */
  unfiled(limit: number): StoredMessage[] {
    return this.db
      .prepare(
        `SELECT m.* FROM messages m JOIN channels c ON c.id = m.channel_id
         WHERE m.filed = 0 AND c.mode = 'full'
         ORDER BY m.created_at DESC LIMIT ?`,
      )
      .all(limit) as unknown as StoredMessage[];
  }

  messagesSince(guildId: string, since: number, channelIds: string[]): StoredMessage[] {
    if (channelIds.length === 0) return [];
    const marks = channelIds.map(() => "?").join(",");
    return this.db
      .prepare(
        `SELECT * FROM messages WHERE guild_id = ? AND created_at >= ? AND channel_id IN (${marks})
         ORDER BY created_at`,
      )
      .all(guildId, since, ...channelIds) as unknown as StoredMessage[];
  }

  /** One person's newest messages since a time, newest first. */
  recentByAuthor(guildId: string, authorId: string, since: number, limit = 5): StoredMessage[] {
    return this.db
      .prepare("SELECT * FROM messages WHERE guild_id = ? AND author_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?")
      .all(guildId, authorId, since, limit) as unknown as StoredMessage[];
  }

  // ---------- entries ----------

  saveEntry(e: Omit<Entry, "card_channel_id" | "card_message_id"> & Partial<Entry>): void {
    this.db
      .prepare(
        `INSERT INTO entries (message_id, kind, collection, title, summary, tags, group_key, card_channel_id, card_message_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(message_id) DO UPDATE SET kind = excluded.kind, collection = excluded.collection,
           title = excluded.title, summary = excluded.summary, tags = excluded.tags, group_key = excluded.group_key`,
      )
      .run(
        e.message_id,
        e.kind,
        e.collection,
        e.title,
        e.summary,
        JSON.stringify(e.tags),
        e.group_key,
        e.card_channel_id ?? null,
        e.card_message_id ?? null,
        e.created_at,
      );
    this.reindex(e.message_id);
  }

  setEntryCard(messageId: string, channelId: string | null, cardId: string | null): void {
    this.db
      .prepare("UPDATE entries SET card_channel_id = ?, card_message_id = ? WHERE message_id = ?")
      .run(channelId, cardId, messageId);
  }

  entry(messageId: string): Entry | null {
    const row = this.db.prepare("SELECT * FROM entries WHERE message_id = ?").get(messageId) as any;
    return row ? { ...row, tags: JSON.parse(row.tags) } : null;
  }

  entryByCard(cardId: string): Entry | null {
    const row = this.db.prepare("SELECT * FROM entries WHERE card_message_id = ?").get(cardId) as any;
    return row ? { ...row, tags: JSON.parse(row.tags) } : null;
  }

  deleteEntry(messageId: string): void {
    this.db.prepare("DELETE FROM entries WHERE message_id = ?").run(messageId);
    this.reindex(messageId);
  }

  entriesIn(guildId: string, collection: string, limit = 60): (Entry & { channel_id: string })[] {
    return (
      this.db
        .prepare(
          `SELECT e.*, m.channel_id FROM entries e JOIN messages m ON m.id = e.message_id
           WHERE m.guild_id = ? AND e.collection = ? ORDER BY e.created_at DESC LIMIT ?`,
        )
        .all(guildId, collection, limit) as any[]
    ).map((r) => ({ ...r, tags: JSON.parse(r.tags) }));
  }

  entriesSince(guildId: string, since: number): (Entry & { channel_id: string; author_name: string })[] {
    return (
      this.db
        .prepare(
          `SELECT e.*, m.channel_id, m.author_name FROM entries e JOIN messages m ON m.id = e.message_id
           WHERE m.guild_id = ? AND e.created_at >= ? ORDER BY e.created_at`,
        )
        .all(guildId, since) as any[]
    ).map((r) => ({ ...r, tags: JSON.parse(r.tags) }));
  }

  /** What one person saved (and Dodo filed) in a time window. */
  entriesByAuthor(guildId: string, authorId: string, from: number, to: number): (Entry & { channel_id: string })[] {
    return (
      this.db
        .prepare(
          `SELECT e.*, m.channel_id FROM entries e JOIN messages m ON m.id = e.message_id
           WHERE m.guild_id = ? AND m.author_id = ? AND e.created_at >= ? AND e.created_at < ? ORDER BY e.created_at`,
        )
        .all(guildId, authorId, from, to) as any[]
    ).map((r) => ({ ...r, tags: JSON.parse(r.tags) }));
  }

  // ---------- links ----------

  addLink(messageId: string, url: string, platform: string): void {
    this.db
      .prepare("INSERT INTO links (message_id, url, platform) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .run(messageId, url, platform);
  }

  pendingLinks(limit: number): LinkRow[] {
    return this.db
      .prepare(
        `SELECT l.* FROM links l JOIN messages m ON m.id = l.message_id JOIN channels c ON c.id = m.channel_id
         WHERE l.status = 'pending' AND c.mode = 'full' AND l.attempts < 3
         ORDER BY m.created_at DESC LIMIT ?`,
      )
      .all(limit) as unknown as LinkRow[];
  }

  finishLink(messageId: string, url: string, status: "done" | "failed", title: string | null, summary: string | null): void {
    this.db
      .prepare(
        "UPDATE links SET status = ?, title = ?, summary = ?, attempts = attempts + 1 WHERE message_id = ? AND url = ?",
      )
      .run(status, title, summary, messageId, url);
    this.reindex(messageId);
  }

  bumpLinkAttempt(messageId: string, url: string): void {
    this.db.prepare("UPDATE links SET attempts = attempts + 1 WHERE message_id = ? AND url = ?").run(messageId, url);
  }

  linksFor(messageId: string): LinkRow[] {
    return this.db.prepare("SELECT * FROM links WHERE message_id = ?").all(messageId) as unknown as LinkRow[];
  }

  // ---------- reminders ----------

  addReminder(r: Omit<Reminder, "id" | "status">): number {
    const result = this.db
      .prepare(
        `INSERT INTO reminders (guild_id, user_id, channel_id, text, due_at, repeat, source_message_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(r.guild_id, r.user_id, r.channel_id, r.text, r.due_at, r.repeat, r.source_message_id);
    return Number(result.lastInsertRowid);
  }

  dueReminders(now: number): Reminder[] {
    return this.db
      .prepare("SELECT * FROM reminders WHERE status = 'pending' AND due_at <= ? ORDER BY due_at")
      .all(now) as unknown as Reminder[];
  }

  /** One person's reminders due in a window, done or not. */
  remindersFor(guildId: string, userId: string, from: number, to: number): Reminder[] {
    return this.db
      .prepare("SELECT * FROM reminders WHERE guild_id = ? AND user_id = ? AND due_at >= ? AND due_at < ? ORDER BY due_at")
      .all(guildId, userId, from, to) as unknown as Reminder[];
  }

  upcomingReminders(guildId: string, until: number): Reminder[] {
    return this.db
      .prepare(
        "SELECT * FROM reminders WHERE guild_id = ? AND status = 'pending' AND due_at <= ? ORDER BY due_at",
      )
      .all(guildId, until) as unknown as Reminder[];
  }

  reminder(id: number): Reminder | null {
    return (this.db.prepare("SELECT * FROM reminders WHERE id = ?").get(id) as unknown as Reminder) ?? null;
  }

  rescheduleReminder(id: number, dueAt: number): void {
    this.db.prepare("UPDATE reminders SET due_at = ?, status = 'pending' WHERE id = ?").run(dueAt, id);
  }

  finishReminder(id: number): void {
    this.db.prepare("UPDATE reminders SET status = 'done' WHERE id = ?").run(id);
  }

  // ---------- living lists ----------

  listMessage(guildId: string, collection: string): { channel_id: string; message_id: string } | null {
    return (
      (this.db
        .prepare("SELECT channel_id, message_id FROM lists WHERE guild_id = ? AND collection = ?")
        .get(guildId, collection) as any) ?? null
    );
  }

  setListMessage(guildId: string, collection: string, channelId: string, messageId: string): void {
    this.db
      .prepare(
        `INSERT INTO lists (guild_id, collection, channel_id, message_id) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, collection) DO UPDATE SET channel_id = excluded.channel_id, message_id = excluded.message_id`,
      )
      .run(guildId, collection, channelId, messageId);
  }

  // ---------- usage + state ----------

  usage(day: string, model: string): number {
    const row = this.db.prepare("SELECT count FROM usage WHERE day = ? AND model = ?").get(day, model) as
      | { count: number }
      | undefined;
    return row?.count ?? 0;
  }

  addUsage(day: string, model: string): void {
    this.db
      .prepare(
        `INSERT INTO usage (day, model, count) VALUES (?, ?, 1)
         ON CONFLICT(day, model) DO UPDATE SET count = count + 1`,
      )
      .run(day, model);
  }

  getState(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM state WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  /** Every state row whose key starts with `prefix`. */
  statesLike(prefix: string): { key: string; value: string }[] {
    return this.db.prepare("SELECT key, value FROM state WHERE substr(key, 1, ?) = ?").all(prefix.length, prefix) as any;
  }

  setState(key: string, value: string): void {
    this.db
      .prepare("INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }

  // ---------- search ----------

  /** Rebuild one message's search text from its content, filing and link summaries. */
  private unindex(messageId: string): void {
    const row = this.db.prepare("SELECT fts_rowid FROM search_ids WHERE message_id = ?").get(messageId) as { fts_rowid: number } | undefined;
    if (!row) return;
    this.db.prepare("DELETE FROM search WHERE rowid = ?").run(row.fts_rowid);
    this.db.prepare("DELETE FROM search_ids WHERE message_id = ?").run(messageId);
  }

  reindex(messageId: string): void {
    this.unindex(messageId);
    const m = this.message(messageId);
    if (!m) return;
    const e = this.entry(messageId);
    const links = this.linksFor(messageId);
    const media = this.mediaFor(messageId);
    const body = [
      m.content,
      media ?? "",
      e ? `${e.title} ${e.summary} ${e.tags.join(" ")} ${e.collection} ${e.group_key ?? ""}` : "",
      ...links.map((l) => `${l.title ?? ""} ${l.summary ?? ""}`),
    ]
      .join("\n")
      .trim();
    if (body) {
      const { lastInsertRowid } = this.db.prepare("INSERT INTO search (message_id, channel_id, body) VALUES (?, ?, ?)").run(messageId, m.channel_id, body);
      this.db.prepare("INSERT INTO search_ids (message_id, fts_rowid) VALUES (?, ?)").run(messageId, lastInsertRowid);
    }
  }

  /** Full-text search limited to the given channels. `query` is an FTS5 expression. */
  search(query: string, channelIds: string[], limit = 25, span?: { from: number; to: number }): SearchHit[] {
    if (!query || channelIds.length === 0) return [];
    const marks = channelIds.map(() => "?").join(",");
    const when = span ? "AND m.created_at BETWEEN ? AND ?" : "";
    try {
      return this.db
        .prepare(
          `SELECT m.id AS message_id, m.channel_id, m.author_name, m.content, m.created_at,
                  e.title, e.summary, e.collection
           FROM search s
           JOIN messages m ON m.id = s.message_id
           LEFT JOIN entries e ON e.message_id = m.id
           WHERE search MATCH ? AND s.channel_id IN (${marks}) ${when}
           ORDER BY bm25(search) LIMIT ?`,
        )
        .all(query, ...channelIds, ...(span ? [span.from, span.to] : []), limit) as unknown as SearchHit[];
    } catch {
      return []; // malformed query: treat as no results
    }
  }

  /** Messages from a stretch of time, filed ones first, newest first ("what did I save last weekend?"). */
  between(channelIds: string[], from: number, to: number, limit = 25): SearchHit[] {
    if (channelIds.length === 0) return [];
    const marks = channelIds.map(() => "?").join(",");
    return this.db
      .prepare(
        `SELECT m.id AS message_id, m.channel_id, m.author_name, m.content, m.created_at,
                e.title, e.summary, e.collection
         FROM messages m
         LEFT JOIN entries e ON e.message_id = m.id
         WHERE m.channel_id IN (${marks}) AND m.created_at BETWEEN ? AND ?
         ORDER BY (e.message_id IS NULL), m.created_at DESC LIMIT ?`,
      )
      .all(...channelIds, from, to, limit) as unknown as SearchHit[];
  }

  // ---------- photos ----------

  setMedia(messageId: string, description: string): void {
    this.db
      .prepare("INSERT INTO media (message_id, description) VALUES (?, ?) ON CONFLICT(message_id) DO UPDATE SET description = excluded.description")
      .run(messageId, description);
    this.reindex(messageId);
  }

  mediaFor(messageId: string): string | null {
    const row = this.db.prepare("SELECT description FROM media WHERE message_id = ?").get(messageId) as { description: string } | undefined;
    return row?.description ?? null;
  }

  // ---------- tracked numbers (skin score, sleep hours…) ----------

  saveMetrics(row: StoredMessage, metrics: { name: string; value: number; unit: string }[]): void {
    this.db.prepare("DELETE FROM metrics WHERE message_id = ?").run(row.id);
    const insert = this.db.prepare(
      `INSERT INTO metrics (message_id, guild_id, channel_id, author_name, name, value, unit, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    );
    for (const m of metrics) insert.run(row.id, row.guild_id, row.channel_id, row.author_name, m.name, m.value, m.unit, row.created_at);
  }

  metricsSince(guildId: string, since: number, channelIds: Set<string>): MetricPoint[] {
    return (
      this.db
        .prepare("SELECT channel_id, author_name, name, value, unit, at FROM metrics WHERE guild_id = ? AND at >= ? ORDER BY at")
        .all(guildId, since) as unknown as (MetricPoint & { channel_id: string })[]
    ).filter((p) => channelIds.has(p.channel_id));
  }

  // ---------- Google Calendar links ----------

  setCalendar(guildId: string, userId: string, userName: string, calendarId: string | null): void {
    if (calendarId === null) {
      this.db.prepare("DELETE FROM calendars WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
      return;
    }
    this.db
      .prepare(
        `INSERT INTO calendars (guild_id, user_id, user_name, calendar_id) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET user_name = excluded.user_name, calendar_id = excluded.calendar_id`,
      )
      .run(guildId, userId, userName, calendarId);
  }

  calendarFor(guildId: string, userId: string): string | null {
    const row = this.db.prepare("SELECT calendar_id FROM calendars WHERE guild_id = ? AND user_id = ?").get(guildId, userId) as
      | { calendar_id: string }
      | undefined;
    return row?.calendar_id ?? null;
  }

  calendars(guildId: string): { user_id: string; user_name: string; calendar_id: string }[] {
    return this.db.prepare("SELECT user_id, user_name, calendar_id FROM calendars WHERE guild_id = ?").all(guildId) as any;
  }

  stats(guildId: string): { messages: number; entries: number; links: number; reminders: number } {
    const one = (sql: string) => (this.db.prepare(sql).get(guildId) as { n: number }).n;
    return {
      messages: one("SELECT COUNT(*) n FROM messages WHERE guild_id = ?"),
      entries: one("SELECT COUNT(*) n FROM entries e JOIN messages m ON m.id = e.message_id WHERE m.guild_id = ?"),
      links: one("SELECT COUNT(*) n FROM links l JOIN messages m ON m.id = l.message_id WHERE m.guild_id = ? AND l.status = 'done'"),
      reminders: one("SELECT COUNT(*) n FROM reminders WHERE guild_id = ? AND status = 'pending'"),
    };
  }

  // ---------- life systems ----------

  lifeUser(guildId: string, userId: string): LifeUser | null {
    return (this.db.prepare("SELECT * FROM life_users WHERE guild_id = ? AND user_id = ?").get(guildId, userId) as unknown as LifeUser) ?? null;
  }

  lifeUsers(guildId: string): LifeUser[] {
    return this.db.prepare("SELECT * FROM life_users WHERE guild_id = ? ORDER BY user_name").all(guildId) as unknown as LifeUser[];
  }

  allLifeUsers(): LifeUser[] {
    return this.db.prepare("SELECT * FROM life_users").all() as unknown as LifeUser[];
  }

  setLifeUser(guildId: string, userId: string, userName: string, startDay: string): void {
    this.db
      .prepare(
        `INSERT INTO life_users (guild_id, user_id, user_name, start_day) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET user_name = excluded.user_name`,
      )
      .run(guildId, userId, userName, startDay);
  }

  setLifeDigest(guildId: string, userId: string, digest: LifeUser["digest"]): void {
    this.db.prepare("UPDATE life_users SET digest = ? WHERE guild_id = ? AND user_id = ?").run(digest, guildId, userId);
  }

  setSystemOn(guildId: string, userId: string, systemId: string, on: boolean): void {
    this.db
      .prepare(
        `INSERT INTO life_state (guild_id, user_id, system_id, is_on) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id, system_id) DO UPDATE SET is_on = excluded.is_on`,
      )
      .run(guildId, userId, systemId, on ? 1 : 0);
  }

  /** Each system's on/off switch and the last day it was done or skipped. */
  lifeStates(guildId: string, userId: string): Map<string, { on: boolean; lastHandled: string | null }> {
    const on = this.db.prepare("SELECT system_id, is_on FROM life_state WHERE guild_id = ? AND user_id = ?").all(guildId, userId) as {
      system_id: string;
      is_on: number;
    }[];
    const last = this.db
      .prepare("SELECT system_id, MAX(day) day FROM life_log WHERE guild_id = ? AND user_id = ? GROUP BY system_id")
      .all(guildId, userId) as { system_id: string; day: string }[];
    const lastBy = new Map(last.map((r) => [r.system_id, r.day]));
    return new Map(on.map((r) => [r.system_id, { on: r.is_on === 1, lastHandled: lastBy.get(r.system_id) ?? null }]));
  }

  logSystem(guildId: string, userId: string, systemId: string, day: string, result: "done" | "skip"): void {
    this.db
      .prepare(
        `INSERT INTO life_log (guild_id, user_id, system_id, day, result, at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id, system_id, day) DO UPDATE SET result = excluded.result, at = excluded.at`,
      )
      .run(guildId, userId, systemId, day, result, Date.now());
  }

  unlogSystem(guildId: string, userId: string, systemId: string, day: string): void {
    this.db.prepare("DELETE FROM life_log WHERE guild_id = ? AND user_id = ? AND system_id = ? AND day = ?").run(guildId, userId, systemId, day);
  }

  lifeLogs(guildId: string, userId: string, sinceDay: string): { system_id: string; day: string; result: "done" | "skip" }[] {
    return this.db
      .prepare("SELECT system_id, day, result FROM life_log WHERE guild_id = ? AND user_id = ? AND day >= ? ORDER BY day")
      .all(guildId, userId, sinceDay) as any;
  }

  /** One day's ticks with the time they were tapped, for the timeline. */
  lifeLogsOn(guildId: string, userId: string, day: string): { system_id: string; result: "done" | "skip"; at: number }[] {
    return this.db
      .prepare("SELECT system_id, result, at FROM life_log WHERE guild_id = ? AND user_id = ? AND day = ? ORDER BY at")
      .all(guildId, userId, day) as any;
  }

  // ---------- birthdays ----------

  setBirthday(guildId: string, name: string, month: number, day: number, addedBy: string, sourceMessageId: string | null): void {
    const key = name.trim().toLowerCase();
    this.db
      .prepare(
        `INSERT INTO people (guild_id, key, name, month, day, added_by, source_message_id) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, key) DO UPDATE SET name = excluded.name, month = excluded.month, day = excluded.day,
           added_by = excluded.added_by, source_message_id = excluded.source_message_id`,
      )
      .run(guildId, key, name.trim(), month, day, addedBy, sourceMessageId);
  }

  /** Messages in these channels, newest first. */
  messagesInChannels(channelIds: string[], limit = 500): StoredMessage[] {
    if (!channelIds.length) return [];
    const marks = channelIds.map(() => "?").join(",");
    return this.db.prepare(`SELECT * FROM messages WHERE channel_id IN (${marks}) ORDER BY created_at DESC LIMIT ?`).all(...channelIds, limit) as any;
  }

  deleteBirthday(guildId: string, key: string): void {
    this.db.prepare("DELETE FROM people WHERE guild_id = ? AND key = ?").run(guildId, key);
  }

  birthdays(guildId: string): Birthday[] {
    return this.db.prepare("SELECT key, name, month, day, added_by, source_message_id FROM people WHERE guild_id = ? ORDER BY month, day").all(guildId) as any;
  }

  // ---------- server layout snapshots (for undo) ----------

  saveSnapshot(guildId: string, data: string): number {
    return Number(this.db.prepare("INSERT INTO layout_snapshots (guild_id, at, data) VALUES (?, ?, ?)").run(guildId, Date.now(), data).lastInsertRowid);
  }

  updateSnapshot(id: number, data: string): void {
    this.db.prepare("UPDATE layout_snapshots SET data = ? WHERE id = ?").run(data, id);
  }

  latestSnapshot(guildId: string): { id: number; at: number; data: string } | null {
    return (this.db.prepare("SELECT id, at, data FROM layout_snapshots WHERE guild_id = ? ORDER BY id DESC LIMIT 1").get(guildId) as any) ?? null;
  }

  deleteSnapshot(id: number): void {
    this.db.prepare("DELETE FROM layout_snapshots WHERE id = ?").run(id);
  }
}
