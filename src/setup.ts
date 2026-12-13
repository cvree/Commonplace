import {
  ChannelType,
  PermissionFlagsBits,
  type CategoryChannel,
  type Guild,
  type GuildMember,
  type OverwriteResolvable,
} from "discord.js";
import type { ChannelMode } from "./db.js";

/** A suggested server layout. Existing channels with the same (or a matching) name are reused, never duplicated. */
export interface PlannedChannel {
  name: string;
  topic: string;
  mode: ChannelMode;
  collection: string | null;
  exists: boolean;
}

export interface PlannedCategory {
  name: string;
  /** If set, only this member (and the bot) can see the category. */
  privateTo: { id: string; name: string } | null;
  channels: PlannedChannel[];
}

interface Template {
  name: string;
  channels: Omit<PlannedChannel, "exists">[];
}

const SHARED: Template[] = [
  { name: "📥 Inbox", channels: [{ name: "inbox", topic: "Drop anything here. I'll sort it.", mode: "full", collection: null }] },
  {
    name: "📚 Library",
    channels: [
      { name: "videos", topic: "Reels and YouTube, summarized. Share from your phone straight here.", mode: "full", collection: "videos" },
      { name: "quotes", topic: "Lines worth keeping.", mode: "full", collection: "quotes" },
      { name: "reading", topic: "Articles and books.", mode: "full", collection: "reading" },
    ],
  },
  {
    name: "🎁 People",
    channels: [{ name: "gift-ideas", topic: "Gift ideas, sorted by person automatically.", mode: "full", collection: "gifts" }],
  },
  {
    name: "📅 Plan",
    channels: [
      { name: "this-week", topic: "Plans and the weekly schedule.", mode: "full", collection: "schedule" },
      { name: "todo", topic: "Things to do. Add a time and I'll remind you.", mode: "full", collection: "todo" },
      { name: "projects", topic: "Future projects and decisions.", mode: "full", collection: "projects" },
    ],
  },
  {
    name: "🧴 Body",
    channels: [
      { name: "skin", topic: "Skin check-ins, products, what helps.", mode: "full", collection: "skin" },
      { name: "health", topic: "Health, sleep, workouts, food.", mode: "full", collection: "health" },
    ],
  },
  { name: "💛 Us", channels: [{ name: "us", topic: "Relationship thoughts and date ideas.", mode: "full", collection: "relationship" }] },
  {
    name: "🤖 Commonplace",
    channels: [
      { name: "ask", topic: "Ask me anything about what you've saved.", mode: "full", collection: null },
      { name: "weekly-review", topic: "Your week, every Sunday.", mode: "full", collection: null },
      { name: "reminders", topic: "Where reminders ping you.", mode: "full", collection: null },
    ],
  },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Build the plan: the template, minus what already exists, plus a private space per person. */
export function planLayout(existingNames: string[], members: { id: string; name: string }[]): PlannedCategory[] {
  const existing = new Set(existingNames.map(norm));
  const has = (name: string) => existing.has(norm(name));
  const plan: PlannedCategory[] = SHARED.map((t) => ({
    name: t.name,
    privateTo: null,
    channels: t.channels.map((c) => ({ ...c, exists: has(c.name) })),
  }));
  for (const m of members) {
    const slug = m.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "me";
    const journal = `${slug}-journal`;
    plan.push({
      name: `🔒 ${m.name}`,
      privateTo: m,
      channels: [
        { name: journal, topic: `Only ${m.name} and the bot can see this. Saved, never sent to the AI.`, mode: "save", collection: "journal", exists: has(journal) },
      ],
    });
  }
  return plan;
}

export function renderPlan(plan: PlannedCategory[]): string {
  const lines = ["**Here's the layout I'd build.** Existing channels stay put; I only add what's missing.", ""];
  for (const cat of plan) {
    lines.push(`**${cat.name}**${cat.privateTo ? " _(private)_" : ""}`);
    for (const c of cat.channels) {
      const mode = c.mode === "save" ? " 🔐 save-only" : "";
      lines.push(`${c.exists ? "✔️" : "➕"} #${c.name}${mode}`);
    }
  }
  const adds = plan.flatMap((c) => c.channels).filter((c) => !c.exists).length;
  lines.push("", adds ? `➕ = new (${adds}). ✔️ = already there.` : "Everything's already in place. Nice.");
  return lines.join("\n").slice(0, 1990);
}

/** Create whatever the plan says is missing. Returns the created channel ids with their settings. */
export async function buildLayout(
  guild: Guild,
  plan: PlannedCategory[],
  botMember: GuildMember,
): Promise<{ id: string; name: string; mode: ChannelMode; collection: string | null }[]> {
  const created: { id: string; name: string; mode: ChannelMode; collection: string | null }[] = [];
  await guild.channels.fetch();
  for (const cat of plan) {
    const missing = cat.channels.filter((c) => !c.exists);
    if (missing.length === 0) continue;

    const overwrites: OverwriteResolvable[] | undefined = cat.privateTo
      ? [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: cat.privateTo.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
          { id: botMember.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        ]
      : undefined;

    let category = guild.channels.cache.find(
      (c): c is CategoryChannel => c.type === ChannelType.GuildCategory && norm(c.name) === norm(cat.name),
    );
    category ??= await guild.channels.create({
      name: cat.name,
      type: ChannelType.GuildCategory,
      permissionOverwrites: overwrites,
      reason: "Commonplace setup",
    });

    for (const c of missing) {
      const ch = await guild.channels.create({
        name: c.name,
        type: ChannelType.GuildText,
        parent: category.id,
        topic: c.topic,
        // Set explicitly so private channels stay private even if the category is edited later.
        permissionOverwrites: overwrites,
        reason: "Commonplace setup",
      });
      created.push({ id: ch.id, name: ch.name, mode: c.mode, collection: c.collection });
    }
  }
  return created;
}
