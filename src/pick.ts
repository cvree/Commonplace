import { AREA_KEYS, area as areaOf } from "./collections.js";
import { sectionCategoryName, type GardenPlan, type Member, type Section } from "./garden.js";

/**
 * Doing only part of a tidy-up: pick which kinds of change to make and which areas they touch.
 * The picks ride along in the preview's button and menu ids, so they survive a restart and need no storage.
 */

export const PARTS = ["sort", "archive", "create", "rename", "cleanup", "order", "topics", "guide"] as const;
export type Part = (typeof PARTS)[number];

export const PART_INFO: Record<Part, { label: string; emoji: string; description: string }> = {
  sort: { label: "Sort channels into areas", emoji: "↪️", description: "Move channels into their life area's category" },
  archive: { label: "Archive quiet channels", emoji: "🗄️", description: "Move channels nobody uses to the Archive (never deleted)" },
  create: { label: "Add missing channels", emoji: "➕", description: "Starter channels, busy-area extras and private journals" },
  rename: { label: "Rename channels", emoji: "✏️", description: "Clean names and fix two channels with the same name" },
  cleanup: { label: "Remove empty categories", emoji: "🧹", description: "Only categories left with nothing in them" },
  order: { label: "Reorder", emoji: "↕️", description: "Put categories and channels in order" },
  topics: { label: "Fill empty topics", emoji: "📝", description: "One plain line on channels that have no topic" },
  guide: { label: "Server guide", emoji: "📘", description: "A pinned map of the server in #server-guide" },
};

/** The parts each flow offers. The gardener has no topics or guide. */
export const GARDEN_PARTS: Part[] = ["sort", "archive", "create", "rename", "cleanup", "order"];
export const OPTIMIZE_PARTS: Part[] = [...PARTS];

/** Life areas, plus everyone's private 🔒 categories as one choice. */
export const PICK_AREAS = [...AREA_KEYS, "private"] as const;
export type PickArea = (typeof PICK_AREAS)[number];

export interface Pick {
  parts: Set<Part>;
  areas: Set<PickArea>;
}

export function allPick(): Pick {
  return { parts: new Set(PARTS), areas: new Set(PICK_AREAS) };
}

function toMask<T>(all: readonly T[], on: Set<T>): string {
  let m = 0;
  all.forEach((x, i) => {
    if (on.has(x)) m |= 1 << i;
  });
  return m.toString(36);
}

function fromMask<T>(all: readonly T[], mask: string | undefined): Set<T> {
  const m = mask === undefined || mask === "" ? (1 << all.length) - 1 : parseInt(mask, 36);
  return new Set(all.filter((_, i) => (Number.isNaN(m) ? true : (m >> i) & 1)));
}

/** Two short strings for a custom id. Missing values mean "everything". */
export function encodePick(p: Pick): [string, string] {
  return [toMask(PARTS, p.parts), toMask(PICK_AREAS, p.areas)];
}

export function decodePick(parts?: string, areas?: string): Pick {
  return { parts: fromMask(PARTS, parts), areas: fromMask(PICK_AREAS, areas) };
}

export function sectionPicked(s: Section, p: Pick): boolean {
  if (s === "archive" || s.startsWith("extra:")) return true;
  if (s.startsWith("private:")) return p.areas.has("private");
  return p.areas.has(s as PickArea);
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The part of a plan that the picks cover. Nothing outside the picked parts and areas changes. */
export function filterGarden(plan: GardenPlan, pick: Pick, members: Member[]): GardenPlan {
  const ok = (s: Section) => sectionPicked(s, pick);
  const has = (x: Part) => pick.parts.has(x);
  const moves = has("sort") ? plan.moves.filter((m) => ok(m.to)) : [];
  const archives = has("archive") ? plan.archives.filter((a) => ok(a.section)) : [];
  // Not archiving but still sorting: a quiet channel still goes to its area.
  if (!has("archive") && has("sort")) {
    for (const a of plan.archives) {
      if (!ok(a.section) || letters(a.from ?? "") === letters(sectionCategoryName(a.section, members))) continue;
      moves.push({ channelId: a.channelId, name: a.name, from: a.from, to: a.section, why: "sort" });
    }
  }
  const placedSection = new Map(plan.placements.map((p) => [p.channelId, p.section]));
  const renames = has("rename") ? plan.renames.filter((r) => ok(placedSection.get(r.channelId) ?? "archive")) : [];
  const creates = has("create") ? plan.creates.filter((c) => ok(c.section)) : [];

  // Where each channel will really be: moved ones in their new home, the rest where they are now.
  const moving = new Set([...plan.moves, ...plan.archives].map((m) => m.channelId));
  const kept = new Set([...moves, ...archives].map((m) => m.channelId));
  const archivedTo = new Map(plan.archives.map((a) => [a.channelId, a.section]));
  const placements = plan.placements
    .filter((p) => !moving.has(p.channelId) || kept.has(p.channelId))
    .map((p) => (archivedTo.has(p.channelId) && !archives.some((a) => a.channelId === p.channelId) ? { ...p, section: archivedTo.get(p.channelId)! } : p))
    .filter((p) => ok(p.section) || p.section === "archive");

  return {
    ...plan,
    placements,
    moves,
    renames,
    creates,
    archives,
    removeCategories: has("cleanup") ? plan.removeCategories : [],
    order: plan.order.filter((s) => s === "archive" ? archives.length > 0 || placements.some((p) => p.section === "archive") : ok(s)),
    reorder: has("order"),
  };
}

/** "↪️ Sort, ➕ Add · Body, Mind" — what a partial pick covers, for the preview. */
export function describePick(pick: Pick, offered: Part[]): string | null {
  const parts = offered.filter((x) => pick.parts.has(x));
  const areas = PICK_AREAS.filter((a) => pick.areas.has(a));
  if (parts.length === offered.length && areas.length === PICK_AREAS.length) return null;
  const partText = parts.length === offered.length ? "every kind of change" : parts.length ? parts.map((x) => PART_INFO[x].label.toLowerCase()).join(", ") : "nothing";
  const areaText =
    areas.length === PICK_AREAS.length ? "every area" : areas.length ? areas.map((a) => (a === "private" ? "🔒 private" : areaOf(a)!.category)).join(", ") : "no areas";
  return `Only: ${partText} · in ${areaText}`;
}
