// Local listings. Events come from calendar feeds (iCalendar .ics) the person configures for their area, plus any
// events they bookmarked themselves. A listing must have a confirmed date, local start, venue and price reading;
// sold-out or cancelled events are dropped, anything over $100 a person is dropped, and an unclear price is never
// called free. Tomorrow comes first; a same-day pick must be unusually good and still possible. Listings never go
// on the schedule unless the reader says they're going.
import { addDays } from "../life/schedule.js";
import { clock12, localDate, weekdayName } from "./dates.js";
import type { Commitment } from "./commitments.js";
import type { Listing } from "./types.js";

export interface EventCandidate {
  id: string;
  title: string;
  start: number;
  end: number | null;
  allDay: boolean;
  venue: string;
  town?: string;
  url?: string;
  description: string;
  status: "confirmed" | "cancelled" | "tentative";
  /** Where it came from: a feed URL host or "bookmark". */
  origin: string;
}

function unfold(ics: string): string[] {
  return ics.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
}

function icsText(v: string): string {
  return v.replace(/\\n/gi, " ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim();
}

/** Parse an iCalendar date or date-time. Floating times are read in `timeZone`; TZID is honored for common zones. */
export function icsTime(key: string, value: string, timeZone: string): { at: number; allDay: boolean } | null {
  const v = value.trim();
  if (/VALUE=DATE(?!-)/.test(key) || /^\d{8}$/.test(v)) {
    const d = `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`;
    return { at: Date.parse(`${d}T12:00:00Z`), allDay: true };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? "00"}`;
  if (m[7]) return { at: Date.parse(`${iso}Z`), allDay: false };
  const tz = key.match(/TZID=([^;:]+)/)?.[1] ?? timeZone;
  // Find the offset for that wall time in that zone (two passes handle DST edges).
  const guess = Date.parse(`${iso}Z`);
  const off = (at: number) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at));
    const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
    return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - at;
  };
  let at = guess - off(guess);
  at = guess - off(at);
  return { at, allDay: false };
}

export function parseIcs(ics: string, origin: string, timeZone: string): EventCandidate[] {
  const out: EventCandidate[] = [];
  let cur: Record<string, { key: string; value: string }> | null = null;
  for (const line of unfold(ics)) {
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      const s = cur.DTSTART ? icsTime(cur.DTSTART.key, cur.DTSTART.value, timeZone) : null;
      const e = cur.DTEND ? icsTime(cur.DTEND.key, cur.DTEND.value, timeZone) : null;
      if (s && cur.SUMMARY) {
        const loc = icsText(cur.LOCATION?.value ?? "");
        out.push({
          id: `${origin}:${cur.UID?.value ?? `${cur.SUMMARY.value}:${s.at}`}`,
          title: icsText(cur.SUMMARY.value),
          start: s.at,
          end: e?.at ?? null,
          allDay: s.allDay,
          venue: loc.split(",")[0]!.trim(),
          town: loc.split(",").slice(1, 2)[0]?.trim(),
          url: cur.URL?.value.trim(),
          description: icsText(cur.DESCRIPTION?.value ?? ""),
          status: /CANCELLED/i.test(cur.STATUS?.value ?? "") ? "cancelled" : /TENTATIVE/i.test(cur.STATUS?.value ?? "") ? "tentative" : "confirmed",
          origin,
        });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i > 0) {
        const key = line.slice(0, i);
        cur[key.split(";")[0]!.toUpperCase()] = { key, value: line.slice(i + 1) };
      }
    }
  }
  return out;
}

export interface Price {
  label: string; // "FREE", "$12", "$20–25", "Free to watch · entry $45", "Price not listed"
  min: number | null;
  max: number | null;
  free: boolean;
  known: boolean;
}

/** Read the price from the listing text. Viewing is separated from registration, parking and add-ons. */
export function readPrice(text: string): Price {
  const t = text.replace(/\s+/g, " ");
  const amounts = [...t.matchAll(/\$\s?(\d+(?:\.\d{2})?)(?:\s?[-–]\s?\$?(\d+(?:\.\d{2})?))?/g)];
  const addOn = /parking|shuttle|add-?on|merch|donation|suggested/i;
  const register = /regist|entry|entries|sign[- ]?up|race fee|participant/i;
  const prices: number[] = [];
  let entry: number | null = null;
  for (const m of amounts) {
    const ctx = t.slice(Math.max(0, m.index! - 30), m.index! + m[0].length + 30);
    const lo = Number(m[1]);
    const hi = m[2] ? Number(m[2]) : lo;
    if (addOn.test(ctx)) continue;
    if (register.test(ctx)) {
      entry = lo;
      continue;
    }
    prices.push(lo, hi);
  }
  const free = /\bfree\b/i.test(t) && !/free (gift|t-?shirt|drink|parking)/i.test(t);
  const spectate = /(free to (watch|spectate|attend)|spectators? free|watch(ing)? is free)/i.test(t);
  if (entry !== null && (spectate || (free && !prices.length))) return { label: `Free to watch · entry $${entry}`, min: 0, max: 0, free: true, known: true };
  if (prices.length) {
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return { label: min === max ? `$${min}` : `$${min}–${max}`, min, max, free: false, known: true };
  }
  if (free) return { label: "FREE", min: 0, max: 0, free: true, known: true };
  return { label: "Price not listed", min: null, max: null, free: false, known: false };
}

const DULL = /\b(meeting|board meeting|council|commission|webinar|office hours|storytime|class registration|orientation)\b/i;
const FUN = /\b(festival|parade|night market|science|star party|telescope|tide ?pool|harbor|boat|race|5k|10k|fair|concert|choir|film|screening|lantern|kite|whale|maker|robot|esports|tournament|trivia|planetarium|museum night|art walk|bioluminescen)\b/i;

export interface ListingPick {
  listings: Listing[];
  optionalToday: Listing | null;
  rejected: { id: string; why: string }[];
}

/**
 * Choose up to `max` listings for the plan date (tomorrow-first means the plan date and the day after). Interest
 * words from the reader's tastes and saves add points; dull or generic items lose them. A listing that overlaps a
 * commitment is never elevated to the schedule.
 */
export function pickListings(events: EventCandidate[], planDate: string, timeZone: string, now: number, commitments: Commitment[], interests: string[], recentIds: Set<string>, max = 3): ListingPick {
  const rejected: ListingPick["rejected"] = [];
  const next = addDays(planDate, 1);
  const scored: { e: EventCandidate; p: Price; score: number; day: string }[] = [];
  for (const e of events) {
    const day = e.allDay ? new Date(e.start).toISOString().slice(0, 10) : localDate(e.start, timeZone);
    const why = e.status === "cancelled" ? "cancelled" : /sold[- ]?out|waitlist only/i.test(`${e.title} ${e.description}`) ? "sold out" : day !== planDate && day !== next ? "outside window" : !e.venue ? "no venue" : e.allDay && !/festival|fair|market/i.test(e.title) ? "no start time" : e.start < now + 90 * 60_000 && !e.allDay ? "too late to go" : recentIds.has(e.id) ? "printed recently" : null;
    if (why) {
      rejected.push({ id: e.id, why });
      continue;
    }
    const p = readPrice(`${e.title} ${e.description}`);
    if (p.min !== null && p.min > 100) {
      rejected.push({ id: e.id, why: "over $100" });
      continue;
    }
    const text = `${e.title} ${e.description}`;
    let score = (FUN.test(text) ? 2 : 0) - (DULL.test(text) ? 3 : 0) + (p.free ? 1 : 0) + (day === planDate ? 0.5 : 0);
    for (const w of interests) if (w.length >= 4 && new RegExp(`\\b${w.replace(/[^a-z0-9 ]/gi, "")}`, "i").test(text)) score += 1;
    if (!p.known) score -= 0.5;
    scored.push({ e, p, score, day });
  }
  scored.sort((a, b) => b.score - a.score || a.e.start - b.e.start);
  const listings: Listing[] = [];
  for (const s of scored) {
    if (listings.length >= max) break;
    if (s.score < 0) {
      rejected.push({ id: s.e.id, why: "not remarkable" });
      continue;
    }
    const when = `${s.day === planDate ? "TODAY" : weekdayName(s.day).toUpperCase()}${s.e.allDay ? "" : ` · ${clock12(s.e.start, timeZone).toUpperCase()}${s.e.end ? `–${clock12(s.e.end, timeZone).toUpperCase()}` : ""}`}`;
    listings.push({
      id: s.e.id,
      title: s.e.title,
      when,
      price: s.p.label,
      venue: [s.e.venue, s.e.town].filter(Boolean).join(", "),
      blurb: s.e.description.slice(0, 260),
      url: s.e.url,
      qrLabel: s.e.url ? "Details" : undefined,
      start: s.e.start,
      paid: !s.p.free,
    });
  }
  // An exceptional same-day free option may sit on the schedule as "optional", if nothing conflicts.
  const today = scored.find((s) => s.day === planDate && s.p.free && s.score >= 3 && !s.e.allDay);
  let optionalToday: Listing | null = null;
  if (today) {
    const end = today.e.end ?? today.e.start + 2 * 3_600_000;
    const clash = commitments.some((c) => c.day === planDate && c.at !== null && c.at < end && c.at + 3_600_000 > today.e.start);
    if (!clash) optionalToday = listings.find((l) => l.id === today.e.id) ?? null;
    else rejected.push({ id: today.e.id, why: "conflicts with a commitment (listed, not scheduled)" });
  }
  return { listings, optionalToday, rejected };
}

/** A compact "later this week" list: the next few remarkable, affordable events two to six days out. */
export function laterThisWeek(events: EventCandidate[], planDate: string, timeZone: string, exclude: Set<string>, interests: string[], max = 4): { id: string; when: string; title: string; price: string; town: string }[] {
  const out: { id: string; when: string; title: string; price: string; town: string; start: number; score: number }[] = [];
  const first = addDays(planDate, 2);
  const last = addDays(planDate, 6);
  for (const e of events) {
    if (exclude.has(e.id) || e.status === "cancelled" || e.allDay || !e.venue) continue;
    const text = `${e.title} ${e.description}`;
    if (/sold[- ]?out|waitlist only/i.test(text)) continue;
    const day = localDate(e.start, timeZone);
    if (day < first || day > last) continue;
    const p = readPrice(text);
    if ((p.min !== null && p.min > 100) || !p.known) continue;
    let score = (FUN.test(text) ? 2 : 0) - (DULL.test(text) ? 3 : 0) + (p.free ? 0.5 : 0);
    for (const w of interests) if (w.length >= 4 && new RegExp(`\\b${w.replace(/[^a-z0-9 ]/gi, "")}`, "i").test(text)) score += 1;
    if (score < 0) continue;
    out.push({ id: e.id, when: `${weekdayName(day).slice(0, 3)} ${clock12(e.start, timeZone)}`, title: e.title, price: p.free ? "free" : p.label, town: e.town ?? "", start: e.start, score });
  }
  return out
    .sort((a, b) => b.score - a.score || a.start - b.start)
    .slice(0, max)
    .sort((a, b) => a.start - b.start)
    .map(({ id, when, title, price, town }) => ({ id, when, title, price, town }));
}

/** Fetch configured .ics feeds with a timeout each. Failures are skipped. */
export async function fetchEventFeeds(urls: string[], timeZone: string, fetchFn: typeof fetch = fetch): Promise<EventCandidate[]> {
  const out: EventCandidate[] = [];
  for (const url of urls.slice(0, 8)) {
    try {
      const res = await fetchFn(url, { headers: { "User-Agent": "DodoDaily/1.0 (self-hosted household bot)", Accept: "text/calendar" }, signal: AbortSignal.timeout(12_000) });
      if (!res.ok) continue;
      const text = (await res.text()).slice(0, 2_000_000);
      out.push(...parseIcs(text, new URL(url).host, timeZone));
    } catch {
      // skip this feed
    }
  }
  return out;
}

// ───────── CSUCI esports club idea (cooldown 14 days, no quota) ─────────

export const CLUB_IDEAS = [
  { id: "teach-main", title: "Teach-your-main night", text: "Everyone brings the character or role they know best and coaches a newcomer for one match. Rotate partners every game." },
  { id: "speedrun-relay", title: "Speedrun relay", text: "Teams of three split one game's level list and hand off the controller at each split. Fastest combined time takes the bracket seed." },
  { id: "retro-bracket", title: "Retro bracket", text: "One evening of a 1990s game nobody has practiced. It levels the field and gets non-regulars to show up." },
  { id: "replay-review", title: "Replay review club", text: "Pick one close loss from the week and pause-and-discuss it on the projector. The goal is one fix each, not blame." },
  { id: "campus-ladder", title: "Two-week ladder", text: "A ladder anyone can challenge into, with results posted in the club channel. Ends with a small final on a Friday." },
  { id: "co-op-night", title: "Co-op only night", text: "No versus games: four-player co-op where the club has to beat something together." },
];

export function clubIdea(daysSinceLast: number | null, usedIds: Set<string>, seedN: number): (typeof CLUB_IDEAS)[number] | null {
  if (daysSinceLast !== null && daysSinceLast < 14) return null;
  const fresh = CLUB_IDEAS.filter((c) => !usedIds.has(c.id));
  if (!fresh.length) return null;
  return fresh[seedN % fresh.length]!;
}
