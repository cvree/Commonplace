// Plain words that run Dodo's features. "print my paper", "what did I eat yesterday",
// "turn on screen time", "log weight 178.6 at 7am" all become the same command call a
// slash command would make, so there is one path for both. Pure, so it's easy to test.

import type { Brain } from "./brain/brain.js";
import { parseJson } from "./brain/brain.js";

export type OptionValue = string | number | boolean;

/** One slash command, as if someone had typed it. */
export interface CommandCall {
  command: string;
  group?: string;
  sub?: string;
  options?: Record<string, OptionValue>;
}

// ───────────────────────── the command map ─────────────────────────

/**
 * The 14 slash commands group what used to be 29 (plus /saves). Each call still lands on the handler it
 * always did; this says which one. Internal names (like "help" or "export") pass through.
 */
export function legacyName(call: Pick<CommandCall, "command" | "group" | "sub"> & { hasQuestion?: boolean }): string {
  const { command, group, sub } = call;
  switch (command) {
    case "server":
      if (group === "tidy") return "tidy";
      if (sub === "plan") return "setup";
      if (sub === "undo") return "garden";
      return sub ?? "setup"; // optimize, build, transfer, mode, modes, welcome, roles
    case "checkin":
      if (group === "life") return "life";
      if (sub === "chart") return "chart";
      return "checkin";
    case "printout":
      return sub === "now" || sub === "schedule" || !sub ? "printout" : "paper";
    case "birthdays":
      return sub === "add" ? "birthday" : "birthdays";
    case "recap":
      return sub === "review" ? "review" : "recap";
    case "guide":
      return call.hasQuestion ? "help" : "guide";
    default:
      return command;
  }
}

/** What a member needs to run it. Plain words skip Discord's own command permissions, so this is checked in code. */
export function permissionFor(legacy: string): "ManageChannels" | "ManageRoles" | null {
  if (["setup", "garden", "optimize", "build", "tidy", "transfer", "mode", "modes", "welcome"].includes(legacy)) return "ManageChannels";
  if (legacy === "roles") return "ManageRoles";
  return null;
}

/** How a call reads, like a typed command: `/printout now day:yesterday`. */
export function describeCall(call: CommandCall): string {
  if (call.command === "export") return "Export (in /dodo)";
  if (call.command === "help") return "/guide question";
  const opts = Object.entries(call.options ?? {}).map(([k, v]) => `${k}:${v}`);
  return ["/" + call.command, call.group, call.sub, ...opts].filter(Boolean).join(" ");
}

// ───────────────────────── reading plain words ─────────────────────────

export interface IntentContext {
  /** Check-in names and ids this server knows ("weight", "sleep", "one line a day"…). */
  checkins?: string[];
}

/** Dodo's name or an @-mention in front ("dodo, print my paper") means the words are for Dodo. */
export function addressedText(content: string): { text: string; addressed: boolean } {
  const noMentions = content.replace(/<@!?\d+>/g, " ").replace(/\s+/g, " ").trim();
  const m = noMentions.match(/^(?:hey |hi |ok |okay )?dodo\b[\s,:!.-]*(.*)$/i);
  return m ? { text: m[1]!.trim(), addressed: true } : { text: noMentions, addressed: false };
}

/** Lowercase, polite words and punctuation off, so the rules stay short. */
export function normalize(text: string): string {
  let t = text
    .toLowerCase()
    .replace(/<@!?\d+>/g, " ")
    .replace(/[’‘]/g, "'")
    .replace(/[?!.。]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  t = t.replace(/^(?:hey |hi |ok |okay )?dodo\b[\s,:!.-]*/, "");
  for (let k = 0; k < 3; k++) t = t.replace(/^(?:please|pls|plz|can you|could you|would you|will you|can i|could i|i want to|i'd like to|i want|let's|lets|go ahead and|just)\s+/, "");
  t = t.replace(/\s+(?:please|pls|plz|for me|thanks|thank you)$/, "");
  return t.trim();
}

/** "yesterday", "today", or a date like 12.19 / 12/19/2026, if the words name a day. */
export function dayIn(t: string): string | null {
  if (/\byesterday\b/.test(t)) return "yesterday";
  const d = t.match(/\b(\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?)\b/);
  if (d) return d[1]!;
  if (/\b(today|tonight|this morning|so far)\b/.test(t)) return "today";
  return null;
}

/** "this week" = 7, "last 30 days" = 30, "this month" = 30. */
function daysIn(t: string, fallback: number, max: number): number {
  const n = t.match(/\b(?:last|past)\s+(\d{1,3})\s*days?\b/) ?? t.match(/\b(\d{1,3})\s*days?\b/);
  if (n) return Math.min(Math.max(Number(n[1]), 1), max);
  if (/\b(this|last|past) month\b|\b30 days\b/.test(t)) return Math.min(30, max);
  if (/\b(this|last|past) week\b/.test(t)) return 7;
  if (/\btoday\b/.test(t)) return 1;
  return fallback;
}

/** Hours and minutes from "3h", "2 hours 30 min", "90 minutes", "1.5 hours". */
export function durationIn(t: string): { hours: number; minutes: number } | null {
  const h = t.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  const m = t.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
  if (!h && !m) {
    const bare = t.match(/\b(\d{1,2})\b/);
    return bare ? { hours: Number(bare[1]), minutes: 0 } : null;
  }
  const hours = h ? Number(h[1]) : 0;
  const whole = Math.floor(hours);
  const total = whole * 60 + Math.round((hours - whole) * 60) + (m ? Number(m[1]) : 0);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

const CLOCK = /(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b|\b(\d{1,2}:\d{2})\b/;

const PAPER = /\b(paper|printout|print ?out|dodo daily|daily paper)\b/;
const SCREEN = /\bscreen ?time\b/;
const GAMES = /\b(game ?time|gaming|games|my games|playing)\b/;
const ON = /\b(turn on|switch on|start|enable|begin|track|set up|setup)\b/;
const OFF = /\b(turn off|switch off|stop|disable|pause|end|no more)\b/;

/** Words about something saved ("what was that link I saved about…") are questions for search, not commands. */
const ABOUT_SAVES = /\b(i saved|did i save|i posted|did i post|that (link|video|article|post|reel)|find (the|my|that))\b/;

const GUIDE_STEPS: [RegExp, string][] = [
  [/\bremind/, "remind"],
  [/\bcheck-?ins?\b|\bhabits?\b/, "checkins"],
  [/\bbirthdays?\b/, "birthdays"],
  [GAMES, "games"],
  [SCREEN, "screen"],
  [/\bcalendar\b/, "calendar"],
  [PAPER, "day"],
  [/\brecap\b/, "recap"],
  [/\bprivacy\b|\bwho (sees|can see)\b/, "privacy"],
  [/\bserver\b|\bchannels\b/, "server"],
  [/\bsav(e|ing)\b/, "save"],
  [/\bfind(ing)?\b|\bsearch/, "ask"],
];

/** The check-in a few words name, if the server has one by that name. */
function checkinNamed(words: string, ctx: IntentContext): string | null {
  const w = words.trim().toLowerCase().replace(/^(?:a|an|the|my)\s+/, "").replace(/\s+(?:check-?in|tracker|log)s?$/, "").trim();
  if (!w) return null;
  const known = (ctx.checkins ?? []).map((c) => c.toLowerCase());
  const builtins = ["weight", "sleep", "water", "meds", "workout", "mood", "journal"];
  const alias: Record<string, string> = { workouts: "workout", exercise: "workout", gym: "workout", vitamins: "meds", medication: "meds", medicine: "meds", "one line": "journal", "one line a day": "journal", "meds & vitamins": "meds" };
  const id = alias[w] ?? w;
  if (builtins.includes(id) || known.includes(id)) return id;
  const partial = known.find((k) => k.includes(id) || id.includes(k));
  return partial ?? null;
}

/**
 * The command plain words ask for, or null when they don't ask for one. No AI: fast and free,
 * and it never runs anything that deletes (forgetting data, undoing a tidy) from words alone.
 */
export function matchIntent(raw: string, ctx: IntentContext = {}): CommandCall | null {
  const t = normalize(raw);
  if (!t || t.length > 160) return null;
  if (ABOUT_SAVES.test(t)) return null;
  const day = dayIn(t);

  // ── home and help ──
  if (/^(menu|home|panel|commands|options|dodo|what can you do|what do you do|what can i do|what can i ask|show me everything|help|help me)$/.test(t)) return { command: "dodo" };
  if (/^(status|stats)$|\bhow much (free )?ai\b|\bai (left|quota|requests)\b/.test(t)) return { command: "status" };
  if (/^export\b|\bexport (everything|all|my (stuff|data|saves|notes|things))\b|\b(download|export) everything\b/.test(t)) return { command: "export" };

  // ── the walkthrough ("screen time guide" is the screenshot how-to, below) ──
  if (/\b(show me around|tour|walk ?through|walk me through|get(ting)? started|onboarding|set ?up dodo|teach me)|^(the )?guide\b|\bopen (the )?guide\b\b/.test(t)) {
    const step = GUIDE_STEPS.find(([re]) => re.test(t.replace(/\b(guide|tour|walk ?through|walk me through)\b/g, "")))?.[1];
    return { command: "guide", ...(step ? { options: { step } } : {}) };
  }

  // ── the paper ──
  if (PAPER.test(t)) {
    if (OFF.test(t) || /\bcancel\b/.test(t)) return { command: "printout", sub: "schedule", options: { every_day: "off" } };
    const every = t.match(/\bevery (morning|evening|night|day)\b|\b(each|in the) (morning|evening)\b|\bdaily\b(?!\s+paper)/);
    if (every && /\b(send|dm|give|get|deliver|want|every|each)\b/.test(t)) {
      return { command: "printout", sub: "schedule", options: { every_day: /morning/.test(t) ? "morning" : "evening" } };
    }
    if (/\bpreview\b/.test(t)) return { command: "printout", sub: "preview" };
    if (/\bwhy\b/.test(t)) return { command: "printout", sub: "why" };
    if (/\b(sources|which channels|what (does it|can it) read)\b/.test(t)) return { command: "printout", sub: "sources" };
    if (/\b(switch|change|use|want)\b/.test(t) && /\b(classic|one sheet|one page|four pages?|4 pages?|dodo daily|daily edition)\b/.test(t)) {
      return { command: "printout", sub: "edition", options: { style: /\b(classic|one sheet|one page)\b/.test(t) ? "classic" : "daily" } };
    }
    if (/^(my |the |today's |yesterday's )?(paper|printout|print ?out|dodo daily|daily paper)( for (today|yesterday))?$/.test(t) || /\b(print|make|send|give|get|show|need|want|where'?s|wheres)\b/.test(t)) {
      return { command: "printout", sub: "now", ...(day === "yesterday" ? { options: { day: "yesterday" } } : {}) };
    }
  }
  if (/^print( it| me| my day| today| yesterday)?$/.test(t)) return { command: "printout", sub: "now", ...(day === "yesterday" ? { options: { day: "yesterday" } } : {}) };

  // ── Instagram saves ("find that pasta reel I saved" stays a question; the answer looks there too) ──
  const inSaves = t.match(/^(?:search|find|look)\s+(?:in\s+|through\s+)?my (?:instagram |ig )?saves\s+(?:for\s+)?(.{2,120})$/) ?? t.match(/^(?:search|find|look for)\s+(.{2,120}?)\s+in my (?:instagram |ig )?saves$/);
  if (inSaves) return { command: "saves", options: { find: inSaves[1]!.trim() } };
  if (/^(my |open my |show my |show me my )?(instagram|ig) saves$|^(my |open my |show my )saves$|\bsaves library\b/.test(t)) return { command: "saves" };

  // ── food ──
  if (
    /\bwhat (did|have) i (eat|eaten|ate|have for)\b|\bwhat i (ate|eat)\b|\bmy (macros|calories|protein|food|meals)\b|^(macros?|calories|food)\b|\bmacros? (for|on|from|today|yesterday)\b|\bhow (much|many) (protein|sugar|calories|carbs|fat|fiber|sodium)\b|\bfood (log|today|yesterday)\b/.test(t)
  ) {
    return { command: "macro", ...(day ? { options: { day } } : {}) };
  }

  // ── screen time ──
  if (SCREEN.test(t)) {
    if (/\b(forget|delete|erase|wipe)\b/.test(t)) return null; // deleting data stays a deliberate slash command
    if (/\bgoal\b|\blimit\b/.test(t)) {
      const d = durationIn(t.replace(SCREEN, " "));
      if (d) return { command: "screentime", sub: "goal", options: { hours: Math.min(d.hours, 16), ...(d.minutes ? { minutes: d.minutes } : {}) } };
    }
    if (/\bhow (do|can|should) i\b|\bscreenshot\b|\bwalk me\b|\bshow me how\b|\bguide\b/.test(t)) return { command: "screentime", sub: "guide" };
    if (OFF.test(t) && !/\bstart\b/.test(t)) return { command: "screentime", sub: "off" };
    if (ON.test(t) && !/\b(how|what)\b/.test(t)) return { command: "screentime", sub: "on" };
    return { command: "screentime", sub: "week", options: { days: daysIn(t, 7, 90) } };
  }

  // ── game time ──
  if (GAMES.test(t) || /\b(game|gaming|play(ing)?) limit\b/.test(t) || /\bhow (long|much) (did|have) i (play|played|game|gamed)\b/.test(t)) {
    if (/\b(forget|delete|erase|wipe)\b/.test(t)) return null;
    if (/\blimit\b/.test(t)) {
      if (/\b(no|remove|off|stop)\b/.test(t)) return { command: "games", sub: "limit", options: { minutes: 0 } };
      const d = durationIn(t);
      if (d) return { command: "games", sub: "limit", options: { minutes: Math.min(d.hours * 60 + d.minutes, 720) } };
    }
    if (/\b(game ?time|games|gaming)\b/.test(t)) {
      if (OFF.test(t) && !/\bhow\b/.test(t)) return { command: "games", sub: "off" };
      if (ON.test(t) && !/\bhow\b/.test(t)) return { command: "games", sub: "on" };
    }
    if (/\b(my|show|how (long|much)|this week|today|last|past)\b/.test(t)) return { command: "games", sub: "week", options: { days: daysIn(t, 7, 365) } };
  }

  // ── check-ins ──
  const log = t.match(/^(?:log|record|add|note|track)\s+(?:my\s+|a\s+)?([a-z][a-z &]{1,24}?)\s+(?:as\s+|of\s+|is\s+|=\s*|:\s*)?(\d+(?:\.\d+)?|yes|no|done|skipped)(?:\s*(?:lb|lbs|kg|h|hours|cups|\/10))?(?:\s+(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?$/);
  if (log) {
    const what = checkinNamed(log[1]!, ctx);
    if (what) return { command: "checkin", sub: "log", options: { what, value: log[2]!, ...(log[3] ? { time: log[3].replace(/\s+/g, "") } : {}) } };
  }
  if (/\bcheck-?ins?\b/.test(t)) {
    if (/\b(make|create|new|own|custom)\b/.test(t) && /\b(own|custom|new)\b/.test(t)) return { command: "checkin", sub: "new" };
    const named = t.match(/\b(?:start|turn on|add|begin|enable|stop|turn off|pause|end|disable|remove)\s+(?:a\s+|an\s+|the\s+|my\s+)?(?:daily\s+)?([a-z][a-z &]{1,24}?)\s+check-?ins?\b/);
    const what = named ? checkinNamed(named[1]!, ctx) : null;
    if (what) {
      const time = t.match(CLOCK);
      if (time && /\b(at|to)\b/.test(t) && /\b(ask|change|move|time)\b/.test(t)) return { command: "checkin", sub: "time", options: { what, at: (time[1] ?? time[2])!.replace(/\s+/g, "") } };
      return { command: "checkin", sub: OFF.test(t) || /\bremove\b/.test(t) ? "off" : "on", options: { what } };
    }
    const timed = t.match(/\b(?:ask|change|move)\b.*?\b([a-z][a-z &]{1,24}?)\s+check-?in\b.*?\b(?:at|to)\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/);
    const tw = timed ? checkinNamed(timed[1]!, ctx) : null;
    if (timed && tw) return { command: "checkin", sub: "time", options: { what: tw, at: timed[2]!.replace(/\s+/g, "") } };
    if (/\b(my|show|list|all|which|what)\b|^check-?ins?$/.test(t)) return { command: "checkin", sub: "list" };
  }
  const hist = t.match(/\b(?:chart|graph|plot|history of|show me my|show my|how'?s my|how is my|my)\s+(?:my\s+)?([a-z][a-z &]{1,24}?)(?:\s+(?:history|log|chart|graph|trend|over time|this month|this week|lately))+$/) ?? t.match(/^(?:chart|graph|plot)\s+(?:my\s+)?([a-z][a-z &]{1,24})$/);
  if (hist) {
    const what = checkinNamed(hist[1]!, ctx);
    if (what) return { command: "checkin", sub: "history", options: { what, days: daysIn(t, 30, 365) >= 2 ? daysIn(t, 30, 365) : 30 } };
    if (/\b(numbers|stats|metrics|skin|skin score|everything)\b/.test(hist[1]!)) return { command: "checkin", sub: "chart", options: { days: Math.max(daysIn(t, 30, 365), 7) } };
  }
  if (/^(chart|charts|graph|graphs)$|\b(chart|graph) (my )?(numbers|stats|metrics|skin)\b/.test(t)) return { command: "checkin", sub: "chart", options: { days: Math.max(daysIn(t, 30, 365), 7) } };

  // ── life systems ──
  if (/\b(life systems?|my systems|systems board|life board)\b/.test(t)) return { command: "checkin", group: "life", sub: "board" };

  // ── your day and week ──
  if (/\bwhat did i do\b|\bhow was my day\b|\b(my|show( me)?|see) (day|timeline)\b|^timeline\b|\bmy day (today|yesterday)\b/.test(t)) {
    return { command: "timeline", ...(day === "yesterday" ? { options: { day: "yesterday" } } : {}) };
  }
  if (/\b(weekly )?recap\b|\bhow was my week\b|\bmy week (so far|in review)\b/.test(t)) {
    if (/\bserver\b|\beveryone\b|\breview\b/.test(t) && !/\bmy\b/.test(t)) return { command: "recap", sub: "review" };
    return { command: "recap", sub: "now" };
  }

  // ── people and plans ──
  if (/\bbirthdays\b|\b(upcoming|next|whose|who'?s) birthday\b|^birthdays?$/.test(t) && !/\bis (on )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d)/.test(t)) return { command: "birthdays", sub: "list" };
  if (/\b(what'?s|show|see|check)\b.*\bcalendar\b|\bmy calendar\b|\bmy (schedule|week ahead)\b|\bwhat'?s (coming up|on) this week\b/.test(t)) return { command: "calendar", sub: "week" };

  // ── the server (admins only; checked when it runs) ──
  if (/\b(tidy|clean)( up)?( the)? server\b|\btidy up\b$/.test(t)) return { command: "server", group: "tidy", sub: "now" };
  if (/\b(optimi[sz]e|redesign)( the| my)? server\b/.test(t)) return { command: "server", sub: "optimize" };
  if (/\b(organi[sz]e|sort|arrange)( the| my)? (server|channels)\b/.test(t)) return { command: "server", sub: "plan" };
  if (/\b(refresh|rebuild|update|make|fix)( the)? welcome( channel)?\b/.test(t)) return { command: "server", sub: "welcome" };
  if (/\b(post|refresh|repost|update)( the)? (roles?|routines?) (menu|picker|list)\b/.test(t)) return { command: "server", sub: "roles" };
  if (/\b(channel )?modes\b/.test(t) && /\b(show|list|my|what|which)\b/.test(t)) return { command: "server", sub: "modes" };

  // ── how-to questions ──
  if (/^how (do|can|does|should|would) (i|you|dodo|it|this)\b|^how to\b|^where (do|can) i\b|^can (dodo|you) \w+/.test(t)) return { command: "guide", options: { question: raw.trim().slice(0, 200) } };

  return null;
}

/** Words that sound like an order, worth a quick AI look when the rules above found nothing. */
export function looksLikeCommand(raw: string): boolean {
  const t = normalize(raw);
  if (!t || t.length > 140 || ABOUT_SAVES.test(t)) return false;
  return /^(turn|switch|start|stop|show|print|make|send|set|track|log|post|open|give|tidy|organi[sz]e|pause|enable|disable|run|change|move|chart|graph|plot|list|record|remind me when)\b/.test(t);
}

// ───────────────────────── the AI fallback ─────────────────────────

/** What the AI may pick. Same calls the rules make; nothing that deletes. */
export const AI_ACTIONS: Record<string, { say: string; call: (a: AiArgs) => CommandCall | null }> = {
  paper: { say: "make the printable paper / printout now", call: (a) => ({ command: "printout", sub: "now", ...(a.day === "yesterday" ? { options: { day: "yesterday" } } : {}) }) },
  paper_schedule: { say: "get the paper by DM every morning or evening, or stop it (when: morning|evening|off)", call: (a) => ({ command: "printout", sub: "schedule", options: { every_day: a.when === "morning" ? "morning" : a.when === "off" ? "off" : "evening" } }) },
  saves: { say: "open their Instagram saves library, or search it (value = what to find)", call: (a) => ({ command: "saves", ...(a.value ? { options: { find: a.value } } : {}) }) },
  food: { say: "show what they ate on a day, with calories and protein (day)", call: (a) => ({ command: "macro", ...(a.day ? { options: { day: a.day } } : {}) }) },
  day: { say: "show their day: habits, saves, reminders (day: today|yesterday)", call: (a) => ({ command: "timeline", ...(a.day === "yesterday" ? { options: { day: "yesterday" } } : {}) }) },
  week_recap: { say: "post their weekly recap", call: () => ({ command: "recap", sub: "now" }) },
  screen_on: { say: "turn on screen time tracking", call: () => ({ command: "screentime", sub: "on" }) },
  screen_off: { say: "stop screen time reminders", call: () => ({ command: "screentime", sub: "off" }) },
  screen_week: { say: "show screen time (days)", call: (a) => ({ command: "screentime", sub: "week", options: { days: clamp(a.days, 1, 90, 7) } }) },
  screen_goal: { say: "set a daily screen time goal (minutes)", call: (a) => (a.minutes > 0 ? { command: "screentime", sub: "goal", options: { hours: Math.min(Math.floor(a.minutes / 60), 16), ...(a.minutes % 60 ? { minutes: a.minutes % 60 } : {}) } } : null) },
  games_on: { say: "turn on game time tracking", call: () => ({ command: "games", sub: "on" }) },
  games_off: { say: "stop game time tracking", call: () => ({ command: "games", sub: "off" }) },
  games_week: { say: "show game time (days)", call: (a) => ({ command: "games", sub: "week", options: { days: clamp(a.days, 1, 365, 7) } }) },
  games_limit: { say: "DM after playing one game this long (minutes, 0 = off)", call: (a) => ({ command: "games", sub: "limit", options: { minutes: clamp(a.minutes, 0, 720, 0) } }) },
  checkin_list: { say: "list their daily check-ins", call: () => ({ command: "checkin", sub: "list" }) },
  checkin_on: { say: "start a daily check-in (what)", call: (a) => (a.what ? { command: "checkin", sub: "on", options: { what: a.what } } : null) },
  checkin_off: { say: "stop a daily check-in (what)", call: (a) => (a.what ? { command: "checkin", sub: "off", options: { what: a.what } } : null) },
  checkin_log: { say: "log a check-in value now (what, value, time)", call: (a) => (a.what && a.value ? { command: "checkin", sub: "log", options: { what: a.what, value: a.value, ...(a.time ? { time: a.time } : {}) } } : null) },
  checkin_history: { say: "chart one check-in over time (what, days)", call: (a) => (a.what ? { command: "checkin", sub: "history", options: { what: a.what, days: clamp(a.days, 2, 365, 30) } } : null) },
  charts: { say: "chart all logged numbers like skin score (days)", call: (a) => ({ command: "checkin", sub: "chart", options: { days: clamp(a.days, 7, 365, 30) } }) },
  birthdays: { say: "list upcoming birthdays", call: () => ({ command: "birthdays", sub: "list" }) },
  calendar: { say: "show the next 7 days of their calendar", call: () => ({ command: "calendar", sub: "week" }) },
  guide: { say: "open the step-by-step guide", call: () => ({ command: "guide" }) },
  home: { say: "show the menu of everything Dodo does", call: () => ({ command: "dodo" }) },
  status: { say: "show Dodo's status and AI left today", call: () => ({ command: "status" }) },
  tidy_server: { say: "tidy the server (admin)", call: () => ({ command: "server", group: "tidy", sub: "now" }) },
  none: { say: "none of these: they are asking a question, saving a note, or setting a reminder", call: () => null },
};

export interface AiArgs {
  action: string;
  day: string;
  when: string;
  what: string;
  value: string;
  time: string;
  days: number;
  minutes: number;
}

function clamp(n: number, lo: number, hi: number, fallback: number): number {
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(Math.round(n), lo), hi) : fallback;
}

export const INTENT_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: Object.keys(AI_ACTIONS) },
    day: { type: "string", description: "today, yesterday, or M.D like 12.19; else empty" },
    when: { type: "string", enum: ["", "morning", "evening", "off"] },
    what: { type: "string", description: "check-in name in lowercase (weight, sleep, water, mood…), else empty" },
    value: { type: "string", description: "the value to log, else empty" },
    time: { type: "string", description: "a clock time like 7:10am, else empty" },
    days: { type: "integer", description: "how many days back, else 0" },
    minutes: { type: "integer", description: "a length in minutes, else 0" },
  },
  required: ["action", "day", "when", "what", "value", "time", "days", "minutes"],
};

export function intentPrompt(text: string, ctx: IntentContext = {}): string {
  const menu = Object.entries(AI_ACTIONS)
    .map(([k, v]) => `- ${k}: ${v.say}`)
    .join("\n");
  const names = ctx.checkins?.length ? `\nTheir check-ins: ${ctx.checkins.slice(0, 40).join(", ")}.` : "";
  return `Someone wrote this to Dodo, their Discord assistant. Pick the one action it asks Dodo to do, or "none".${names}

Actions:
${menu}

Pick "none" unless the words clearly ask for one of these. Questions about things they saved, notes, and reminders are "none".

Message: ${JSON.stringify(text.slice(0, 300))}`;
}

/** Ask the AI which action the words want. Only used when the rules found nothing and the words sound like an order. */
export async function classifyIntent(brain: Brain, text: string, ctx: IntentContext = {}): Promise<CommandCall | null> {
  const reply = await brain.generate({ tier: "fast", input: intentPrompt(text, ctx), json: INTENT_SCHEMA });
  return callFromAi(parseJson<AiArgs>(reply), ctx);
}

export function callFromAi(a: Partial<AiArgs>, ctx: IntentContext = {}): CommandCall | null {
  const action = AI_ACTIONS[a.action ?? "none"];
  if (!action) return null;
  const args: AiArgs = {
    action: a.action ?? "none",
    day: (a.day ?? "").trim().toLowerCase(),
    when: a.when ?? "",
    what: a.what ? (checkinNamed(a.what, ctx) ?? "") : "",
    value: (a.value ?? "").trim().slice(0, 40),
    time: (a.time ?? "").replace(/\s+/g, "").slice(0, 10),
    days: Number(a.days ?? 0),
    minutes: Number(a.minutes ?? 0),
  };
  if (args.day && args.day !== "today" && args.day !== "yesterday" && !/^\d{1,2}[./]\d{1,2}([./]\d{2,4})?$/.test(args.day)) args.day = "";
  return action.call(args);
}

// ───────────────────────── the /dodo home panel ─────────────────────────

/** One tap each. `admin` ones show only for people who can manage channels. */
export const PANEL: { key: string; label: string; emoji: string; call: CommandCall; admin?: boolean }[] = [
  { key: "paper", label: "My paper", emoji: "🗞️", call: { command: "printout", sub: "now" } },
  { key: "day", label: "My day", emoji: "📅", call: { command: "timeline" } },
  { key: "food", label: "What I ate", emoji: "🍽️", call: { command: "macro" } },
  { key: "checkins", label: "Check-ins", emoji: "✅", call: { command: "checkin", sub: "list" } },
  { key: "recap", label: "My week", emoji: "📊", call: { command: "recap", sub: "now" } },
  { key: "screen", label: "Screen time", emoji: "📱", call: { command: "screentime", sub: "week", options: { days: 7 } } },
  { key: "games", label: "Game time", emoji: "🎮", call: { command: "games", sub: "week", options: { days: 7 } } },
  { key: "charts", label: "Charts", emoji: "📈", call: { command: "checkin", sub: "chart", options: { days: 30 } } },
  { key: "saves", label: "IG saves", emoji: "🔖", call: { command: "saves" } },
  { key: "birthdays", label: "Birthdays", emoji: "🎂", call: { command: "birthdays", sub: "list" } },
  { key: "calendar", label: "Calendar", emoji: "📆", call: { command: "calendar", sub: "week" } },
  { key: "systems", label: "Life systems", emoji: "🧭", call: { command: "checkin", group: "life", sub: "board" } },
  { key: "guide", label: "Guide", emoji: "🗺️", call: { command: "guide" } },
  { key: "help", label: "Help", emoji: "❓", call: { command: "help" } },
  { key: "status", label: "Status", emoji: "📦", call: { command: "status" } },
  { key: "export", label: "Export", emoji: "💾", call: { command: "export" } },
  { key: "tidy", label: "Tidy server", emoji: "🧹", call: { command: "server", group: "tidy", sub: "now" }, admin: true },
  { key: "organize", label: "Organize", emoji: "🏗️", call: { command: "server", sub: "plan" }, admin: true },
  { key: "welcome", label: "Welcome channel", emoji: "👋", call: { command: "server", sub: "welcome" }, admin: true },
  { key: "modes", label: "Channel modes", emoji: "🧠", call: { command: "server", sub: "modes" }, admin: true },
];

export const PANEL_TEXT = [
  "**🦤 Dodo**: tap anything below.",
  "Or just tell me in plain words, in a DM, in #ask, by @-ing me, or with `/dodo say:`:",
  "> print my paper · what did I eat yesterday · turn on screen time · log weight 178.6 at 7am · my game time this week · how was my week",
].join("\n");
