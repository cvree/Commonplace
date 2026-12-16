// Game time: Discord says when someone starts and stops playing; Dodo keeps the sessions. No AI involved.
import type { DatabaseSync } from "node:sqlite";

export interface GameSession {
  id: number;
  guild_id: string;
  user_id: string;
  game: string;
  started_at: number;
  ended_at: number;
}

export interface OpenSession {
  guild_id: string;
  user_id: string;
  game: string;
  started_at: number;
  last_seen: number;
  warned: number;
}

export interface GamePlayer {
  guild_id: string;
  user_id: string;
  enabled: number;
  /** Ping after this many minutes of one game. 0 = never. */
  limit_min: number;
}

export interface PlayingNow {
  game: string;
  /** When Discord says the game started, if it says. */
  start: number | null;
}

/** Sessions shorter than this are launcher blips, not play. */
export const MIN_SESSION_MS = 2 * 60_000;
/** An open session not seen for this long was cut off by a restart: close it where it was last seen. */
export const STALE_MS = 5 * 60_000;
const DAY = 86_400_000;

/** Games from a Discord presence. Activity type 0 is "Playing". */
export function playingFrom(activities: readonly { type: number; name: string; timestamps?: { start?: Date | number | null } | null }[], now = Date.now()): PlayingNow[] {
  const seen = new Map<string, PlayingNow>();
  for (const a of activities) {
    if (a.type !== 0 || !a.name?.trim()) continue;
    const raw = a.timestamps?.start;
    const t = raw instanceof Date ? raw.getTime() : typeof raw === "number" ? raw : null;
    // Trust Discord's start time only if it's sensible (in the past, within a day).
    const start = t && t <= now && now - t < DAY ? t : null;
    seen.set(a.name.trim(), { game: a.name.trim(), start });
  }
  return [...seen.values()];
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS game_players (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  limit_min INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS game_open (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  game TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  warned INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, game)
);
CREATE TABLE IF NOT EXISTS game_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  game TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS game_sessions_user ON game_sessions(guild_id, user_id, started_at);
`;

export class GameLog {
  /** "guild:user" of everyone tracked, so presence events for others cost no database read. */
  private tracked: Set<string> | null = null;

  constructor(private db: DatabaseSync) {
    db.exec(SCHEMA);
  }

  // ---------- who is tracked ----------

  setTracking(guildId: string, userId: string, on: boolean): void {
    this.db
      .prepare(
        `INSERT INTO game_players (guild_id, user_id, enabled) VALUES (?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET enabled = excluded.enabled`,
      )
      .run(guildId, userId, on ? 1 : 0);
    this.tracked = null;
    if (!on) this.db.prepare("DELETE FROM game_open WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
  }

  setLimit(guildId: string, userId: string, minutes: number): void {
    this.db
      .prepare(
        `INSERT INTO game_players (guild_id, user_id, enabled, limit_min) VALUES (?, ?, 1, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET limit_min = excluded.limit_min`,
      )
      .run(guildId, userId, Math.max(0, Math.round(minutes)));
  }

  player(guildId: string, userId: string): GamePlayer | null {
    return (this.db.prepare("SELECT * FROM game_players WHERE guild_id = ? AND user_id = ?").get(guildId, userId) as GamePlayer | undefined) ?? null;
  }

  isTracked(guildId: string, userId: string): boolean {
    if (!this.tracked) {
      const rows = this.db.prepare("SELECT guild_id, user_id FROM game_players WHERE enabled = 1").all() as { guild_id: string; user_id: string }[];
      this.tracked = new Set(rows.map((r) => `${r.guild_id}:${r.user_id}`));
    }
    return this.tracked.has(`${guildId}:${userId}`);
  }

  players(guildId: string): GamePlayer[] {
    return this.db.prepare("SELECT * FROM game_players WHERE guild_id = ? AND enabled = 1").all(guildId) as unknown as GamePlayer[];
  }

  /** Forget all of someone's game time. */
  forget(guildId: string, userId: string): void {
    this.db.prepare("DELETE FROM game_sessions WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
    this.db.prepare("DELETE FROM game_open WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
  }

  // ---------- sessions ----------

  openSessions(guildId?: string, userId?: string): OpenSession[] {
    if (guildId && userId) {
      return this.db.prepare("SELECT * FROM game_open WHERE guild_id = ? AND user_id = ?").all(guildId, userId) as unknown as OpenSession[];
    }
    return this.db.prepare("SELECT * FROM game_open").all() as unknown as OpenSession[];
  }

  private close(o: OpenSession, end: number): GameSession | null {
    this.db.prepare("DELETE FROM game_open WHERE guild_id = ? AND user_id = ? AND game = ?").run(o.guild_id, o.user_id, o.game);
    if (end - o.started_at < MIN_SESSION_MS) return null;
    const r = this.db
      .prepare("INSERT INTO game_sessions (guild_id, user_id, game, started_at, ended_at) VALUES (?, ?, ?, ?, ?)")
      .run(o.guild_id, o.user_id, o.game, o.started_at, end);
    return { id: Number(r.lastInsertRowid), guild_id: o.guild_id, user_id: o.user_id, game: o.game, started_at: o.started_at, ended_at: end };
  }

  /**
   * Compare what someone is playing now with their open sessions: close what stopped, open what started.
   * Returns the sessions that just ended.
   */
  observe(guildId: string, userId: string, playing: PlayingNow[], now = Date.now()): GameSession[] {
    const ended: GameSession[] = [];
    const open = this.openSessions(guildId, userId);
    const names = new Set(playing.map((p) => p.game));
    for (const o of open) {
      if (names.has(o.game)) {
        this.db.prepare("UPDATE game_open SET last_seen = ? WHERE guild_id = ? AND user_id = ? AND game = ?").run(now, guildId, userId, o.game);
      } else {
        const s = this.close(o, now);
        if (s) ended.push(s);
      }
    }
    const already = new Set(open.map((o) => o.game));
    for (const p of playing) {
      if (already.has(p.game)) continue;
      let start = p.start ?? now;
      // Same game, same start as a session we closed during a restart: it never stopped, so pick it back up.
      const cut = this.db
        .prepare("SELECT id, started_at FROM game_sessions WHERE guild_id = ? AND user_id = ? AND game = ? AND ABS(started_at - ?) < 60000 ORDER BY id DESC LIMIT 1")
        .get(guildId, userId, p.game, start) as { id: number; started_at: number } | undefined;
      if (cut) {
        this.db.prepare("DELETE FROM game_sessions WHERE id = ?").run(cut.id);
        start = cut.started_at;
      }
      this.db
        .prepare("INSERT OR IGNORE INTO game_open (guild_id, user_id, game, started_at, last_seen) VALUES (?, ?, ?, ?, ?)")
        .run(guildId, userId, p.game, start, now);
    }
    return ended;
  }

  /** Close sessions nobody has confirmed lately (the bot was offline), ending them when last seen. */
  closeStale(now = Date.now()): GameSession[] {
    const out: GameSession[] = [];
    for (const o of this.openSessions()) {
      if (now - o.last_seen > STALE_MS) {
        const s = this.close(o, o.last_seen);
        if (s) out.push(s);
      }
    }
    return out;
  }

  markWarned(o: OpenSession): void {
    this.db.prepare("UPDATE game_open SET warned = 1 WHERE guild_id = ? AND user_id = ? AND game = ?").run(o.guild_id, o.user_id, o.game);
  }

  sessions(guildId: string, userId: string, from: number, to: number): GameSession[] {
    return this.db
      .prepare("SELECT * FROM game_sessions WHERE guild_id = ? AND user_id = ? AND ended_at >= ? AND started_at <= ? ORDER BY started_at")
      .all(guildId, userId, from, to) as unknown as GameSession[];
  }
}

// ---------- words ----------

/** "2h 05m", "45m". */
export function duration(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

/** Total time per game, most played first. Open sessions count up to now. */
export function totalsByGame(sessions: Pick<GameSession, "game" | "started_at" | "ended_at">[]): { game: string; ms: number; sessions: number }[] {
  const by = new Map<string, { game: string; ms: number; sessions: number }>();
  for (const s of sessions) {
    const t = by.get(s.game) ?? { game: s.game, ms: 0, sessions: 0 };
    t.ms += s.ended_at - s.started_at;
    t.sessions++;
    by.set(s.game, t);
  }
  return [...by.values()].sort((a, b) => b.ms - a.ms);
}

function clock(at: number, timeZone: string, withDay = true): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    ...(withDay ? { weekday: "short", month: "short", day: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(at));
}

/** Minutes since local midnight. */
function localMinutes(at: number, timeZone: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(at))
      .map((x) => [x.type, x.value]),
  );
  return Number(p.hour) * 60 + Number(p.minute);
}

/** A short summary: total, per game, longest session, and the latest night. Empty string when there's nothing. */
export function gameSummary(sessions: GameSession[], timeZone: string, label: string): string {
  if (!sessions.length) return "";
  const total = sessions.reduce((n, s) => n + (s.ended_at - s.started_at), 0);
  const lines = [`🎮 **Game time, ${label}: ${duration(total)}** across ${sessions.length} session${sessions.length === 1 ? "" : "s"}`];
  for (const t of totalsByGame(sessions).slice(0, 6)) lines.push(`• ${t.game}: ${duration(t.ms)} (${t.sessions}×)`);
  const longest = sessions.reduce((a, b) => (b.ended_at - b.started_at > a.ended_at - a.started_at ? b : a));
  lines.push(`Longest: ${longest.game}, ${duration(longest.ended_at - longest.started_at)} on ${clock(longest.started_at, timeZone)}`);
  // Late nights: sessions that ended between midnight and 5 AM; the latest of those.
  const late = sessions.filter((s) => localMinutes(s.ended_at, timeZone) < 5 * 60);
  if (late.length) {
    const latest = late.reduce((a, b) => (localMinutes(b.ended_at, timeZone) > localMinutes(a.ended_at, timeZone) ? b : a));
    lines.push(`Latest night: played until ${clock(latest.ended_at, timeZone, false)} (${clock(latest.ended_at, timeZone).split(",").slice(0, 2).join(",")})`);
  }
  return lines.join("\n");
}

/** One line per session, for answering questions about game time. */
export function sessionLines(sessions: GameSession[], timeZone: string, max = 60): string {
  return sessions
    .slice(-max)
    .map((s) => `- ${clock(s.started_at, timeZone)} to ${clock(s.ended_at, timeZone, false)}: ${s.game} (${duration(s.ended_at - s.started_at)})`)
    .join("\n");
}
