// Dodo Daily's own tables: issue snapshots, per-destination deliveries, the freshness ledger, feedback,
// monthly goal sheets, the vocabulary index and quiz history. Created on first use next to Dodo's tables
// (same database, same transaction helper); nothing in the existing schema changes.
import type { DatabaseSync } from "node:sqlite";
import type { Issue, LedgerItem, LedgerKind } from "./types.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS paper_issues (
  issue_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  plan_date TEXT NOT NULL,
  version TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  delivered_at INTEGER,
  preview INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS paper_issues_user ON paper_issues(guild_id, user_id, plan_date);
CREATE TABLE IF NOT EXISTS paper_deliveries (
  issue_id TEXT NOT NULL,
  destination TEXT NOT NULL,
  status TEXT NOT NULL,
  message_id TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (issue_id, destination)
);
CREATE TABLE IF NOT EXISTS paper_ledger (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  plan_date TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  text TEXT,
  PRIMARY KEY (guild_id, user_id, plan_date, kind, key)
);
CREATE INDEX IF NOT EXISTS paper_ledger_kind ON paper_ledger(guild_id, user_id, kind, plan_date);
CREATE TABLE IF NOT EXISTS paper_feedback (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  issue_id TEXT NOT NULL,
  item TEXT NOT NULL,
  value TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (issue_id, item, value)
);
CREATE TABLE IF NOT EXISTS paper_goals (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  month TEXT NOT NULL,
  revision INTEGER NOT NULL,
  data TEXT NOT NULL,
  confirmed INTEGER NOT NULL DEFAULT 0,
  source_message_id TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, month, revision)
);
CREATE TABLE IF NOT EXISTS paper_vocab (
  guild_id TEXT NOT NULL,
  term_key TEXT NOT NULL,
  term TEXT NOT NULL,
  definition TEXT,
  example TEXT,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, term_key, message_id)
);
CREATE INDEX IF NOT EXISTS paper_vocab_msg ON paper_vocab(message_id);
CREATE TABLE IF NOT EXISTS paper_quiz (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  term_key TEXT NOT NULL,
  plan_date TEXT NOT NULL,
  result TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id, term_key, plan_date, result)
);
`;

export type DeliveryStatus = "sent" | "failed" | "uncertain";

export interface LedgerRow {
  plan_date: string;
  kind: LedgerKind;
  key: string;
  text: string | null;
}

export class PaperStore {
  constructor(readonly db: DatabaseSync) {
    db.exec(SCHEMA);
  }

  private tx<T>(fn: () => T): T {
    this.db.exec("SAVEPOINT paper");
    try {
      const out = fn();
      this.db.exec("RELEASE paper");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK TO paper");
      this.db.exec("RELEASE paper");
      throw e;
    }
  }

  // ---------- issues ----------

  saveIssue(guildId: string, userId: string, issue: Issue, preview: boolean): void {
    this.db
      .prepare(
        `INSERT INTO paper_issues (issue_id, guild_id, user_id, plan_date, version, data, created_at, preview) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(issue_id) DO UPDATE SET data = excluded.data, created_at = excluded.created_at
         WHERE paper_issues.delivered_at IS NULL OR excluded.preview = 0`,
      )
      .run(issue.issueId, guildId, userId, issue.planDate, issue.version, JSON.stringify(issue), issue.generatedAt, preview ? 1 : 0);
  }

  issue(issueId: string): { issue: Issue; delivered_at: number | null; preview: boolean } | null {
    const r = this.db.prepare("SELECT data, delivered_at, preview FROM paper_issues WHERE issue_id = ?").get(issueId) as { data: string; delivered_at: number | null; preview: number } | undefined;
    return r ? { issue: JSON.parse(r.data) as Issue, delivered_at: r.delivered_at, preview: r.preview === 1 } : null;
  }

  latestIssue(guildId: string, userId: string): Issue | null {
    const r = this.db.prepare("SELECT data FROM paper_issues WHERE guild_id = ? AND user_id = ? AND preview = 0 ORDER BY plan_date DESC, created_at DESC LIMIT 1").get(guildId, userId) as { data: string } | undefined;
    return r ? (JSON.parse(r.data) as Issue) : null;
  }

  /** Forget cached issues that cite a message that's gone or no longer allowed, so a reprint rebuilds them. */
  invalidateIssuesCiting(messageId: string): number {
    const rows = this.db.prepare("SELECT issue_id, data FROM paper_issues WHERE delivered_at IS NULL OR preview = 1").all() as { issue_id: string; data: string }[];
    let n = 0;
    for (const r of rows) {
      if (r.data.includes(`"messageId":"${messageId}"`)) {
        this.db.prepare("DELETE FROM paper_issues WHERE issue_id = ?").run(r.issue_id);
        n++;
      }
    }
    return n;
  }

  /** Drop every un-delivered snapshot for one person (after a permission change or exclusion). */
  invalidateUser(guildId: string, userId: string): void {
    this.db.prepare("DELETE FROM paper_issues WHERE guild_id = ? AND user_id = ? AND (delivered_at IS NULL OR preview = 1)").run(guildId, userId);
  }

  // ---------- deliveries ----------

  deliveries(issueId: string): { destination: string; status: DeliveryStatus; message_id: string | null }[] {
    return this.db.prepare("SELECT destination, status, message_id FROM paper_deliveries WHERE issue_id = ?").all(issueId) as any;
  }

  recordDelivery(issueId: string, destination: string, status: DeliveryStatus, messageId: string | null, at = Date.now()): void {
    this.db
      .prepare(
        `INSERT INTO paper_deliveries (issue_id, destination, status, message_id, at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(issue_id, destination) DO UPDATE SET status = excluded.status, message_id = excluded.message_id, at = excluded.at`,
      )
      .run(issueId, destination, status, messageId, at);
  }

  /**
   * Mark an issue delivered and write its ledger, once. Returns false if it was already delivered (a retry or a
   * restart), so the rotation never advances twice.
   */
  commitDelivered(guildId: string, userId: string, issue: Issue, at = Date.now()): boolean {
    return this.tx(() => {
      const r = this.db.prepare("UPDATE paper_issues SET delivered_at = ? WHERE issue_id = ? AND delivered_at IS NULL AND preview = 0").run(at, issue.issueId);
      if (Number(r.changes) === 0) return false;
      this.writeLedger(guildId, userId, issue.planDate, issue.ledger);
      return true;
    });
  }

  writeLedger(guildId: string, userId: string, planDate: string, items: LedgerItem[]): void {
    const st = this.db.prepare("INSERT OR IGNORE INTO paper_ledger (guild_id, user_id, plan_date, kind, key, text) VALUES (?, ?, ?, ?, ?, ?)");
    for (const it of items) st.run(guildId, userId, planDate, it.kind, it.key, it.text ?? null);
  }

  /** Ledger rows on or after `sinceDate`, before `beforeDate` (so a rebuilt past issue can't see its own future). */
  ledger(guildId: string, userId: string, sinceDate: string, beforeDate: string): LedgerRow[] {
    return this.db
      .prepare("SELECT plan_date, kind, key, text FROM paper_ledger WHERE guild_id = ? AND user_id = ? AND plan_date >= ? AND plan_date < ? ORDER BY plan_date DESC")
      .all(guildId, userId, sinceDate, beforeDate) as any;
  }

  // ---------- feedback ----------

  addFeedback(guildId: string, userId: string, issueId: string, item: string, value: string): void {
    this.db.prepare("INSERT OR REPLACE INTO paper_feedback (guild_id, user_id, issue_id, item, value, at) VALUES (?, ?, ?, ?, ?, ?)").run(guildId, userId, issueId, item, value, Date.now());
  }

  feedback(guildId: string, userId: string): { item: string; value: string; at: number }[] {
    return this.db.prepare("SELECT item, value, at FROM paper_feedback WHERE guild_id = ? AND user_id = ? ORDER BY at DESC LIMIT 500").all(guildId, userId) as any;
  }

  // ---------- goals ----------

  saveGoals(guildId: string, userId: string, month: string, data: unknown, confirmed: boolean, sourceMessageId: string | null): number {
    const r = this.db.prepare("SELECT MAX(revision) AS n FROM paper_goals WHERE guild_id = ? AND user_id = ? AND month = ?").get(guildId, userId, month) as { n: number | null };
    const rev = (r.n ?? 0) + 1;
    this.db
      .prepare("INSERT INTO paper_goals (guild_id, user_id, month, revision, data, confirmed, source_message_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(guildId, userId, month, rev, JSON.stringify(data), confirmed ? 1 : 0, sourceMessageId, Date.now());
    return rev;
  }

  confirmGoals(guildId: string, userId: string, month: string, revision: number): void {
    this.db.prepare("UPDATE paper_goals SET confirmed = 1 WHERE guild_id = ? AND user_id = ? AND month = ? AND revision = ?").run(guildId, userId, month, revision);
  }

  /** The newest revision for a month (confirmed first, unless a newer unconfirmed one exists and `pending`). */
  goals(guildId: string, userId: string, month: string, pending = false): { revision: number; data: unknown; confirmed: boolean; source_message_id: string | null } | null {
    const q = pending
      ? "SELECT revision, data, confirmed, source_message_id FROM paper_goals WHERE guild_id = ? AND user_id = ? AND month = ? ORDER BY revision DESC LIMIT 1"
      : "SELECT revision, data, confirmed, source_message_id FROM paper_goals WHERE guild_id = ? AND user_id = ? AND month = ? AND confirmed = 1 ORDER BY revision DESC LIMIT 1";
    const r = this.db.prepare(q).get(guildId, userId, month) as { revision: number; data: string; confirmed: number; source_message_id: string | null } | undefined;
    return r ? { revision: r.revision, data: JSON.parse(r.data), confirmed: r.confirmed === 1, source_message_id: r.source_message_id } : null;
  }

  goalMonths(guildId: string, userId: string): string[] {
    return (this.db.prepare("SELECT DISTINCT month FROM paper_goals WHERE guild_id = ? AND user_id = ? ORDER BY month DESC").all(guildId, userId) as { month: string }[]).map((r) => r.month);
  }

  // ---------- vocabulary index ----------

  indexVocab(guildId: string, rows: { term_key: string; term: string; definition?: string; example?: string; channel_id: string; message_id: string; author_id: string; created_at: number }[]): void {
    const st = this.db.prepare(
      `INSERT INTO paper_vocab (guild_id, term_key, term, definition, example, channel_id, message_id, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(guild_id, term_key, message_id) DO UPDATE SET term = excluded.term, definition = COALESCE(excluded.definition, paper_vocab.definition), example = COALESCE(excluded.example, paper_vocab.example), channel_id = excluded.channel_id`,
    );
    this.tx(() => {
      for (const r of rows) st.run(guildId, r.term_key, r.term, r.definition ?? null, r.example ?? null, r.channel_id, r.message_id, r.author_id, r.created_at);
    });
  }

  /** A message was edited: drop its old terms (the caller re-indexes the new text). */
  forgetVocabMessage(messageId: string): void {
    this.db.prepare("DELETE FROM paper_vocab WHERE message_id = ?").run(messageId);
  }

  /** Copies moved to another channel keep their canonical ID; only the channel changes. */
  moveVocabChannel(fromId: string, toId: string): void {
    this.db.prepare("UPDATE paper_vocab SET channel_id = ? WHERE channel_id = ?").run(toId, fromId);
  }

  vocab(guildId: string, channelIds: string[]): { term_key: string; term: string; definition: string | null; example: string | null; channel_id: string; message_id: string; created_at: number }[] {
    if (!channelIds.length) return [];
    const marks = channelIds.map(() => "?").join(",");
    return this.db.prepare(`SELECT term_key, term, definition, example, channel_id, message_id, created_at FROM paper_vocab WHERE guild_id = ? AND channel_id IN (${marks}) ORDER BY created_at`).all(guildId, ...channelIds) as any;
  }

  vocabCount(guildId: string): number {
    return (this.db.prepare("SELECT COUNT(DISTINCT term_key) AS n FROM paper_vocab WHERE guild_id = ?").get(guildId) as { n: number }).n;
  }

  // ---------- quiz history (compatible with the Quizit flow: results are right/wrong per word) ----------

  recordQuiz(guildId: string, userId: string, termKey: string, planDate: string, result: "printed" | "right" | "wrong"): void {
    this.db.prepare("INSERT OR IGNORE INTO paper_quiz (guild_id, user_id, term_key, plan_date, result, at) VALUES (?, ?, ?, ?, ?, ?)").run(guildId, userId, termKey, planDate, result, Date.now());
  }

  quizHistory(guildId: string, userId: string): { term_key: string; plan_date: string; result: string }[] {
    return this.db.prepare("SELECT term_key, plan_date, result FROM paper_quiz WHERE guild_id = ? AND user_id = ? ORDER BY plan_date").all(guildId, userId) as any;
  }
}
