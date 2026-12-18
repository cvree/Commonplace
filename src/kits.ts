import { AREAS, collection as collectionOf, type AreaKey } from "./collections.js";
import type { ChannelMode } from "./db.js";
import { sectionCategoryName, type GardenPlan, type GChannel, type Member, type Section } from "./garden.js";
import { GROWTH, GUIDE_CHANNEL } from "./optimize.js";

/**
 * Feature kits: the channels (and category) one thing needs, built on their own with /build.
 * Each new channel files itself into the right place, so later tidy-ups leave it alone.
 */

export interface KitChannel {
  name: string;
  collection: string | null;
  topic: string;
  mode: ChannelMode;
}

export interface Kit {
  key: string;
  label: string;
  emoji: string;
  /** One plain line for the preview and the command's choices. */
  blurb: string;
  /** Where the channels go. "private:me" becomes the person running it. */
  section: Section | "private:me";
  channels: KitChannel[];
}

const full = (name: string, collection: string | null, topic: string): KitChannel => ({ name, collection, topic, mode: "full" });

export const KITS: Kit[] = [
  {
    key: "basics",
    label: "HQ basics",
    emoji: "🧭",
    blurb: "Where you drop things, check in and ask",
    section: "hq",
    channels: [
      full("inbox", null, "Drop anything here. I'll sort it."),
      full("today", null, "Your daily check-ins, reminders and the Sunday review."),
      full("ask", null, "Ask me anything about what you've saved."),
      full("reminders", null, "Reminders land here when they're due."),
    ],
  },
  {
    key: "games",
    label: "Games",
    emoji: "🎮",
    blurb: "Game time, clips and finding people to play with",
    section: "extra:games",
    channels: [
      full("game-time", null, "What you played and for how long. Turn on game time in /guide."),
      full("looking-for-group", null, "Post the game, mode, players needed and when."),
      full("clips", null, "Clips and highlights worth keeping."),
      full("game-notes", null, "Builds, settings, tips and patch notes worth keeping."),
    ],
  },
  {
    key: "screen",
    label: "Screen time",
    emoji: "📱",
    blurb: "Post your daily Screen Time screenshot and I log it",
    section: "body",
    channels: [full("screen-time", null, "Post your daily Screen Time or Digital Wellbeing screenshot. I read it and chart it.")],
  },
  {
    key: "birthdays",
    label: "Birthdays and gifts",
    emoji: "🎂",
    blurb: "Birthdays, people notes and gift ideas",
    section: "people",
    channels: [
      full("birthdays", "people", "Birthdays. Say \"Mom's birthday is March 3\" and I'll remind you."),
      full("gift-ideas", "gifts", "Gift ideas, grouped by person."),
    ],
  },
  {
    key: "journal",
    label: "Private journal",
    emoji: "🔒",
    blurb: "A journal only you and Dodo can see, never sent to the AI",
    section: "private:me",
    channels: [{ name: "journal", collection: "journal", topic: "Only you and Dodo can see this. Saved and searchable, never sent to the AI.", mode: "save" }],
  },
  {
    key: "guide",
    label: "Server guide",
    emoji: "📘",
    blurb: "A pinned map of the whole server",
    section: "hq",
    channels: [{ name: GUIDE_CHANNEL, collection: null, topic: "Map of this server: what each section is for. Kept up to date by Dodo.", mode: "off" }],
  },
  // One kit per life area: its full set of channels.
  ...AREAS.filter((a) => a.key !== "hq").map(
    (a): Kit => ({
      key: a.key,
      label: a.label,
      emoji: a.emoji,
      blurb: a.blurb,
      section: a.key,
      channels: GROWTH[a.key as AreaKey].map((g) => full(g.name, g.collection, g.topic)),
    }),
  ),
];

export function kit(key: string): Kit | undefined {
  return KITS.find((k) => k.key === key);
}

function firstName(name: string): string {
  return name.toLowerCase().match(/[a-z]+/)?.[0] ?? "me";
}

export interface KitPlan {
  kit: Kit;
  section: Section;
  /** The plan the gardener's apply carries out: only new channels. */
  garden: GardenPlan;
  /** Channels the kit wants that the server already has. */
  existing: { id: string; name: string }[];
  /** The category doesn't exist yet. */
  newCategory: boolean;
}

/** What building a kit would add. A channel whose name the server already has is left alone. */
export function planKit(k: Kit, channels: GChannel[], categoryNames: string[], members: Member[], userId: string): KitPlan {
  const me = members.find((m) => m.id === userId);
  const section: Section = k.section === "private:me" ? `private:${userId}` : k.section;
  const byName = new Map(channels.map((c) => [c.name.toLowerCase(), c]));
  const creates: GardenPlan["creates"] = [];
  const existing: KitPlan["existing"] = [];
  for (const c of k.channels) {
    const name = k.section === "private:me" ? `${firstName(me?.name ?? "me")}-${c.name}` : c.name;
    const have = byName.get(name);
    if (have) existing.push({ id: have.id, name });
    else creates.push({ name, section, collection: c.collection, mode: c.mode, topic: c.topic });
  }
  const catName = sectionCategoryName(section, members);
  const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const newCategory = creates.length > 0 && !categoryNames.some((n) => letters(n) === letters(catName));
  return {
    kit: k,
    section,
    existing,
    newCategory,
    garden: { placements: [], moves: [], renames: [], creates, archives: [], unsure: [], removeCategories: [], order: [section], reorder: false },
  };
}

export function renderKit(p: KitPlan, members: Member[]): string {
  const cat = sectionCategoryName(p.section, members);
  const lines = [`${p.kit.emoji} **Build: ${p.kit.label}**`, p.kit.blurb, ""];
  if (!p.garden.creates.length) {
    lines.push(`✅ You already have all of it${p.existing.length ? `: ${p.existing.map((e) => `<#${e.id}>`).join(", ")}` : ""}.`);
    return lines.join("\n");
  }
  lines.push(`**${cat}**${p.newCategory ? " (new category)" : ""}:`);
  for (const c of p.garden.creates) {
    const coll = c.collection ? collectionOf(c.collection) : null;
    lines.push(`➕ #${c.name}${c.mode === "save" ? " 🔐" : ""}: ${c.topic}${coll ? ` _(${coll.label})_` : ""}`);
  }
  if (p.existing.length) lines.push(`Already there: ${p.existing.map((e) => `<#${e.id}>`).join(", ")}`);
  lines.push("", "Each new channel gets a topic and a short pinned intro. Nothing else in the server changes. One tap undoes it.");
  const text = lines.join("\n");
  return text.length <= 1990 ? text : `${text.slice(0, 1970)}\n…`;
}
