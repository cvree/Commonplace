// Authorized collection, part 1: which channels feed which part of the paper. Channels are resolved by a saved
// mapping first (channel IDs the person confirmed), then by normalized name and parentage. A thread inherits its
// parent's role, so "#quotes-to-quote › Gold" counts as quotes. Two channels both called "general" stay apart by
// ID and category. Names are only ever suggestions: Dodo reorganizes channels, so IDs are what's stored.

export type Role =
  | "today"
  | "ask"
  | "general"
  | "goals"
  | "skin"
  | "weight"
  | "vocab"
  | "quotes"
  | "videos"
  | "science"
  | "ai-school"
  | "media-emotions"
  | "relationship"
  | "people"
  | "gifts"
  | "tastes"
  | "certs"
  | "jobs"
  | "schools"
  | "ai-proj"
  | "physical-projects"
  | "recap"
  | "printout";

/** Sensitive sources: never sent to an outside service, never printed as text, used only for counts or prompts. */
export const SENSITIVE: Set<Role> = new Set(["skin", "weight", "relationship", "people", "gifts"]);

/** Name patterns per role, matched against a normalized name (emoji and punctuation removed, dashes kept). */
const PATTERNS: [Role, RegExp][] = [
  ["today", /^today$|^daily$|^today-?plan/],
  ["ask", /^ask$|^ask-?dodo$|^questions?$/],
  ["general", /^general$/],
  ["goals", /checklist-?goals|^goals?$|monthly-?goals|^checklist$/],
  ["skin", /skin-?track|^skin/],
  ["weight", /^weight/],
  ["vocab", /vocab|^words?$|word-?of-?the-?day|wotd/],
  ["quotes", /^quotes?(-to-quote)?$|^quotes?-|^advice$/],
  ["videos", /favou?rite-?yt|^yt-|youtube|favorite-?videos/],
  ["science", /science-?channels|^fun-?science|^science/],
  ["ai-school", /^ai-?school/],
  ["media-emotions", /emotions-?from-?media/],
  ["relationship", /relationship-?goals|^relationship/],
  ["people", /people-?track|^people$/],
  ["gifts", /^gifts?$|gift-?ideas/],
  ["tastes", /^tastes?$/],
  ["certs", /certs?-?or-?participation|^certs?$|certificates/],
  ["jobs", /^jobs?$|job-?hunt|internships?/],
  ["schools", /^schools?$|grad-?school/],
  ["ai-proj", /^ai-?proj/],
  ["physical-projects", /physical-?proj|^projects?-?physical|^diy$/],
  ["recap", /weekly-?recap/],
  ["printout", /daily-?printout|^printout/],
];

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function roleForName(name: string): Role | null {
  const n = normalizeName(name);
  for (const [role, re] of PATTERNS) if (re.test(n)) return role;
  // "Quote: …" and "Advice: …" threads anywhere count as quotes.
  if (/^(quote|advice)\b/i.test(name.trim())) return "quotes";
  return null;
}

export interface SourceChannel {
  id: string;
  name: string;
  parentId?: string | null;
  parentName?: string | null;
  categoryName?: string | null;
  isThread: boolean;
  archived?: boolean;
  /** Both checks happen at retrieval time: the recipient can open it AND the bot can read its history. */
  recipientCanView: boolean;
  botCanRead: boolean;
  /** Dodo's privacy mode for the channel: off channels are never read. */
  mode: "full" | "save" | "off";
  /** Members who can see it (for "is this private to the recipient?"). */
  audience?: number;
  /** Last time history for it was synced (ms), if known. */
  lastSync?: number | null;
}

export interface RoleMap {
  /** Confirmed role → channel IDs. Wins over name matching. */
  explicit: Partial<Record<Role, string[]>>;
  /** Channel IDs the person excluded from the paper. */
  excluded: string[];
  /** Roles the person turned off entirely. */
  offRoles: Role[];
}

export const EMPTY_MAP: RoleMap = { explicit: {}, excluded: [], offRoles: [] };

/**
 * Resolve every role to the channels that may feed it for this recipient. A channel the recipient can't open, the
 * bot can't read, that's switched off, or that the person excluded never appears, whatever its name.
 */
export function resolveRoles(channels: SourceChannel[], map: RoleMap = EMPTY_MAP): Map<Role, SourceChannel[]> {
  const byId = new Map(channels.map((c) => [c.id, c]));
  const allowed = (c: SourceChannel) => c.recipientCanView && c.botCanRead && c.mode !== "off" && !map.excluded.includes(c.id) && !(c.parentId && map.excluded.includes(c.parentId));
  const out = new Map<Role, SourceChannel[]>();
  const add = (r: Role, c: SourceChannel) => {
    if (map.offRoles.includes(r) || !allowed(c)) return;
    const list = out.get(r) ?? [];
    if (!list.some((x) => x.id === c.id)) list.push(c);
    out.set(r, list);
  };
  const explicitIds = new Set(Object.values(map.explicit).flat());
  for (const [role, ids] of Object.entries(map.explicit) as [Role, string[]][]) {
    for (const id of ids) {
      const c = byId.get(id);
      if (!c) continue;
      add(role, c);
      // Threads under an explicitly mapped channel inherit the role.
      for (const t of channels) if (t.isThread && t.parentId === id) add(role, t);
    }
  }
  for (const c of channels) {
    if (explicitIds.has(c.id)) continue;
    const own = roleForName(c.name);
    const parentRole = c.isThread && c.parentId ? (Object.entries(map.explicit).find(([, ids]) => ids?.includes(c.parentId!))?.[0] as Role | undefined) ?? roleForName(c.parentName ?? byId.get(c.parentId)?.name ?? "") : null;
    // A thread's own "Quote:" name wins; otherwise it inherits its parent's role.
    const role = own === "quotes" ? own : parentRole ?? own;
    if (!role) continue;
    // A role with an explicit mapping only takes name matches that live under the mapped channels.
    if (map.explicit[role]?.length && !(c.parentId && map.explicit[role]!.includes(c.parentId))) continue;
    add(role, c);
  }
  return out;
}

// ───────── source status (private view) ─────────

export interface SourceStatus {
  role: Role;
  label: string;
  channels: { id: string; label: string }[];
  records: number;
  lastSync: number | null;
  state: "ok" | "empty" | "missing" | "off";
  fix?: string;
}

const LABELS: Record<Role, string> = {
  today: "Plans (#today)",
  ask: "Questions (#ask)",
  general: "General chat (your own posts only)",
  goals: "Monthly goals",
  skin: "Skin log (prompt only, never printed)",
  weight: "Weight log (never printed)",
  vocab: "Vocabulary",
  quotes: "Quotes",
  videos: "Favorite videos",
  science: "Science channels",
  "ai-school": "AI school",
  "media-emotions": "Emotions from media",
  relationship: "Relationship (private, never printed)",
  people: "People (private, never printed)",
  gifts: "Gifts (surprises protected)",
  tastes: "Tastes",
  certs: "Certificates & participation",
  jobs: "Jobs",
  schools: "Schools",
  "ai-proj": "AI projects (interests only)",
  "physical-projects": "Physical projects (interests only)",
  recap: "Weekly recap (repetition check)",
  printout: "Past printouts (repetition check)",
};

const FIXES: Partial<Record<Role, string>> = {
  goals: "Post your month's goals in #checklist-goals (text or a photo), or use `/printout goals`.",
  vocab: "Save words in a channel named #vocab-words, or point the paper at one with `/printout map role:vocab`.",
  quotes: "Save full quotes (with who said them) in #quotes-to-quote or a \"Quote: …\" thread.",
  today: "Write plans with a time in #today (\"Mon 6pm dinner at Sol's\"), or connect Google Calendar.",
};

/**
 * One line per role for the private status view. Only channels the recipient can open are named; a role fed only
 * by channels they can't see shows a count, never a name.
 */
export function sourceStatus(channels: SourceChannel[], roles: Map<Role, SourceChannel[]>, counts: Map<string, number>, map: RoleMap): SourceStatus[] {
  return (Object.keys(LABELS) as Role[]).map((role) => {
    const list = roles.get(role) ?? [];
    const records = list.reduce((n, c) => n + (counts.get(c.id) ?? 0), 0);
    const lastSync = list.reduce<number | null>((m, c) => (c.lastSync && (!m || c.lastSync > m) ? c.lastSync : m), null);
    const state: SourceStatus["state"] = map.offRoles.includes(role) ? "off" : !list.length ? "missing" : records ? "ok" : "empty";
    return {
      role,
      label: LABELS[role],
      channels: list.filter((c) => c.recipientCanView).map((c) => ({ id: c.id, label: c.isThread && c.parentName ? `${c.parentName} › ${c.name}` : c.name })),
      records,
      lastSync,
      state,
      fix: state === "ok" || state === "off" ? undefined : FIXES[role],
    };
  });
}

/** Discord snowflake → ms. Used to show "last synced" from the last backfilled message id. */
export function snowflakeTime(id: string | null | undefined): number | null {
  if (!id || !/^\d{15,22}$/.test(id)) return null;
  return Number((BigInt(id) >> 22n) + 1420070400000n);
}
