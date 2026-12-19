import {
  ChannelType,
  OverwriteType,
  PermissionFlagsBits,
  type CategoryChannel,
  type Guild,
  type GuildBasedChannel,
  type GuildChannel,
  type OverwriteResolvable,
} from "discord.js";
import {
  AREAS,
  COLLECTIONS,
  HQ_CHANNELS,
  area as areaOf,
  collection as collectionOf,
  collectionForChannel,
  isInboxLike,
  type AreaKey,
} from "./collections.js";
import type { ChannelMode } from "./db.js";
import type { Brain } from "./brain/brain.js";
import { parseJson } from "./brain/brain.js";

/**
 * The gardener: sorts every channel into a life area, sends quiet ones to an Archive category,
 * fills empty areas, and tidies names. It only ever proposes; nothing changes until someone approves.
 * Nothing is deleted except categories left empty, and who can see each channel never changes.
 */

const DAY = 86_400_000;
export const ARCHIVE = "🗄️ Archive";

export interface GChannel {
  id: string;
  name: string;
  kind: "text" | "forum" | "voice" | "other";
  parentId: string | null;
  position: number;
  createdAt: number;
  /** Last message or post, from Discord itself. */
  lastActivity: number | null;
  mode: ChannelMode | null;
  /** Set when exactly one person (plus the bot) can see the channel. */
  privateTo: string | null;
  /** The server's rules or system channel: never moved. */
  pinned?: boolean;
}

export interface GCategory {
  id: string;
  name: string;
  position: number;
}

export interface Member {
  id: string;
  name: string;
}

/** A section is a life area, a person's private category, an extra category a feature kit made (like 🎮 Games), or the archive. */
export type Section = AreaKey | `private:${string}` | `extra:${string}` | "archive";

/** Categories that aren't life areas but that feature kits build. The gardener leaves their channels where they are. */
export const EXTRA_CATEGORIES: Record<string, string> = { games: "🎮 Games" };

export interface Placement {
  channelId: string;
  name: string;
  section: Section;
  collection: string | null;
  ownerId: string | null;
}

export interface GardenPlan {
  /** Every text channel's new home, including ones that don't move. */
  placements: Placement[];
  moves: { channelId: string; name: string; from: string | null; to: Section; why: "sort" | "revive" }[];
  renames: { channelId: string; from: string; to: string }[];
  creates: { name: string; section: Section; collection: string | null; mode: ChannelMode; topic: string }[];
  /** `section` is where it would go if you'd rather not archive. */
  archives: { channelId: string; name: string; from: string | null; section: Section; quietDays: number | null }[];
  unsure: { channelId: string; name: string }[];
  removeCategories: { id: string; name: string }[];
  /** Section order, top to bottom. */
  order: Section[];
  /** false: leave category and channel order as they are. */
  reorder?: boolean;
  /** Categories you made that already hold one life area: they become that area's home, name and all. */
  adopted?: Partial<Record<string, { id: string; name: string }>>;
  /** Categories you made around something else (community, a game, a club): left exactly as they are. */
  kept?: { id: string; name: string }[];
}

/** A section's category name in this plan: yours if it was adopted, otherwise Dodo's. */
export function planCategoryName(p: Pick<GardenPlan, "adopted">, section: Section, members: Member[]): string {
  return p.adopted?.[section]?.name ?? sectionCategoryName(section, members);
}

/**
 * How the planner treats each category you made (not one of Dodo's), from where its channels would go:
 * - most of them (60%+) belong to one life area → adopt it as that area's home (unless that area has a category already);
 * - fewer than half belong anywhere (a community, a game, a club) → keep it exactly as it is;
 * - otherwise → its channels are sorted like any other.
 */
export function judgeCategories(
  channels: GChannel[],
  categories: GCategory[],
  members: Member[],
  guesses?: Map<string, string>,
): { adopted: Map<string, AreaKey>; kept: Set<string> } {
  const adopted = new Map<string, AreaKey>();
  const kept = new Set<string>();
  const taken = new Set<string>(categories.map((c) => sectionOfCategory(c.name, members)).filter((x): x is Section => Boolean(x)));
  // A catch-all ("Other", "Text Channels") isn't a choice anyone made about what goes together: sort it as usual.
  const generic = /^(other|others|misc|miscellaneous|text ?channels?|channels|general|random|stuff|extra|extras|new|uncategori[sz]ed)$/;
  const mine = categories
    .filter((c) => !sectionOfCategory(c.name, members) && !generic.test(c.name.toLowerCase().replace(/[^a-z ]/g, "").trim()))
    .sort((a, b) => a.position - b.position);
  for (const cat of mine) {
    const kids = channels.filter((c) => c.parentId === cat.id && (c.kind === "text" || c.kind === "forum") && !c.pinned && !c.privateTo);
    if (kids.length < 2) continue;
    const areas = kids.map((c) => placeChannel(c, cat.name, guesses?.get(c.id)).section);
    const placed = areas.filter(Boolean).length;
    const counts = new Map<AreaKey, number>();
    for (const a of areas) if (a) counts.set(a, (counts.get(a) ?? 0) + 1);
    const [top, n] = [...counts.entries()].sort((x, y) => y[1] - x[1])[0] ?? [null, 0];
    if (top && n / kids.length >= 0.6 && !taken.has(top)) {
      adopted.set(cat.id, top);
      taken.add(top);
    } else if (placed / kids.length < 0.5) {
      kept.add(cat.id);
    }
  }
  return { adopted, kept };
}

export interface GardenOptions {
  now?: number;
  /** Days without a message before a channel counts as quiet. */
  quietDays?: number;
  /** AI guesses for channels the name rules couldn't place (channel id → collection key). */
  guesses?: Map<string, string>;
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function sectionCategoryName(section: Section, members: Member[]): string {
  if (section === "archive") return ARCHIVE;
  if (section.startsWith("extra:")) return EXTRA_CATEGORIES[section.slice(6)] ?? section.slice(6);
  if (section.startsWith("private:")) {
    const m = members.find((x) => x.id === section.slice(8));
    return `🔒 ${m?.name ?? "Private"}`;
  }
  return areaOf(section)!.category;
}

/** Which section an existing category already is, if any. */
export function sectionOfCategory(name: string, members: Member[]): Section | null {
  const n = letters(name);
  if (n === letters(ARCHIVE)) return "archive";
  for (const [k, v] of Object.entries(EXTRA_CATEGORIES)) if (letters(v) === n) return `extra:${k}`;
  for (const a of AREAS) if (letters(a.category) === n) return a.key;
  for (const m of members) if (n === letters(`🔒 ${m.name}`)) return `private:${m.id}`;
  return null;
}

function firstName(name: string): string {
  return (name.toLowerCase().match(/[a-z]+/)?.[0] ?? "").trim();
}

/** Whose channel this is, from a member's first name in the channel or category name. */
export function ownerOf(channelName: string, categoryName: string | null, members: Member[]): Member | null {
  const words = new Set(`${channelName} ${categoryName ?? ""}`.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const hits = members.filter((m) => firstName(m.name).length >= 3 && words.has(firstName(m.name)));
  return hits.length === 1 ? hits[0]! : null;
}

/** Best guess at a channel's collection: its own name, then its category's name, then the AI's guess. */
export function placeChannel(ch: GChannel, categoryName: string | null, guess?: string): { section: AreaKey | null; collection: string | null } {
  const n = ch.name.toLowerCase();
  if (HQ_CHANNELS.includes(n) || isInboxLike(n)) return { section: "hq", collection: collectionForChannel(n) };
  const coll = collectionForChannel(ch.name) ?? (categoryName ? collectionForChannel(categoryName) : null) ?? (guess && collectionOf(guess) ? guess : null);
  return coll ? { section: collectionOf(coll)!.area, collection: coll } : { section: null, collection: null };
}

export function planGarden(channels: GChannel[], categories: GCategory[], members: Member[], opts: GardenOptions = {}): GardenPlan {
  const now = opts.now ?? Date.now();
  const quietMs = (opts.quietDays ?? 60) * DAY;
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const catSection = new Map<string, Section | null>(categories.map((c) => [c.id, sectionOfCategory(c.name, members)]));
  // Respect the categories people made: adopt the ones that already are a life area, keep the ones about something else.
  const judged = judgeCategories(channels, categories, members, opts.guesses);
  for (const [id, a] of judged.adopted) catSection.set(id, a);

  const plan: GardenPlan = { placements: [], moves: [], renames: [], creates: [], archives: [], unsure: [], removeCategories: [], order: [] };
  plan.adopted = Object.fromEntries([...judged.adopted].map(([id, a]) => [a, { id, name: catName.get(id)! }]));
  plan.kept = [...judged.kept].map((id) => ({ id, name: catName.get(id)! }));
  const inExtra = (c: GChannel) => !!c.parentId && ((catSection.get(c.parentId) ?? "").startsWith("extra:") || judged.kept.has(c.parentId));
  const movable = channels.filter((c) => (c.kind === "text" || c.kind === "forum") && !c.pinned && !inExtra(c));

  // 1. Place every channel.
  for (const ch of movable) {
    const parentName = ch.parentId ? (catName.get(ch.parentId) ?? null) : null;
    const current = ch.parentId ? (catSection.get(ch.parentId) ?? null) : null;
    const owner = ownerOf(ch.name, parentName, members);
    let section: Section | null;
    let coll: string | null = null;
    if (ch.privateTo) {
      section = `private:${ch.privateTo}`;
      coll = collectionForChannel(ch.name);
    } else {
      const p = placeChannel(ch, current === "archive" ? null : parentName, opts.guesses?.get(ch.id));
      section = p.section;
      coll = p.collection;
    }

    if (current === "archive") {
      const recent = ch.lastActivity !== null && now - ch.lastActivity < 14 * DAY;
      if (!recent || !section) {
        plan.placements.push({ channelId: ch.id, name: ch.name, section: "archive", collection: coll, ownerId: owner?.id ?? null });
        continue;
      }
      plan.moves.push({ channelId: ch.id, name: ch.name, from: parentName, to: section, why: "revive" });
    } else if (!section) {
      plan.unsure.push({ channelId: ch.id, name: ch.name });
      continue;
    } else if (current !== section) {
      plan.moves.push({ channelId: ch.id, name: ch.name, from: parentName, to: section, why: "sort" });
    }
    plan.placements.push({ channelId: ch.id, name: ch.name, section, collection: coll, ownerId: owner?.id ?? ch.privateTo ?? null });
  }

  // 2. Quiet channels go to the archive, as long as their area keeps at least one channel.
  const byId = new Map(channels.map((c) => [c.id, c]));
  const live = () => plan.placements.filter((p) => p.section !== "archive");
  const sections = [...new Set(live().map((p) => p.section))];
  for (const section of sections) {
    if (section.startsWith("private:")) continue;
    const here = live().filter((p) => p.section === section);
    const quiet = here
      .map((p) => ({ p, ch: byId.get(p.channelId)! }))
      .filter(({ ch, p }) => {
        if (section === "hq" && HQ_CHANNELS.includes(p.name)) return false;
        if (now - ch.createdAt < 14 * DAY) return false; // too new to judge
        return ch.lastActivity === null || now - ch.lastActivity > quietMs;
      })
      .sort((a, b) => (a.ch.lastActivity ?? 0) - (b.ch.lastActivity ?? 0));
    let remaining = here.length;
    for (const { p, ch } of quiet) {
      if (remaining <= 1) break;
      remaining--;
      const from = ch.parentId ? (catName.get(ch.parentId) ?? null) : null;
      plan.archives.push({ channelId: p.channelId, name: p.name, from, section: p.section, quietDays: ch.lastActivity === null ? null : Math.floor((now - ch.lastActivity) / DAY) });
      p.section = "archive";
      plan.moves = plan.moves.filter((m) => m.channelId !== p.channelId);
    }
  }

  // 3. Two channels with the same name in one area get their owner's name added.
  for (const section of new Set(plan.placements.map((p) => p.section))) {
    const here = plan.placements.filter((p) => p.section === section);
    const byName = new Map<string, Placement[]>();
    for (const p of here) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
    for (const [name, same] of byName) {
      if (same.length < 2) continue;
      for (const p of same) {
        const owner = members.find((m) => m.id === p.ownerId);
        const slug = owner ? firstName(owner.name) : "";
        if (!slug || name.split("-").includes(slug)) continue;
        const to = `${name}-${slug}`.slice(0, 100);
        plan.renames.push({ channelId: p.channelId, from: name, to });
        p.name = to;
      }
    }
    // Still the same name (nobody's channel)? The first keeps it; the others get their old category's name, or a number.
    const seen = new Set<string>();
    const taken = new Set([...channels.map((c) => c.name), ...plan.placements.map((p) => p.name)]);
    for (const p of here.sort((a, b) => (byId.get(a.channelId)?.position ?? 0) - (byId.get(b.channelId)?.position ?? 0))) {
      if (!seen.has(p.name)) {
        seen.add(p.name);
        continue;
      }
      const ch = byId.get(p.channelId)!;
      const cat = ch.parentId ? letters(catName.get(ch.parentId) ?? "") : "";
      let to = cat && !p.name.split("-").includes(cat) ? `${p.name}-${cat}`.slice(0, 100) : "";
      for (let n = 2; !to || taken.has(to); n++) to = `${p.name}-${n}`;
      const prior = plan.renames.find((x) => x.channelId === p.channelId);
      if (prior) prior.to = to;
      else plan.renames.push({ channelId: p.channelId, from: p.name, to });
      taken.add(to);
      p.name = to;
      seen.add(to);
    }
  }

  // 4. Every life area gets at least one channel, and HQ gets the bot's own channels.
  const has = (section: Section) => live().some((p) => p.section === section) || plan.creates.some((c) => c.section === section);
  const named = (n: string) => channels.some((c) => c.name.toLowerCase() === n);
  if (!live().some((p) => p.section === "hq" && isInboxLike(p.name))) {
    plan.creates.push({ name: "inbox", section: "hq", collection: null, mode: "full", topic: "Drop anything here. I'll sort it." });
  }
  if (!named("today")) plan.creates.push({ name: "today", section: "hq", collection: null, mode: "full", topic: "Your daily check-ins, reminders and the Sunday review." });
  if (!named("ask")) plan.creates.push({ name: "ask", section: "hq", collection: null, mode: "full", topic: "Ask me anything about what you've saved." });
  for (const a of AREAS) {
    if (a.key === "hq" || has(a.key)) continue;
    plan.creates.push({ name: a.starter.name, section: a.key, collection: a.starter.collection, mode: "full", topic: a.starter.topic });
  }
  for (const m of members) {
    const section: Section = `private:${m.id}`;
    if (has(section)) continue;
    const slug = firstName(m.name) || "me";
    if (named(`${slug}-journal`)) continue; // they have one already, just not private to them alone
    plan.creates.push({ name: `${slug}-journal`, section, collection: "journal", mode: "save", topic: `Only ${m.name} and the bot can see this. Saved, never sent to the AI.` });
  }

  // 5. Categories left with nothing in them are removed.
  const staying = new Set(
    channels.filter((c) => !movable.includes(c) || plan.unsure.some((u) => u.channelId === c.id)).map((c) => c.parentId),
  );
  for (const p of plan.placements) {
    const ch = byId.get(p.channelId)!;
    const moved = plan.moves.some((m) => m.channelId === p.channelId) || plan.archives.some((a) => a.channelId === p.channelId);
    if (!moved) staying.add(ch.parentId);
  }
  const used = new Set<Section>([...plan.placements.map((p) => p.section), ...plan.creates.map((c) => c.section)]);
  for (const cat of categories) {
    const s = catSection.get(cat.id);
    if (staying.has(cat.id) || judged.kept.has(cat.id) || (s && used.has(s))) continue;
    plan.removeCategories.push({ id: cat.id, name: cat.name });
  }

  plan.order = [
    ...AREAS.map((a) => a.key).filter((k) => used.has(k)),
    ...members.map((m) => `private:${m.id}` as Section).filter((k) => used.has(k)),
    ...(used.has("archive") ? (["archive"] as Section[]) : []),
  ];
  return plan;
}

export function planIsEmpty(p: GardenPlan): boolean {
  return !p.moves.length && !p.renames.length && !p.creates.length && !p.archives.length && !p.removeCategories.length;
}

/** A one-line count of what a plan would do, for the monthly nudge. */
export function planSummary(p: GardenPlan): string {
  const parts = [
    p.moves.filter((m) => m.why === "sort").length && `${p.moves.filter((m) => m.why === "sort").length} to sort into areas`,
    p.moves.filter((m) => m.why === "revive").length && `${p.moves.filter((m) => m.why === "revive").length} back from the archive`,
    p.archives.length && `${p.archives.length} quiet to archive`,
    p.creates.length && `${p.creates.length} to add`,
    p.renames.length && `${p.renames.length} to rename`,
  ].filter(Boolean);
  return parts.join(", ");
}

/** The preview people approve. Fits in one Discord message. */
export function renderGarden(p: GardenPlan, members: Member[], channelNames: Map<string, string>): string {
  if (planIsEmpty(p)) return "🌿 The server is already in good shape. Nothing to change.";
  const lines = [
    "🌱 **Here's how I'd organize the server.**",
    "Nothing gets deleted. Who can see each channel stays exactly the same. One tap undoes it.",
    "",
  ];
  const renamed = new Map(p.renames.map((r) => [r.channelId, r.to]));
  for (const section of p.order) {
    if (section === "archive") continue;
    const items: string[] = [];
    for (const pl of p.placements.filter((x) => x.section === section)) {
      const old = channelNames.get(pl.channelId) ?? pl.name;
      const move = p.moves.find((m) => m.channelId === pl.channelId);
      const mark = move?.why === "revive" ? " ♻️" : move ? " ↪" : "";
      items.push(renamed.has(pl.channelId) ? `#${old} → #${renamed.get(pl.channelId)}${mark}` : `#${old}${mark}`);
    }
    for (const c of p.creates.filter((x) => x.section === section)) items.push(`➕#${c.name}${c.mode === "save" ? " 🔐" : ""}`);
    if (items.length) lines.push(`**${planCategoryName(p, section, members)}**${p.adopted?.[section] ? " (yours)" : ""}: ${items.join(", ")}`);
  }
  if (p.archives.length) {
    lines.push(
      "",
      `**${ARCHIVE}** (quiet, still there if you need them): ${p.archives
        .map((a) => `#${channelNames.get(a.channelId) ?? a.name}${a.quietDays === null ? " (empty)" : ` (${a.quietDays}d)`}`)
        .join(", ")}`,
    );
  }
  if (p.kept?.length) lines.push(`**Keeping your categories as they are**: ${p.kept.map((c) => c.name).join(", ")}`);
  if (p.unsure.length) lines.push(`**Leaving where they are** (not sure where they go): ${p.unsure.map((u) => `#${u.name}`).join(", ")}`);
  if (p.removeCategories.length) lines.push(`**Empty categories to remove**: ${p.removeCategories.map((c) => c.name).join(", ")}`);
  lines.push("", "↪ moves · ♻️ back from the archive · ➕ new · 🔐 private and never sent to the AI");
  const text = lines.join("\n");
  return text.length <= 1990 ? text : `${text.slice(0, 1970)}\n…`;
}

// ───────────────────────── AI help for channels the rules can't place ─────────────────────────

export const GUESS_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, collection: { type: "string", enum: [...COLLECTIONS.map((c) => c.key), "unknown"] } },
        required: ["id", "collection"],
      },
    },
  },
  required: ["items"],
};

/** Ask the AI where unplaced channels belong. Only channel and category names are sent, never messages. */
export async function guessCollections(brain: Brain, unplaced: { id: string; name: string; category: string | null }[]): Promise<Map<string, string>> {
  if (unplaced.length === 0) return new Map();
  const buckets = COLLECTIONS.map((c) => `- ${c.key}: ${c.hint}`).join("\n");
  const list = unplaced.map((u) => JSON.stringify({ id: u.id, channel: u.name, category: u.category ?? undefined })).join("\n");
  const text = await brain.generate({
    tier: "fast",
    background: true,
    input: `Each line is a Discord channel in a personal life-organizing server. Pick the bucket each channel most likely holds, or "unknown" if you can't tell from the name.\n\nBuckets:\n${buckets}\n\nChannels:\n${list}`,
    json: GUESS_SCHEMA,
  });
  const { items } = parseJson<{ items: { id: string; collection: string }[] }>(text);
  return new Map(items.filter((i) => collectionOf(i.collection)).map((i) => [i.id, i.collection]));
}

// ───────────────────────── reading the live server ─────────────────────────

/** Snowflake ids carry their creation time. */
export function snowflakeTime(id: string | null | undefined): number | null {
  if (!id) return null;
  try {
    return Number((BigInt(id) >> 22n) + 1420070400000n);
  } catch {
    return null;
  }
}

function kindOf(ch: GuildBasedChannel): GChannel["kind"] {
  if (ch.type === ChannelType.GuildText || ch.type === ChannelType.GuildAnnouncement) return "text";
  if (ch.type === ChannelType.GuildForum || ch.type === ChannelType.GuildMedia) return "forum";
  if (ch.type === ChannelType.GuildVoice || ch.type === ChannelType.GuildStageVoice) return "voice";
  return "other";
}

/** The server as the planner sees it. */
export async function readServer(guild: Guild, modes: Map<string, ChannelMode>): Promise<{ channels: GChannel[]; categories: GCategory[]; members: Member[] }> {
  const all = await guild.channels.fetch();
  const threads = await guild.channels.fetchActiveThreads().catch(() => null);
  const members = [...guild.members.cache.values()].filter((m) => !m.user.bot);
  const categories: GCategory[] = [];
  const channels: GChannel[] = [];
  for (const ch of all.values()) {
    if (!ch) continue;
    if (ch.type === ChannelType.GuildCategory) {
      categories.push({ id: ch.id, name: ch.name, position: ch.position });
      continue;
    }
    let last = "lastMessageId" in ch ? snowflakeTime(ch.lastMessageId as string | null) : null;
    const seen = (t: number | null) => {
      if (t && (!last || t > last)) last = t;
    };
    for (const t of threads?.threads.values() ?? []) if (t.parentId === ch.id) seen(snowflakeTime(t.lastMessageId) ?? snowflakeTime(t.id));
    if (ch.type === ChannelType.GuildForum || ch.type === ChannelType.GuildMedia) {
      // Forum posts close themselves after a few quiet days, so look at the recently closed ones too.
      const closed = await ch.threads.fetchArchived({ limit: 5 }).catch(() => null);
      for (const t of closed?.threads.values() ?? []) seen(snowflakeTime(t.lastMessageId) ?? t.archiveTimestamp ?? snowflakeTime(t.id));
    }
    const viewers = members.filter((m) => ch.permissionsFor(m)?.has(PermissionFlagsBits.ViewChannel));
    // Admins see every channel, so a channel closed to everyone that one other person can see is still theirs.
    const closed = ch.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel) === false;
    const regular = viewers.filter((m) => !m.permissions.has(PermissionFlagsBits.Administrator));
    channels.push({
      id: ch.id,
      name: ch.name,
      kind: kindOf(ch),
      parentId: ch.parentId,
      position: ch.position,
      createdAt: ch.createdTimestamp,
      lastActivity: last,
      mode: modes.get(ch.id) ?? null,
      privateTo: members.length < 2 ? null : viewers.length === 1 ? viewers[0]!.id : closed && regular.length === 1 ? regular[0]!.id : null,
      pinned: ch.id === guild.rulesChannelId || ch.id === guild.publicUpdatesChannelId,
    });
  }
  return { channels, categories, members: members.map((m) => ({ id: m.id, name: m.displayName })) };
}

// ───────────────────────── applying and undoing ─────────────────────────

interface SavedOverwrite {
  id: string;
  type: number;
  allow: string;
  deny: string;
}

interface SavedChannel {
  id: string;
  name: string;
  parentId: string | null;
  position: number;
  overwrites: SavedOverwrite[];
}

export interface Snapshot {
  categories: SavedChannel[];
  channels: SavedChannel[];
  created: { categories: string[]; channels: string[] };
  /** Channel topics before the change (the optimizer fills empty ones). */
  topics?: Record<string, string | null>;
  /** Messages the bot posted (guides, intros), removed on undo. */
  posts?: { channelId: string; messageId: string }[];
}

function saveOverwrites(ch: GuildChannel): SavedOverwrite[] {
  return [...ch.permissionOverwrites.cache.values()]
    .map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield.toString(), deny: o.deny.bitfield.toString() }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function restoreOverwrites(list: SavedOverwrite[]): OverwriteResolvable[] {
  return list.map((o) => ({ id: o.id, type: o.type as OverwriteType, allow: BigInt(o.allow), deny: BigInt(o.deny) }));
}

export function takeSnapshot(guild: Guild): Snapshot {
  const categories: SavedChannel[] = [];
  const channels: SavedChannel[] = [];
  const topics: Record<string, string | null> = {};
  for (const ch of guild.channels.cache.values()) {
    if (ch.isThread()) continue;
    const saved = { id: ch.id, name: ch.name, parentId: ch.parentId, position: ch.position, overwrites: saveOverwrites(ch) };
    (ch.type === ChannelType.GuildCategory ? categories : channels).push(saved);
    if ("topic" in ch) topics[ch.id] = (ch.topic as string | null) ?? null;
  }
  return { categories, channels, created: { categories: [], channels: [] }, topics, posts: [] };
}

/** Move a channel without touching who can see it. */
export async function moveKeepingAccess(ch: GuildChannel, parentId: string | null): Promise<void> {
  const before = saveOverwrites(ch);
  await ch.setParent(parentId, { lockPermissions: false, reason: "Dodo gardener" });
  if (JSON.stringify(saveOverwrites(ch)) !== JSON.stringify(before)) {
    await ch.permissionOverwrites.set(restoreOverwrites(before), "Dodo gardener: keep access the same");
  }
}

export interface ApplyResult {
  snapshot: Snapshot;
  created: { id: string; name: string; mode: ChannelMode; collection: string | null; section: Section }[];
  moved: number;
  archived: number;
  errors: string[];
}

/** Carry out a plan. Take (and save) a snapshot first so it can be undone; new channels are added to it as they're made. */
export async function applyGarden(
  guild: Guild,
  plan: GardenPlan,
  members: Member[],
  opts: { archive: boolean; rank?: (id: string, name: string) => number },
  snapshot: Snapshot,
): Promise<ApplyResult> {
  await guild.channels.fetch();
  const result: ApplyResult = { snapshot, created: [], moved: 0, archived: 0, errors: [] };
  const me = guild.members.me!;
  const catFor = new Map<Section, string>();

  const existingCats = new Set(guild.channels.cache.filter((c) => c.type === ChannelType.GuildCategory).map((c) => c.id));
  const ensureCategory = async (section: Section): Promise<string> => {
    const known = catFor.get(section);
    if (known) return known;
    const yours = plan.adopted?.[section];
    if (yours && guild.channels.cache.has(yours.id)) {
      catFor.set(section, yours.id);
      return yours.id;
    }
    const name = sectionCategoryName(section, members);
    let cat = guild.channels.cache.find((c): c is CategoryChannel => c.type === ChannelType.GuildCategory && letters(c.name) === letters(name));
    if (!cat) {
      const owner = section.startsWith("private:") ? section.slice(8) : null;
      cat = await guild.channels.create({
        name,
        type: ChannelType.GuildCategory,
        reason: "Dodo gardener",
        permissionOverwrites: owner
          ? [
              { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
              { id: owner, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
              { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
            ]
          : undefined,
      });
      snapshot.created.categories.push(cat.id);
    }
    catFor.set(section, cat.id);
    return cat.id;
  };

  const step = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      result.errors.push(`${what}: ${(err as Error).message}`);
    }
  };

  for (const m of plan.moves) {
    await step(`move #${m.name}`, async () => {
      const ch = guild.channels.cache.get(m.channelId) as GuildChannel | undefined;
      if (!ch) return;
      await moveKeepingAccess(ch, await ensureCategory(m.to));
      result.moved++;
    });
  }
  for (const r of plan.renames) {
    await step(`rename #${r.from}`, async () => {
      const ch = guild.channels.cache.get(r.channelId) as GuildChannel | undefined;
      await ch?.setName(r.to, "Dodo gardener");
    });
  }
  for (const c of plan.creates) {
    await step(`create #${c.name}`, async () => {
      const parent = await ensureCategory(c.section);
      const ch = await guild.channels.create({ name: c.name, type: ChannelType.GuildText, parent, topic: c.topic, reason: "Dodo gardener" });
      if (c.section.startsWith("private:")) await ch.lockPermissions(); // match the private category exactly
      snapshot.created.channels.push(ch.id);
      result.created.push({ id: ch.id, name: ch.name, mode: c.mode, collection: c.collection, section: c.section });
    });
  }
  for (const a of plan.archives) {
    // Not archiving? Then the quiet channel still gets sorted into its area.
    await step(`${opts.archive ? "archive" : "move"} #${a.name}`, async () => {
      const ch = guild.channels.cache.get(a.channelId) as GuildChannel | undefined;
      if (!ch) return;
      await moveKeepingAccess(ch, await ensureCategory(opts.archive ? "archive" : a.section));
      if (opts.archive) result.archived++;
      else result.moved++;
    });
  }
  for (const cat of plan.removeCategories) {
    await step(`remove ${cat.name}`, async () => {
      const ch = guild.channels.cache.get(cat.id);
      const children = guild.channels.cache.filter((c) => c.parentId === cat.id);
      if (ch && children.size === 0) await ch.delete("Dodo gardener: empty");
    });
  }

  // Put the areas in order, and channels within each area in a sensible order.
  if (plan.reorder === false) return result;
  await step("order categories", async () => {
    const order = plan.order.filter((s) => s !== "archive" || opts.archive);
    const ids = await Promise.all(order.map((s) => ensureCategory(s)));
    const archiveId = catFor.get("archive");
    const pos = (id: string) => (guild.channels.cache.get(id) as CategoryChannel | undefined)?.position ?? 0;
    const cats = guild.channels.cache.filter((c) => c.type === ChannelType.GuildCategory && c.id !== archiveId).map((c) => c.id);
    let all: string[];
    if (opts.rank) {
      // /optimize: busiest areas on top, everything else after in the order it was.
      const others = cats.filter((id) => !ids.includes(id)).sort((a, b) => pos(a) - pos(b));
      all = [...ids.filter((id) => id !== archiveId), ...others];
    } else {
      // Keep the order people chose. New area categories slot in after the last area that was already there.
      const fresh = ids.filter((id) => id !== archiveId && !existingCats.has(id));
      const kept = cats.filter((id) => !fresh.includes(id)).sort((a, b) => pos(a) - pos(b));
      const lastArea = Math.max(-1, ...kept.map((id, n) => (ids.includes(id) ? n : -1)));
      all = [...kept.slice(0, lastArea + 1), ...fresh, ...kept.slice(lastArea + 1)];
    }
    if (archiveId) all.push(archiveId);
    await guild.channels.setPositions(all.map((id, position) => ({ channel: id, position })));
  });
  await step("order channels", async () => {
    const byLife = (id: string, name: string) => {
      const p = plan.placements.find((x) => x.channelId === id);
      const coll = p?.collection ?? result.created.find((c) => c.id === id)?.collection ?? null;
      if (isInboxLike(name)) return -3;
      if (name === "today") return -2;
      if (name === "ask") return -1;
      const i = COLLECTIONS.findIndex((c) => c.key === coll);
      return i === -1 ? 99 : i;
    };
    const rank = opts.rank ?? byLife;
    const arrived = new Set([...plan.moves.map((m) => m.channelId), ...plan.archives.map((a) => a.channelId), ...result.created.map((c) => c.id)]);
    const positions: { channel: string; position: number }[] = [];
    for (const id of catFor.values()) {
      const kids = [...guild.channels.cache.filter((c) => c.parentId === id).values()] as GuildChannel[];
      const byRank = (a: GuildChannel, b: GuildChannel) => rank(a.id, a.name) - rank(b.id, b.name) || a.name.localeCompare(b.name);
      // Channels that were already here keep the order people gave them. New arrivals go underneath,
      // except the inbox, #today and #ask, which go on top when they're new.
      const stayed = kids.filter((c) => !arrived.has(c.id)).sort((a, b) => a.position - b.position);
      const incoming = kids.filter((c) => arrived.has(c.id)).sort(byRank);
      const top = incoming.filter((c) => byLife(c.id, c.name) < 0);
      const ordered = [...top, ...stayed, ...incoming.filter((c) => !top.includes(c))];
      ordered.forEach((c, i) => positions.push({ channel: c.id, position: i }));
    }
    if (positions.length) await guild.channels.setPositions(positions);
  });
  return result;
}

/** Put the server back the way the snapshot saw it. New channels nobody used are removed; used ones are kept. */
export async function undoGarden(guild: Guild, snap: Snapshot, isUnused: (channelId: string) => boolean): Promise<string[]> {
  await guild.channels.fetch();
  const errors: string[] = [];
  const step = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (err) {
      errors.push(`${what}: ${(err as Error).message}`);
    }
  };
  // Categories that were removed come back with their old access.
  const catId = new Map<string, string>();
  for (const c of snap.categories) {
    if (guild.channels.cache.has(c.id)) {
      catId.set(c.id, c.id);
      continue;
    }
    await step(`restore ${c.name}`, async () => {
      const made = await guild.channels.create({ name: c.name, type: ChannelType.GuildCategory, permissionOverwrites: restoreOverwrites(c.overwrites), reason: "Dodo undo" });
      catId.set(c.id, made.id);
    });
  }
  for (const c of snap.channels) {
    const ch = guild.channels.cache.get(c.id) as GuildChannel | undefined;
    if (!ch) continue;
    const parent = c.parentId ? (catId.get(c.parentId) ?? null) : null;
    await step(`restore #${c.name}`, async () => {
      if (ch.parentId !== parent) await moveKeepingAccess(ch, parent);
      if (ch.name !== c.name) await ch.setName(c.name, "Dodo undo");
      if (JSON.stringify(saveOverwrites(ch)) !== JSON.stringify(c.overwrites)) await ch.permissionOverwrites.set(restoreOverwrites(c.overwrites));
    });
  }
  for (const post of snap.posts ?? []) {
    const ch = guild.channels.cache.get(post.channelId);
    if (!ch?.isTextBased()) continue;
    await step("remove a guide post", async () => {
      await ch.messages.delete(post.messageId).catch(() => undefined);
    });
  }
  for (const [id, topic] of Object.entries(snap.topics ?? {})) {
    const ch = guild.channels.cache.get(id);
    if (!ch || !("setTopic" in ch) || !("topic" in ch) || (ch.topic ?? null) === topic) continue;
    await step(`restore the topic of #${ch.name}`, async () => {
      await (ch as GuildChannel & { setTopic(t: string | null, reason?: string): Promise<unknown> }).setTopic(topic, "Dodo undo");
    });
  }
  for (const id of snap.created.channels) {
    const ch = guild.channels.cache.get(id);
    if (!ch) continue;
    await step(`remove #${ch.name}`, async () => {
      if (isUnused(id)) await ch.delete("Dodo undo");
    });
  }
  for (const id of snap.created.categories) {
    const cat = guild.channels.cache.get(id);
    if (!cat) continue;
    await step(`remove ${cat.name}`, async () => {
      if (guild.channels.cache.filter((c) => c.parentId === id).size === 0) await cat.delete("Dodo undo");
    });
  }
  await step("order", async () => {
    const positions = [...snap.categories, ...snap.channels]
      .map((c) => ({ channel: catId.get(c.id) ?? c.id, position: c.position }))
      .filter((p) => guild.channels.cache.has(p.channel));
    await guild.channels.setPositions(positions);
  });
  return errors;
}
