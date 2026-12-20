// The bot side of Dodo Daily, minus Discord itself: gathers one reader's permitted sources into PaperInputs,
// plans and snapshots an issue, renders the PDF, and records delivery so the ledger advances exactly once.
// bot.ts stays thin: it builds the SourceChannel list from live Discord permissions and sends the file.
//
// Privacy: only channels the recipient can view AND Dodo can read (and not turned off or excluded) are read.
// Nothing personal goes to outside services: the weather call sends coarse coordinates, the news call sends
// public Wikipedia text, the goal-photo call sends the reader's own sheet to the existing Gemini vision path.
import type { Brain, Part } from "../brain/brain.js";
import { parseJson } from "../brain/brain.js";
import type { Store } from "../db.js";
import { addDays } from "../life/schedule.js";
import { dayBounds } from "../timeline.js";
import type { NewsItem } from "../news.js";
import { collectCommitments, type CalendarItem } from "./commitments.js";
import { issueDates, weekdayName, type IssueTrigger } from "./dates.js";
import { fetchEventFeeds, parseIcs, type EventCandidate } from "./events.js";
import { GOAL_PHOTO_PROMPT, GoalSheetSchema, parseGoalSheet, type GoalSheet } from "./goals.js";
import { fitIssue, paperPages } from "./layout/pages.js";
import { writeNews } from "./news.js";
import { paperPdf } from "./pdf.js";
import { clubState, planIssue, type PaperInputs, type SavedSignal } from "./plan.js";
import type { QuoteSource } from "./quotes.js";
import { resolveRoles, SENSITIVE, sourceStatus, type Role, type RoleMap, type SourceChannel, type SourceStatus } from "./sources.js";
import { PaperStore } from "./store.js";
import { EDITION_VERSION, type Issue } from "./types.js";
import { termKey, termsFromPost, type Term } from "./vocab.js";
import { fetchForecast, forecastStrip, type CachedForecast } from "./weather.js";

export interface PaperConfig {
  timezone: string;
  eveningHour: number;
  place: string;
  lat: number;
  lon: number;
  /** Public .ics feeds for local listings (none = no listings). */
  eventFeeds: string[];
  /** CSUCI esports club idea strip on page 2. */
  clubIdeas: boolean;
}

export interface PaperDeps {
  store: Store;
  brain: Brain | null;
  config: PaperConfig;
  botUserId: () => string | null;
  calendar: (guildId: string, userId: string, from: number, to: number) => Promise<CalendarItem[]>;
  worldNews: (day: string) => Promise<NewsItem[]>;
  fetchFn?: typeof fetch;
}

/** Per-reader settings, kept in the state table. */
export type Edition = "daily" | "classic";

const VOCAB_BATCH = 1500; // messages indexed per run per channel: bounded, resumable

export class PaperService {
  readonly paper: PaperStore;

  constructor(private d: PaperDeps) {
    this.paper = new PaperStore(d.store.db);
  }

  // ───────── preferences ─────────

  edition(guildId: string, userId: string): Edition {
    return this.d.store.getState(`paper-edition:${guildId}:${userId}`) === "daily" ? "daily" : "classic";
  }

  setEdition(guildId: string, userId: string, e: Edition): void {
    this.d.store.setState(`paper-edition:${guildId}:${userId}`, e);
  }

  roleMap(guildId: string, userId: string): RoleMap {
    const raw = this.d.store.getState(`paper-roles:${guildId}:${userId}`);
    const m = raw ? (JSON.parse(raw) as Partial<RoleMap>) : {};
    return { explicit: m.explicit ?? {}, excluded: m.excluded ?? [], offRoles: m.offRoles ?? [] };
  }

  updateRoleMap(guildId: string, userId: string, f: (m: RoleMap) => void): RoleMap {
    const m = this.roleMap(guildId, userId);
    f(m);
    this.d.store.setState(`paper-roles:${guildId}:${userId}`, JSON.stringify(m));
    // Settings changed what may be read: drop undelivered snapshots so nothing stale or revoked gets sent.
    this.paper.invalidateUser(guildId, userId);
    return m;
  }

  // ───────── sources ─────────

  status(guildId: string, userId: string, channels: SourceChannel[]): SourceStatus[] {
    const map = this.roleMap(guildId, userId);
    const roles = resolveRoles(channels, map);
    const ids = channels.map((c) => c.id);
    const counts = new Map<string, number>();
    for (const id of ids) counts.set(id, this.paper.vocabCount(guildId)); // vocab count is per guild; message counts below
    const since = Date.now() - 365 * 86_400_000;
    for (const [id, n] of this.d.store.messageCountsSince(guildId, since)) counts.set(id, n);
    return sourceStatus(channels, roles, counts, map);
  }

  /** Bring the vocab index up to date for the permitted vocab channels, a bounded batch per channel. */
  indexVocab(guildId: string, channelIds: string[]): number {
    let added = 0;
    for (const ch of channelIds) {
      const key = `paper-vocab-cursor:${ch}`;
      const cursor = Number(this.d.store.getState(key) ?? 0);
      const rows = this.d.store.db
        .prepare("SELECT id, channel_id, author_id, content, created_at FROM messages WHERE channel_id = ? AND created_at > ? ORDER BY created_at ASC LIMIT ?")
        .all(ch, cursor, VOCAB_BATCH) as { id: string; channel_id: string; author_id: string; content: string; created_at: number }[];
      if (!rows.length) continue;
      const out = [];
      for (const r of rows) {
        if (r.author_id === this.d.botUserId()) continue;
        for (const t of termsFromPost(r.content)) out.push({ term_key: t.key, term: t.term, definition: t.definition, example: t.example, channel_id: r.channel_id, message_id: r.id, author_id: r.author_id, created_at: r.created_at });
      }
      this.paper.indexVocab(guildId, out);
      added += out.length;
      this.d.store.setState(key, String(rows.at(-1)!.created_at));
    }
    return added;
  }

  /** A message was edited or deleted: re-read it for vocab and drop any undelivered issue that cites it. */
  onMessageChanged(messageId: string, deleted: boolean): void {
    this.paper.forgetVocabMessage(messageId);
    if (!deleted) {
      const m = this.d.store.message(messageId);
      if (m && m.author_id !== this.d.botUserId()) {
        this.paper.indexVocab(m.guild_id, termsFromPost(m.content).map((t) => ({ term_key: t.key, term: t.term, definition: t.definition, example: t.example, channel_id: m.channel_id, message_id: m.id, author_id: m.author_id, created_at: m.created_at })));
      }
    }
    this.paper.invalidateIssuesCiting(messageId);
  }

  /** Channels whose archived threads are worth looking up (vocab and quotes live in threads). */
  threadParents(guildId: string, userId: string, channels: SourceChannel[]): string[] {
    const roles = resolveRoles(channels, this.roleMap(guildId, userId));
    return [...(roles.get("vocab") ?? []), ...(roles.get("quotes") ?? [])].filter((c) => !c.isThread).map((c) => c.id);
  }

  // ───────── goals ─────────

  /** This month's goal sheet: a confirmed revision if there is one, else the newest text post parsed on the fly. */
  goals(guildId: string, userId: string, month: string, goalChannels: string[]): { sheet: GoalSheet | null; messageId: string | null; channelId: string | null; confirmed: boolean } {
    const saved = this.paper.goals(guildId, userId, month);
    if (saved?.confirmed) return { sheet: GoalSheetSchema.parse(saved.data), messageId: saved.source_message_id, channelId: null, confirmed: true };
    const posts = this.d.store.messagesInChannels(goalChannels, 200).filter((m) => m.author_id === userId && m.content.trim().length > 10);
    const year = Number(month.slice(0, 4));
    for (const p of posts) {
      const sheet = parseGoalSheet(p.content, year);
      if (sheet.month === month && sheet.sections.some((s) => s.items.length)) return { sheet, messageId: p.id, channelId: p.channel_id, confirmed: false };
    }
    return { sheet: null, messageId: null, channelId: null, confirmed: false };
  }

  /** Read a goal-sheet photo with the existing vision model. The result is saved unconfirmed until the reader taps "Looks right". */
  async readGoalPhoto(guildId: string, userId: string, images: Part[], sourceMessageId: string | null, monthHint: string): Promise<{ sheet: GoalSheet; revision: number } | null> {
    if (!this.d.brain || !images.length) return null;
    try {
      const text = await this.d.brain.generate({ tier: "smart", system: GOAL_PHOTO_PROMPT, input: [...images, { text: `If no month is written, it is probably ${monthHint}.` }], json: GOAL_JSON });
      const sheet = GoalSheetSchema.parse(parseJson(text));
      const month = sheet.month ?? monthHint;
      const revision = this.paper.saveGoals(guildId, userId, month, { ...sheet, month }, false, sourceMessageId);
      return { sheet: { ...sheet, month }, revision };
    } catch {
      return null; // invalid model output: keep the text sheet (or blank pencil goals), never guessed goals
    }
  }

  // ───────── one issue ─────────

  /** Gather everything for one reader and plan (or reuse) the issue for this trigger. */
  async issue(guildId: string, userId: string, trigger: IssueTrigger, channels: SourceChannel[], opts: { preview?: boolean; now?: number } = {}): Promise<Issue> {
    const tz = this.d.config.timezone;
    const now = opts.now ?? Date.now();
    const dates = issueDates(trigger, tz, now);
    const issueId = `${guildId}:${userId}:${dates.planDate}:${EDITION_VERSION}`;
    // Idempotent: an existing, still-valid snapshot for this plan date is reused, delivered or not.
    const existing = this.paper.issue(issueId);
    if (existing && !existing.preview && !opts.preview) return existing.issue;

    const map = this.roleMap(guildId, userId);
    const roles = resolveRoles(channels, map);
    const ids = (r: Role) => (roles.get(r) ?? []).map((c) => c.id);
    const name = new Map(channels.map((c) => [c.id, c.name]));
    const bot = this.d.botUserId();

    // Vocab: incremental index, then every permitted saved term (threads included, any age).
    this.indexVocab(guildId, ids("vocab"));
    const vocab: Term[] = this.paper.vocab(guildId, ids("vocab")).map((v) => ({ key: v.term_key, term: v.term, definition: v.definition ?? undefined, example: v.example ?? undefined, saved: true, messageId: v.message_id, channelId: v.channel_id, createdAt: v.created_at }));

    // Quotes: complete, human-saved quotes only (judged later); the thread or channel name says who it's from.
    const quotes: QuoteSource[] = this.d.store
      .messagesInChannels(ids("quotes"), 400)
      .filter((m) => m.created_at <= dates.cutoff)
      .map((m) => ({ id: m.id, channelId: m.channel_id, place: name.get(m.channel_id) ?? "", authorIsBot: m.author_id === bot, content: m.content, createdAt: m.created_at }));

    // Goals for the plan month (and last month, for carry-forward only).
    const month = dates.planDate.slice(0, 7);
    const prevMonth = addDays(`${month}-01`, -1).slice(0, 7);
    const g = this.goals(guildId, userId, month, ids("goals"));
    const gp = this.goals(guildId, userId, prevMonth, ids("goals"));

    // Commitments: calendar, reminders, birthdays and the reader's own plan posts.
    const span = { from: dayBounds(dates.planDate, tz).from, to: dayBounds(addDays(dates.planDate, 7), tz).to };
    const calendar = await this.d.calendar(guildId, userId, span.from, span.to).catch(() => []);
    const reminders = this.d.store.remindersFor(guildId, userId, span.from, span.to).map((r) => ({ id: r.id, text: r.text, due_at: r.due_at, status: r.status }));
    const postChannels = [...ids("today"), ...ids("ask"), ...ids("general")];
    const posts = this.d.store
      .messagesSince(guildId, now - 10 * 86_400_000, postChannels)
      .filter((m) => m.author_id === userId && m.created_at <= dates.cutoff)
      .map((m) => ({ id: m.id, channelId: m.channel_id, authorId: m.author_id, content: m.content, createdAt: m.created_at }));
    const accepted = JSON.parse(this.d.store.getState(`paper-going:${guildId}:${userId}`) ?? "[]") as { id: string; title: string; start: number }[];
    const commitments = collectCommitments({
      timeZone: tz,
      planDate: dates.planDate,
      horizonDays: 7,
      cutoff: dates.cutoff,
      calendar,
      reminders,
      birthdays: this.d.store.birthdays(guildId).map((b) => ({ name: b.name, month: b.month, day: b.day })),
      posts,
      accepted: accepted.filter((a) => a.start > now),
    });

    // Interest signals (never the sensitive roles): text is only used locally to rank stories.
    const signalRoles: Role[] = ["science", "videos", "ai-school", "tastes", "physical-projects", "ai-proj", "media-emotions", "certs", "jobs", "schools"];
    const signals: SavedSignal[] = signalRoles
      .filter((r) => !SENSITIVE.has(r))
      .flatMap((r) =>
        this.d.store
          .messagesInChannels(ids(r), 120)
          .filter((m) => m.author_id !== bot && m.created_at <= dates.cutoff && m.content.trim())
          .map((m) => ({ text: m.content.slice(0, 200), messageId: m.id, channelId: m.channel_id, role: r, createdAt: m.created_at })),
      );

    // Habits from the activity date, an older save to rediscover, and on Sundays one weekly trend.
    const states = [...this.d.store.lifeStates(guildId, userId).values()].filter((s) => s.on);
    const logs = this.d.store.lifeLogsOn(guildId, userId, dates.activityDate);
    const habitSummary = states.length ? { done: logs.filter((l) => l.result === "done").length, total: states.length, day: dates.activityDate } : null;
    const old = this.d.store.entriesByAuthor(guildId, userId, now - 365 * 86_400_000, now - 45 * 86_400_000);
    const pick = old.length ? old[Number(dates.planDate.replace(/-/g, "")) % old.length]! : null;
    const rediscovered = pick?.title ? { title: pick.title, messageId: pick.message_id, channelId: pick.channel_id, createdAt: pick.created_at } : null;
    const weekTrend = dates.sunday ? this.weekTrend(guildId, userId, dates.activityDate) : null;

    // Weather (cached, coarse location), news (public text, verified), listings (configured public feeds).
    const forecast = forecastStrip(await this.forecast(now), dates.planDate, dates.nextDate, now);
    const news = await this.news(dates.planDate, dates.cutoff, guildId, userId);
    const events = await this.events(dates.planDate);

    const ledger = this.paper.ledger(guildId, userId, addDays(dates.planDate, -90), dates.planDate);
    const inputs: PaperInputs = {
      guildId,
      userId,
      dates,
      place: this.d.config.place,
      forecast,
      goals: { current: g.sheet, previous: gp.sheet, messageId: g.messageId, channelId: g.channelId },
      commitments,
      habitSummary,
      rediscovered,
      weekTrend,
      vocab,
      quizHistory: this.paper.quizHistory(guildId, userId),
      quotes,
      news,
      signals,
      events,
      club: { ...clubState(ledger, dates.planDate), enabled: this.d.config.clubIdeas },
      ledger,
      feedback: this.paper.feedback(guildId, userId),
    };
    const issue = fitIssue(planIssue(inputs));
    // Previews are simulated: never stored, never counted as delivered, never touch the ledger.
    if (!opts.preview) this.paper.saveIssue(guildId, userId, issue, false);
    return issue;
  }

  async pdf(issue: Issue): Promise<{ pdf: Buffer; pages: number }> {
    return paperPdf(paperPages(issue), `Dodo Daily · ${weekdayName(issue.planDate)} ${issue.planDate}`);
  }

  /**
   * Record what happened at each destination, then advance the ledger once if anything was actually sent.
   * Returns false if this issue was already committed (a duplicate job or a restart).
   */
  delivered(guildId: string, userId: string, issue: Issue, results: { destination: string; status: "sent" | "failed" | "uncertain"; messageId: string | null }[]): boolean {
    for (const r of results) this.paper.recordDelivery(issue.issueId, r.destination, r.status, r.messageId);
    if (!results.some((r) => r.status === "sent")) return false;
    const committed = this.paper.commitDelivered(guildId, userId, issue);
    if (committed) {
      const printed = new Set([...issue.discover.hunt.entries.map((e) => termKey(e.term)), ...issue.scratch.wordFit.scenes.map((x) => termKey(x.term))]);
      for (const k of printed) this.paper.recordQuiz(guildId, userId, k, issue.planDate, "printed");
    }
    return committed;
  }

  // ───────── cached outside data ─────────

  private weekTrend(guildId: string, userId: string, lastDay: string): string | null {
    let thisWeek = 0;
    let lastWeek = 0;
    for (let k = 0; k < 14; k++) {
      const n = this.d.store.lifeLogsOn(guildId, userId, addDays(lastDay, -k)).filter((l) => l.result === "done").length;
      if (n) k < 7 ? thisWeek++ : lastWeek++;
    }
    if (!thisWeek && !lastWeek) return null;
    const dir = thisWeek > lastWeek ? `up from ${lastWeek}` : thisWeek < lastWeek ? `down from ${lastWeek}` : "the same as last week";
    return `Habits logged on ${thisWeek} of 7 days this week, ${dir}`;
  }

  private async forecast(now: number): Promise<CachedForecast | null> {
    const raw = this.d.store.getState("paper-forecast");
    const cached = raw ? (JSON.parse(raw) as CachedForecast) : null;
    if (cached && now - cached.fetchedAt < 3 * 3_600_000) return cached;
    const fresh = await fetchForecast(this.d.config.lat, this.d.config.lon, this.d.fetchFn ?? fetch, now).catch(() => null);
    if (fresh) this.d.store.setState("paper-forecast", JSON.stringify(fresh));
    return fresh ?? cached; // forecastStrip drops anything older than 18 hours
  }

  private async news(planDate: string, cutoff: number, guildId: string, userId: string) {
    const key = `paper-news:${planDate}`;
    const raw = this.d.store.getState(key);
    if (raw) return raw === "none" ? null : (JSON.parse(raw) as Issue["news"]["lead"]);
    if (!this.d.brain) return null;
    const recent = this.paper.ledger(guildId, userId, addDays(planDate, -30), planDate).filter((r) => r.kind === "story").map((r) => r.text ?? "");
    try {
      const items = await this.d.worldNews(planDate);
      const r = await writeNews(this.d.brain, items, planDate, planDate, cutoff, recent);
      this.d.store.setState(key, r.story ? JSON.stringify(r.story) : "none");
      return r.story;
    } catch {
      return null; // timeouts and model errors fall back to the evergreen reserve
    }
  }

  private async events(planDate: string): Promise<EventCandidate[]> {
    if (!this.d.config.eventFeeds.length) return [];
    const key = `paper-events:${planDate}`;
    const raw = this.d.store.getState(key);
    if (raw) return JSON.parse(raw) as EventCandidate[];
    const ev = await fetchEventFeeds(this.d.config.eventFeeds, this.d.config.timezone, this.d.fetchFn ?? fetch).catch(() => []);
    this.d.store.setState(key, JSON.stringify(ev));
    return ev;
  }
}

/** Read an .ics file the person uploads instead of a feed URL (kept for tests and one-off imports). */
export function eventsFromIcs(ics: string, origin: string, timeZone: string): EventCandidate[] {
  return parseIcs(ics, origin, timeZone);
}

/** Gemini-friendly JSON schema for a goal sheet (mirrors GoalSheetSchema). */
const GOAL_JSON = {
  type: "object",
  properties: {
    month: { type: "string", nullable: true },
    sections: {
      type: "array",
      items: {
        type: "object",
        properties: {
          heading: { type: "string" },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                substeps: { type: "array", items: { type: "string" } },
                due: { type: "string", nullable: true },
                uncertain: { type: "boolean" },
                status: { type: "string", enum: ["active", "done", "paused"] },
                carry: { type: "boolean" },
              },
              required: ["text"],
            },
          },
        },
        required: ["heading", "items"],
      },
    },
    reminders: { type: "array", items: { type: "string" } },
    measurements: { type: "array", items: { type: "string" } },
  },
  required: ["sections"],
};
