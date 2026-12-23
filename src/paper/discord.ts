// Discord glue for Dodo Daily: live permission checks into SourceChannels, the /paper command, and the "Why this?"
// and feedback controls that ride along with each delivered issue. Kept out of bot.ts so the bot stays thin.
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildBasedChannel,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { Store } from "../db.js";
import { dateLine } from "./dates.js";
import type { PaperService } from "./service.js";
import type { SourceChannel } from "./sources.js";
import { EDITION_VERSION, type Issue } from "./types.js";

const READ = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.ReadMessageHistory;

/** Every text channel and cached thread, with both permission checks done right now. */
export function sourceChannels(guild: Guild, userId: string, store: Store): SourceChannel[] {
  const member = guild.members.cache.get(userId);
  const me = guild.members.me;
  if (!member || !me) return [];
  const out: SourceChannel[] = [];
  const add = (ch: GuildBasedChannel) => {
    const isThread = ch.isThread();
    if (!isThread && ch.type !== ChannelType.GuildText && ch.type !== ChannelType.GuildForum && ch.type !== ChannelType.GuildAnnouncement) return;
    const parent = isThread ? ch.parent : null;
    out.push({
      id: ch.id,
      name: ch.name,
      parentId: parent?.id ?? null,
      parentName: parent?.name ?? null,
      categoryName: (isThread ? parent?.parent?.name : ch.parent?.name) ?? null,
      isThread,
      archived: isThread ? Boolean(ch.archived) : false,
      recipientCanView: Boolean(ch.permissionsFor(member)?.has(READ)),
      botCanRead: Boolean(ch.permissionsFor(me)?.has(READ)),
      mode: store.channelMode(isThread && parent ? parent.id : ch.id) ?? "full",
      audience: "members" in ch && ch.members && "size" in ch.members ? (ch.members as { size: number }).size : undefined,
      lastSync: null,
    });
  };
  for (const ch of guild.channels.cache.values()) add(ch);
  return out;
}

/**
 * Add archived public threads under the given parents (they aren't in the cache). Threads inherit the parent's
 * visibility, so they get the parent's permission checks. Bounded: up to 100 per parent, failures skipped.
 */
export async function withArchivedThreads(guild: Guild, list: SourceChannel[], parentIds: string[]): Promise<SourceChannel[]> {
  const out = [...list];
  const have = new Set(list.map((c) => c.id));
  for (const pid of parentIds) {
    const parent = list.find((c) => c.id === pid);
    const ch = guild.channels.cache.get(pid);
    if (!parent || !ch || !("threads" in ch) || !parent.recipientCanView || !parent.botCanRead) continue;
    const fetched = await ch.threads.fetchArchived({ type: "public", limit: 100 }).catch(() => null);
    for (const t of fetched?.threads.values() ?? []) {
      if (have.has(t.id)) continue;
      have.add(t.id);
      out.push({ ...parent, id: t.id, name: t.name, parentId: pid, parentName: parent.name, isThread: true, archived: true });
    }
  }
  return out;
}

/** Buttons under a delivered issue: "Why this?" and a feedback menu. */
export function issueControls(issue: Issue): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
  const p = issue.planDate;
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`pp:why:${p}`).setLabel("Why this?").setEmoji("🔎").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`pp:sources:${p}`).setLabel("Sources").setEmoji("🗂️").setStyle(ButtonStyle.Secondary),
    ),
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`pp:fb:${p}`)
        .setPlaceholder("How was today's paper?")
        .addOptions(
          { label: "Useful", value: "useful", emoji: "👍" },
          { label: "More stories like page 2", value: "more-p2", emoji: "➕" },
          { label: "Fewer stories like page 2", value: "less-p2", emoji: "➖" },
          { label: "Fewer stories like page 3", value: "less-p3", emoji: "➖" },
          { label: "I already knew the page 2 story", value: "knew-p2", emoji: "🙃" },
          { label: "Something was wrong", value: "wrong", emoji: "⚠️" },
        ),
    ),
  ] as ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[];
}

export function paperNote(issue: Issue): string {
  return `🦤 **Dodo Daily · ${dateLine(issue.planDate)}**: four pages, print double-sided (flip on the long edge). Answers are upside down under the fold on page 4.`;
}

/** Private: why each personal item appeared, with links back to the messages it came from. */
export function whyText(guildId: string, issue: Issue): string {
  const link = (c?: string, m?: string) => (c && m ? ` ([message](https://discord.com/channels/${guildId}/${c}/${m}))` : c ? ` (<#${c}>)` : "");
  const lines = issue.evidence.slice(0, 18).map((e) => `• **${e.ref}** from ${e.source}: ${e.reason}${link(e.channelId, e.messageId)}`);
  return [`🔎 **Why this was in your ${dateLine(issue.planDate)} paper** (only you can see this)`, ...lines].join("\n").slice(0, 1900);
}

export class PaperDiscord {
  constructor(
    private paper: PaperService,
    private store: Store,
  ) {}

  async onComponent(i: ButtonInteraction | StringSelectMenuInteraction): Promise<void> {
    const [, action, planDate] = i.customId.split(":");
    const guild = i.guild ?? i.client.guilds.cache.find((g) => g.members.cache.has(i.user.id));
    if (!guild || !planDate) return void i.reply({ content: "That button has expired.", ephemeral: true });
    const issue = this.paper.paper.issue(`${guild.id}:${i.user.id}:${planDate}:${EDITION_VERSION}`)?.issue;
    if (action === "sources") return void i.reply({ content: this.sourcesText(guild, i.user.id), ephemeral: true });
    if (!issue) return void i.reply({ content: "I don't have that issue anymore (it may have been refreshed after a source changed).", ephemeral: true });
    if (action === "why") return void i.reply({ content: whyText(guild.id, issue), ephemeral: true });
    if (action === "fb" && i.isStringSelectMenu()) {
      const v = i.values[0] ?? "";
      const p2 = issue.news.lead;
      const p3 = issue.discover.story;
      const [value, item] =
        v === "more-p2" ? ["more", `subject:${p2.subject}`] : v === "less-p2" ? ["less", `subject:${p2.subject}`] : v === "less-p3" ? ["less", `subject:${p3.subject}`] : v === "knew-p2" ? ["knew", `story:${p2.id}`] : v === "wrong" ? ["wrong", "issue"] : ["useful", "issue"];
      this.paper.paper.addFeedback(guild.id, i.user.id, issue.issueId, item!, value!);
      const reply = v === "wrong" ? "Thanks. Tell me what was wrong in a DM and I'll fix it; nothing from that issue will be reused." : "Got it. Future papers will use that.";
      return void i.reply({ content: `🦤 ${reply}`, ephemeral: true });
    }
    return void i.reply({ content: "That button has expired.", ephemeral: true });
  }

  sourcesText(guild: Guild, userId: string): string {
    const rows = this.paper.status(guild.id, userId, sourceChannels(guild, userId, this.store));
    const icon = { ok: "✅", empty: "◽", missing: "➖", off: "⏸️" } as const;
    const lines = rows.map((r) => `${icon[r.state]} **${r.label}**${r.channels.length ? `: ${r.channels.map((c) => `<#${c.id}>`).join(", ")}` : ""}${r.fix ? ` · ${r.fix}` : ""}`);
    return ["🗂️ **What your Dodo Daily can read** (only channels you can see and Dodo can read; nothing here is shared)", ...lines, "-# `/printout exclude` keeps a channel out. `/printout include` puts it back."].join("\n").slice(0, 1900);
  }

  /** /paper sources | why | exclude | include | edition | preview */
  async onCommand(i: ChatInputCommandInteraction, guild: Guild, preview: () => Promise<{ file: import("discord.js").AttachmentBuilder; issue: Issue }>): Promise<void> {
    const sub = i.options.getSubcommand();
    if (sub === "sources") return void i.reply({ content: this.sourcesText(guild, i.user.id), ephemeral: true });
    if (sub === "why") {
      const issue = this.paper.paper.latestIssue(guild.id, i.user.id);
      return void i.reply({ content: issue ? whyText(guild.id, issue) : "No Dodo Daily yet. Try `/printout preview`.", ephemeral: true });
    }
    if (sub === "exclude" || sub === "include") {
      const ch = i.options.getChannel("channel", true);
      this.paper.updateRoleMap(guild.id, i.user.id, (m) => {
        m.excluded = m.excluded.filter((x) => x !== ch.id);
        if (sub === "exclude") m.excluded.push(ch.id);
      });
      return void i.reply({ content: sub === "exclude" ? `⏸️ Your paper won't read <#${ch.id}>.` : `✅ Your paper can read <#${ch.id}> again.`, ephemeral: true });
    }
    if (sub === "edition") {
      const e = i.options.getString("style", true) === "daily" ? "daily" : "classic";
      this.paper.setEdition(guild.id, i.user.id, e);
      return void i.reply({ content: e === "daily" ? "🦤 Your printout is now **Dodo Daily**: four pages (planner, news, story + word hunt, games). Everyone else keeps their own setting." : "🖨️ Back to the classic one-sheet printout.", ephemeral: true });
    }
    if (sub === "preview") {
      await i.deferReply({ ephemeral: true });
      const { file, issue } = await preview();
      return void (await i.editReply({ content: `${paperNote(issue)}\n-# Preview only: it doesn't count as delivered, so tomorrow's paper isn't affected.`, files: [file] }));
    }
  }
}
