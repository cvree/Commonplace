import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type Interaction,
  type Message,
  type PartialMessage,
  type SendableChannels,
} from "discord.js";
import type { Config } from "./config.js";
import type { Brain } from "./brain/brain.js";
import { QuotaError } from "./brain/limiter.js";
import { CHANNEL_MODES, type ChannelMode, type StoredMessage, type Store } from "./db.js";
import { collection, collectionForChannel, defaultModeFor, emojiFor, isInboxLike } from "./collections.js";
import { triage, planFor, type TriageInput, type TriageItem } from "./triage.js";
import { extractUrls, platformOf, renderSummary, summarizeLink, worthSummarizing } from "./links.js";
import { answerQuestion, jumpLink, searchQuery, splitByAudience } from "./answer.js";
import { renderList } from "./lists.js";
import { weeklyReview } from "./review.js";
import { buildLayout, planLayout, renderPlan } from "./setup.js";
import { commandData } from "./commands.js";
import { discordTime, localClock, nextRepeat, type Repeat } from "./time.js";
import { describeImages, imageAttachments } from "./media.js";
import { chartPng, toSeries } from "./charts.js";
import { eventLines, type GoogleCalendar } from "./calendar.js";
import type { ConnectorBackend } from "./connector.js";

const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);
const DAY = 86_400_000;

/** Text channels and threads the bot can store messages from. */
function isStorable(ch: GuildBasedChannel): boolean {
  return [
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
    ChannelType.AnnouncementThread,
    ChannelType.GuildVoice, // voice channels have a text chat too
  ].includes(ch.type);
}

export class Commonplace implements ConnectorBackend {
  readonly client: Client;
  private queue: string[] = [];
  private queueTimer: NodeJS.Timeout | null = null;
  private dirtyLists = new Set<string>(); // "guildId:collection"
  private linkWorkerBusy = false;
  private backlogBusy = false;
  private pausedUntil = 0; // set when Google's quota runs out
  private backfilled = new Set<string>(); // channels fully caught up this session

  constructor(
    private config: Config,
    private store: Store,
    private brain: Brain,
    private calendar: GoogleCalendar | null = null,
  ) {
    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
      ],
      partials: [Partials.Channel, Partials.Message, Partials.Reaction],
    });
  }

  async start(): Promise<void> {
    const c = this.client;
    c.once(Events.ClientReady, () => this.onReady().catch((e) => log("startup error", e)));
    c.on(Events.MessageCreate, (m) => this.onMessage(m).catch((e) => log("message error", e)));
    c.on(Events.MessageUpdate, (_, m) => this.onEdit(m).catch((e) => log("edit error", e)));
    c.on(Events.MessageDelete, (m) => this.onDelete(m).catch((e) => log("delete error", e)));
    c.on(Events.InteractionCreate, (i) => this.onInteraction(i).catch((e) => log("interaction error", e)));
    c.on(Events.MessageReactionAdd, (r, u) => this.onReaction(r.message.id, r.emoji.name, u.id).catch((e) => log("reaction error", e)));
    c.on(Events.ChannelCreate, (ch) => {
      if (isStorable(ch)) this.store.upsertChannel(ch.id, ch.guildId, ch.name, defaultModeFor(ch.name));
    });
    c.on(Events.GuildCreate, (g) => this.syncGuild(g).catch((e) => log("guild sync error", e)));
    await c.login(this.config.discordToken);
  }

  // ───────────────────────── startup ─────────────────────────

  private async onReady(): Promise<void> {
    log(`Logged in as ${this.client.user?.tag} in ${this.client.guilds.cache.size} server(s)`);
    for (const guild of this.client.guilds.cache.values()) await this.syncGuild(guild);

    setInterval(() => this.checkReminders().catch((e) => log("reminder error", e)), 20_000);
    setInterval(() => this.flushLists().catch((e) => log("list error", e)), 15_000);
    setInterval(() => this.runLinkWorker().catch((e) => log("link worker error", e)), 60_000);
    setInterval(() => this.runBacklog().catch((e) => log("backlog error", e)), 10 * 60_000);
    setInterval(() => this.maybeWeeklyReview().catch((e) => log("review error", e)), 5 * 60_000);
    void this.runBacklog();
  }

  private async syncGuild(guild: Guild): Promise<void> {
    await guild.commands.set(commandData);
    await guild.members.fetch();
    const channels = await guild.channels.fetch();
    const threads = await guild.channels.fetchActiveThreads().catch(() => null);
    const all = [...channels.values(), ...(threads?.threads.values() ?? [])].filter(
      (c): c is GuildBasedChannel => c !== null && isStorable(c),
    );
    for (const ch of all) {
      this.store.upsertChannel(ch.id, guild.id, ch.name, defaultModeFor(ch.name));
      if (!this.store.channels(guild.id).find((c) => c.id === ch.id)?.collection) {
        const coll = collectionForChannel(ch.name);
        if (coll) this.store.setChannelCollection(ch.id, coll);
      }
    }
    log(`Synced ${guild.name}: ${all.length} channels. Backfilling history…`);
    for (const ch of all) await this.backfill(ch).catch((e) => log(`backfill #${ch.name} failed:`, e.message));
    log(`Backfill done for ${guild.name}.`);
  }

  /** Save every message we don't have yet, oldest gaps first. Messages are saved, not sent to the AI here. */
  private async backfill(ch: GuildBasedChannel): Promise<void> {
    if (this.store.channelMode(ch.id) === "off" || !("messages" in ch)) return;
    const me = ch.guild.members.me;
    if (!me || !ch.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) return;

    const last = this.store.lastBackfilled(ch.id);
    let saved = 0;
    if (last) {
      // Catch up on anything posted while we were offline.
      let after = last;
      for (;;) {
        const batch = await ch.messages.fetch({ limit: 100, after });
        if (batch.size === 0) break;
        const sorted = [...batch.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp);
        for (const m of sorted) if (this.saveIncoming(m, true)) saved++;
        after = sorted[sorted.length - 1]!.id;
        this.store.setLastBackfilled(ch.id, after);
      }
    } else {
      // First time: walk back through the whole history.
      let before: string | undefined;
      let newest: string | null = null;
      for (;;) {
        const batch = await ch.messages.fetch({ limit: 100, before });
        if (batch.size === 0) break;
        for (const m of batch.values()) {
          if (this.saveIncoming(m, true)) saved++;
          if (!newest || BigInt(m.id) > BigInt(newest)) newest = m.id;
        }
        before = [...batch.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp)[0]!.id;
      }
      if (newest) this.store.setLastBackfilled(ch.id, newest);
    }
    this.backfilled.add(ch.id);
    if (saved) log(`  #${ch.name}: saved ${saved} messages`);
  }

  // ───────────────────────── incoming messages ─────────────────────────

  private isHuman(m: Message): boolean {
    return !m.author.bot || Boolean(m.webhookId); // webhooks = shortcuts and AI-chat logs
  }

  /** Store a message. Returns true if it was new. History messages are queued for slow background filing. */
  private saveIncoming(m: Message, history: boolean): boolean {
    if (!m.guildId || !this.isHuman(m) || m.system) return false;
    const mode = this.store.channelMode(m.channelId);
    if (mode === null || mode === "off") return false;
    const attachments = [...m.attachments.values()].map((a) => ({ name: a.name, url: a.url, type: a.contentType }));
    if (!m.content.trim() && attachments.length === 0) return false;
    return this.store.saveMessage({
      id: m.id,
      guild_id: m.guildId,
      channel_id: m.channelId,
      author_id: m.author.id,
      author_name: m.member?.displayName ?? m.author.displayName ?? m.author.username,
      content: m.content,
      attachments: JSON.stringify(attachments),
      created_at: m.createdTimestamp,
      reply_to: m.reference?.messageId ?? null,
      filed: mode === "save" ? 2 : 0,
    });
  }

  private async onMessage(m: Message): Promise<void> {
    if (!this.isHuman(m) || m.system) return;
    if (!m.guild) return this.onDirectMessage(m);

    if (this.store.channelMode(m.channelId) === null && isStorable(m.channel as GuildBasedChannel)) {
      const ch = m.channel as GuildBasedChannel;
      this.store.upsertChannel(ch.id, m.guild.id, ch.name, defaultModeFor(ch.name));
    }
    const mode = this.store.channelMode(m.channelId);
    if (mode === "off" || mode === null) return;
    this.saveIncoming(m, false);
    // Only move the catch-up marker once history is in, so nothing posted while offline gets skipped.
    if (this.backfilled.has(m.channelId)) this.store.setLastBackfilled(m.channelId, m.id);
    if (mode === "save") return; // kept and searchable, never sent to the AI

    const mentioned = m.mentions.users.has(this.client.user!.id);
    const channelName = (m.channel as GuildBasedChannel).name;

    // Replying to one of the bot's cards (or @-ing it in a reply) = a correction.
    if (m.reference?.messageId) {
      const target = this.store.entryByCard(m.reference.messageId) ?? (mentioned ? this.store.entry(m.reference.messageId) : null);
      if (target) return this.correct(m, target.message_id);
    }

    if (channelName === "ask") {
      this.store.markFiled(m.id, 2);
      return this.answer(m, m.content);
    }
    this.enqueue(m.id); // @-mentions go through sorting too: "@bot remember…" files, "@bot what…" answers
  }

  private async onDirectMessage(m: Message): Promise<void> {
    const guild = this.client.guilds.cache.find((g) => g.members.cache.has(m.author.id));
    if (!guild) return;
    await this.answer(m, m.content, guild);
  }

  private async onEdit(m: Message | PartialMessage): Promise<void> {
    if (!this.store.message(m.id)) return;
    const full = m.partial ? await m.fetch().catch(() => null) : m;
    if (!full) return;
    this.store.updateMessageContent(full.id, full.content);
    if (this.store.channelMode(full.channelId) !== "full" || !this.store.entry(full.id)) return;
    // Already filed: re-sort quietly (no new reactions, cards, or reminders).
    const row = this.store.message(full.id)!;
    const [item] = await triage(this.brain, [this.toTriageInput(row)], this.config.timezone).catch(() => []);
    if (item) await this.apply(row, item, false);
  }

  private async onDelete(m: Message | PartialMessage): Promise<void> {
    const e = this.store.entry(m.id);
    if (e?.card_channel_id && e.card_message_id) await this.deleteMessageById(e.card_channel_id, e.card_message_id);
    if (e) this.markListDirty(m.guildId!, e.collection);
    this.store.deleteMessage(m.id);
  }

  /** ❌ on a bot card, or on your own filed message, undoes the filing. */
  private async onReaction(messageId: string, emoji: string | null, userId: string): Promise<void> {
    if (emoji !== "❌" || userId === this.client.user?.id) return;
    const e = this.store.entryByCard(messageId) ?? this.store.entry(messageId);
    if (!e) return;
    const original = this.store.message(e.message_id);
    if (!original) return;
    if (e.card_channel_id && e.card_message_id) await this.deleteMessageById(e.card_channel_id, e.card_message_id);
    this.store.deleteEntry(e.message_id);
    this.store.markFiled(e.message_id, 2);
    this.markListDirty(original.guild_id, e.collection);
    const msg = await this.fetchMessage(original.channel_id, original.id);
    await msg?.reactions.cache.get(emojiFor(e.collection))?.users.remove(this.client.user!.id).catch(() => {});
    await msg?.react("🫡").catch(() => {});
  }

  // ───────────────────────── filing ─────────────────────────

  private enqueue(id: string): void {
    this.queue.push(id);
    if (this.queueTimer) clearTimeout(this.queueTimer);
    // Wait a few seconds so bursts of messages are sorted in one AI request.
    this.queueTimer = setTimeout(() => void this.flushQueue(), this.queue.length >= 10 ? 0 : 4_000);
  }

  private async flushQueue(): Promise<void> {
    const ids = [...new Set(this.queue.splice(0))];
    const rows = ids.map((id) => this.store.message(id)).filter((m): m is StoredMessage => m !== null);
    if (rows.length === 0) return;
    try {
      await this.describePhotos(rows, false);
      const items = await triage(this.brain, rows.map((r) => this.toTriageInput(r)), this.config.timezone);
      for (const item of items) {
        const row = rows.find((r) => r.id === item.id);
        if (row) await this.apply(row, item, true);
      }
    } catch (err) {
      if (err instanceof QuotaError) {
        log("Quota hit while sorting; will retry in the background:", err.message);
        this.pausedUntil = Date.now() + 15 * 60_000;
      } else log("sorting failed:", err);
    }
  }

  /** Let the AI look at photos first, so a skin pic or a screenshot of a quote gets sorted by what's in it. */
  private async describePhotos(rows: StoredMessage[], background: boolean): Promise<void> {
    for (const r of rows) {
      const images = imageAttachments(r.attachments);
      if (images.length === 0 || this.store.mediaFor(r.id)) continue;
      const description = await describeImages(this.brain, images, r.content, background);
      if (description) this.store.setMedia(r.id, description);
    }
  }

  private toTriageInput(r: StoredMessage, correction?: string): TriageInput {
    const parent = r.reply_to ? this.store.message(r.reply_to) : null;
    const photo = this.store.mediaFor(r.id);
    const attachments = (JSON.parse(r.attachments) as { name: string }[]).map((a) => a.name);
    const botId = this.client.user?.id;
    const content = botId ? r.content.replaceAll(`<@${botId}>`, "@Commonplace").replaceAll(`<@!${botId}>`, "@Commonplace") : r.content;
    return {
      id: r.id,
      channel: this.channelName(r.channel_id),
      author: r.author_name,
      content:
        (photo ? `${content}\n[Photo shows: ${photo}]` : content) +
        (correction ? `\n\n[Correction from the user: ${correction}. Re-sort accordingly.]` : ""),
      attachments,
      replyingTo: parent?.content,
    };
  }

  /** Act on a sorted message. `live` = just posted (react, reply, copy); otherwise quiet background filing. */
  private async apply(row: StoredMessage, item: TriageItem, live: boolean): Promise<void> {
    const plan = planFor(item);
    if (!live) plan.reminder = null; // only fresh messages create reminders (no surprise pings from old history or edits)
    if (plan.answer) {
      this.store.markFiled(row.id, 2);
      if (!live) return;
      const msg = await this.fetchMessage(row.channel_id, row.id);
      if (msg) await this.answer(msg, row.content);
      return;
    }
    if (!plan.keep && !plan.reminder) {
      this.store.markFiled(row.id, 2);
      return;
    }

    const urls = extractUrls(row.content).filter(worthSummarizing);
    const coll = item.collection === "none" ? "other" : item.collection;
    this.store.saveEntry({
      message_id: row.id,
      kind: item.kind,
      collection: urls.some((u) => platformOf(u) !== "web") ? "videos" : coll,
      title: item.title || row.content.slice(0, 60),
      summary: item.summary,
      tags: item.tags,
      group_key: item.group || null,
      created_at: row.created_at,
    });
    this.store.markFiled(row.id, 1);
    if (item.metrics.length) this.store.saveMetrics(row, item.metrics);
    for (const url of urls) this.store.addLink(row.id, url, platformOf(url));

    if (plan.reminder) {
      const target = this.reminderChannel(row.guild_id, row.channel_id);
      this.store.addReminder({
        guild_id: row.guild_id,
        user_id: row.author_id,
        channel_id: target,
        text: plan.reminder.text,
        due_at: plan.reminder.at,
        repeat: plan.reminder.repeat,
        source_message_id: row.id,
      });
    }

    const entry = this.store.entry(row.id)!;
    this.markListDirty(row.guild_id, entry.collection);
    if (!live) return;

    const msg = await this.fetchMessage(row.channel_id, row.id);
    if (!msg) return;
    if (plan.react) await msg.react(entry.collection === "videos" && !plan.reminder ? "🎬" : plan.react).catch(() => {});
    const calendarId = plan.event && this.calendar ? this.store.calendarFor(row.guild_id, row.author_id) : null;
    if (plan.event && calendarId) this.store.setState(`event:${row.id}`, JSON.stringify(plan.event));
    if (plan.reminder || calendarId) {
      const again = plan.reminder?.repeat ? `, then ${plan.reminder.repeat}` : "";
      const content = plan.reminder ? `⏰ Got it — ${discordTime(plan.reminder.at)}${again}.` : `📅 ${plan.event!.title}, ${discordTime(plan.event!.start)}.`;
      const components = calendarId
        ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`cal:add:${row.id}`).setLabel("Add to Google Calendar").setEmoji("📅").setStyle(ButtonStyle.Primary))]
        : [];
      await msg.reply({ content, components, allowedMentions: { repliedUser: false } });
    }
    await this.copyToHome(row, entry.collection);
    if (urls.length) void this.runLinkWorker();
  }

  /** Post a small card in the collection's own channel when something was dropped somewhere general. */
  private async copyToHome(row: StoredMessage, coll: string): Promise<void> {
    const home = this.homeChannel(row.guild_id, coll);
    if (!home || home === row.channel_id || !isInboxLike(this.channelName(row.channel_id))) return;
    if (!this.canShare(row.guild_id, row.channel_id, home)) return; // don't move private stuff somewhere more public
    const e = this.store.entry(row.id)!;
    const ch = this.client.channels.cache.get(home);
    if (!ch?.isSendable()) return;
    const group = e.group_key ? ` · for **${e.group_key}**` : "";
    const card = await ch.send({
      content: `${emojiFor(coll)} **${e.title}**${group}\n${e.summary ? `${e.summary}\n` : ""}_from ${row.author_name} in <#${row.channel_id}> · [jump](<${jumpLink(row.guild_id, row.channel_id, row.id)}>) · reply to fix, ❌ to undo_`,
      allowedMentions: { parse: [] },
    });
    this.store.setEntryCard(row.id, ch.id, card.id);
  }

  private async correct(m: Message, originalId: string): Promise<void> {
    const original = this.store.message(originalId);
    if (!original) return;
    this.store.markFiled(m.id, 2);
    const old = this.store.entry(originalId);
    try {
      const [item] = await triage(this.brain, [this.toTriageInput(original, m.content)], this.config.timezone);
      if (!item) return;
      if (old?.card_channel_id && old.card_message_id) await this.deleteMessageById(old.card_channel_id, old.card_message_id);
      if (old) {
        this.store.setEntryCard(originalId, null, null);
        this.markListDirty(original.guild_id, old.collection);
      }
      await this.apply(original, item, false);
      const now = this.store.entry(originalId);
      if (now) await this.copyToHome({ ...original, channel_id: original.channel_id }, now.collection);
      await m.react(now ? emojiFor(now.collection) : "👌").catch(() => {});
    } catch (err) {
      await m.reply(this.friendlyError(err)).catch(() => {});
    }
  }

  // ───────────────────────── answers ─────────────────────────

  private async answer(m: Message, question: string, dmGuild?: Guild): Promise<void> {
    const guild = m.guild ?? dmGuild!;
    const asker = guild.members.cache.get(m.author.id) ?? (await guild.members.fetch(m.author.id).catch(() => null));
    if (!asker) return;
    if ("sendTyping" in m.channel) await m.channel.sendTyping().catch(() => {});

    const askerCanView = this.viewableBy(guild, asker);
    const audience = m.guild ? this.audienceCanView(guild, m.channelId) : null;
    const { shareable, hidden } = splitByAudience(askerCanView, audience);
    const modes = new Map(this.store.channels(guild.id).map((c) => [c.id, c.mode]));
    const names = new Map(this.store.channels(guild.id).map((c) => [c.id, c.name]));

    try {
      const result = await answerQuestion(this.brain, this.store, {
        guildId: guild.id,
        question: question.replace(/<@!?\d+>/g, "").trim(),
        asker: asker.displayName,
        aiChannels: [...shareable].filter((id) => modes.get(id) === "full"),
        saveOnlyChannels: [...shareable].filter((id) => modes.get(id) === "save"),
        hiddenChannels: [...hidden],
        channelNames: names,
        reminders: this.store.upcomingReminders(guild.id, Date.now() + 14 * DAY).filter((r) => shareable.has(r.channel_id)),
        // Your calendar only shows up in answers only you can see (DMs) or when you're alone in the channel.
        calendar: audience === null || this.humansWhoCanSee(guild, m.channelId) <= 1 ? await this.calendarText(guild.id, [asker.id], 14) : "",
        timeZone: this.config.timezone,
      });
      await m.reply({ content: result.text, allowedMentions: { repliedUser: false, parse: [] } });
      if (result.privateLinks.length) {
        await asker
          .send(`🔒 More matches for “${question.slice(0, 80)}” from channels not everyone could see:\n${result.privateLinks.map((l) => `<${l}>`).join("\n")}`)
          .catch(() => {});
      }
    } catch (err) {
      await m.reply({ content: this.friendlyError(err), allowedMentions: { repliedUser: false } }).catch(() => {});
    }
  }

  // ───────────────────────── privacy helpers ─────────────────────────

  private humans(guild: Guild): GuildMember[] {
    return [...guild.members.cache.values()].filter((mem) => !mem.user.bot);
  }

  /** Stored channels this member can open. */
  private viewableBy(guild: Guild, member: GuildMember): Set<string> {
    const ids = new Set<string>();
    for (const c of this.store.channels(guild.id)) {
      const ch = guild.channels.cache.get(c.id);
      if (c.mode !== "off" && ch?.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel)) ids.add(c.id);
    }
    return ids;
  }

  /** Channels that EVERY person who can see `channelId` can also see. */
  private audienceCanView(guild: Guild, channelId: string): Set<string> {
    const ch = guild.channels.cache.get(channelId);
    const viewers = this.humans(guild).filter((mem) => ch?.permissionsFor(mem)?.has(PermissionFlagsBits.ViewChannel));
    const sets = viewers.map((v) => this.viewableBy(guild, v));
    if (sets.length === 0) return new Set<string>();
    return sets.reduce((acc, mine) => new Set<string>([...acc].filter((id) => mine.has(id))));
  }

  /** True if content from `from` can be shown in `to` without anyone new seeing it. */
  private canShare(guildId: string, from: string, to: string): boolean {
    const guild = this.client.guilds.cache.get(guildId);
    return guild ? this.audienceCanView(guild, to).has(from) : false;
  }

  // ───────────────────────── links ─────────────────────────

  private async runLinkWorker(): Promise<void> {
    if (this.linkWorkerBusy || Date.now() < this.pausedUntil) return;
    this.linkWorkerBusy = true;
    try {
      for (let round = 0; round < 10; round++) {
        const pending = this.store.pendingLinks(3);
        if (pending.length === 0) break;
        for (const link of pending) {
          const row = this.store.message(link.message_id);
          if (!row) continue;
          const live = Date.now() - row.created_at < DAY;
          try {
            const s = await summarizeLink(this.brain, link.url, {
              background: !live,
              ytDlpPath: this.config.ytDlpPath,
              ytDlpCookies: this.config.ytDlpCookies,
              note: row.content.replace(link.url, "").trim(),
            });
            const text = renderSummary(s, link.url);
            this.store.finishLink(link.message_id, link.url, "done", s.title, s.takeaways.join(" "));
            const e = this.store.entry(row.id);
            if (e) {
              this.store.saveEntry({ ...e, title: s.title, summary: s.verdict, tags: [...new Set([...s.tags, ...e.tags])].slice(0, 6) });
              this.markListDirty(row.guild_id, e.collection);
              if (e.card_channel_id && e.card_message_id) {
                const card = await this.fetchMessage(e.card_channel_id, e.card_message_id);
                await card?.edit(`${text}\n_from ${row.author_name} · [jump](<${jumpLink(row.guild_id, row.channel_id, row.id)}>)_`).catch(() => {});
              }
            }
            if (live) {
              const msg = await this.fetchMessage(row.channel_id, row.id);
              await msg?.reply({ content: text, allowedMentions: { repliedUser: false, parse: [] } });
            }
          } catch (err) {
            if (err instanceof QuotaError) {
              this.pausedUntil = Date.now() + 15 * 60_000;
              return;
            }
            log(`couldn't summarize ${link.url}:`, (err as Error).message);
            this.store.bumpLinkAttempt(link.message_id, link.url);
            if (link.attempts >= 2) {
              this.store.finishLink(link.message_id, link.url, "failed", null, null);
              if (live) {
                const msg = await this.fetchMessage(row.channel_id, row.id);
                await msg
                  ?.reply({ content: "🔗 Couldn't open that one, so I saved the link and your note. Add a line about it and I'll file that too.", allowedMentions: { repliedUser: false } })
                  .catch(() => {});
              }
            }
          }
        }
      }
    } finally {
      this.linkWorkerBusy = false;
    }
  }

  // ───────────────────────── background filing of history ─────────────────────────

  private async runBacklog(): Promise<void> {
    if (this.backlogBusy || Date.now() < this.pausedUntil) return;
    this.backlogBusy = true;
    try {
      while (this.brain.remaining("fast") > this.config.dailyReserve) {
        const rows = this.store.unfiled(25);
        if (rows.length === 0) break;
        await this.describePhotos(rows, true);
        const items = await triage(this.brain, rows.map((r) => this.toTriageInput(r)), this.config.timezone, true);
        const seen = new Set(items.map((i) => i.id));
        for (const item of items) await this.apply(rows.find((r) => r.id === item.id)!, item, false);
        for (const r of rows) if (!seen.has(r.id)) this.store.markFiled(r.id, 2);
      }
      await this.runLinkWorker();
    } catch (err) {
      if (err instanceof QuotaError) log("Background filing paused:", err.message);
      else log("background filing error:", err);
    } finally {
      this.backlogBusy = false;
    }
  }

  // ───────────────────────── living lists ─────────────────────────

  private markListDirty(guildId: string, coll: string): void {
    if (collection(coll)) this.dirtyLists.add(`${guildId}:${coll}`);
  }

  private async flushLists(): Promise<void> {
    const keys = [...this.dirtyLists];
    this.dirtyLists.clear();
    for (const key of keys) {
      const [guildId, coll] = key.split(":") as [string, string];
      const home = this.homeChannel(guildId, coll);
      const guild = this.client.guilds.cache.get(guildId);
      const ch = home ? this.client.channels.cache.get(home) : null;
      if (!guild || !ch?.isSendable() || !home) continue;
      const allowed = this.audienceCanView(guild, home);
      const entries = this.store.entriesIn(guildId, coll, 80).filter((e) => allowed.has(e.channel_id));
      const text = renderList(guildId, coll, entries);
      const existing = this.store.listMessage(guildId, coll);
      const old = existing ? await this.fetchMessage(existing.channel_id, existing.message_id) : null;
      if (old && existing?.channel_id === home) {
        await old.edit({ content: text, allowedMentions: { parse: [] } }).catch(() => {});
      } else {
        const sent = await ch.send({ content: text, allowedMentions: { parse: [] } });
        await sent.pin().catch(() => {});
        this.store.setListMessage(guildId, coll, home, sent.id);
      }
    }
  }

  // ───────────────────────── reminders ─────────────────────────

  private async checkReminders(): Promise<void> {
    for (const r of this.store.dueReminders(Date.now())) {
      const ch = this.client.channels.cache.get(r.channel_id) as SendableChannels | undefined;
      if (r.repeat) this.store.rescheduleReminder(r.id, nextRepeat(r.due_at, r.repeat as Repeat));
      else this.store.finishReminder(r.id);
      if (!ch?.isSendable()) continue;
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`rem:done:${r.id}`).setLabel("Done").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`rem:hour:${r.id}`).setLabel("+1 hour").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`rem:tomorrow:${r.id}`).setLabel("Tomorrow").setStyle(ButtonStyle.Secondary),
      );
      const src = r.source_message_id ? this.store.message(r.source_message_id) : null;
      const jump = src ? ` · [context](<${jumpLink(r.guild_id, src.channel_id, src.id)}>)` : "";
      await ch.send({ content: `⏰ <@${r.user_id}> ${r.text}${jump}`, components: [row], allowedMentions: { users: [r.user_id] } });
    }
  }

  private reminderChannel(guildId: string, sourceChannel: string): string {
    const rem = this.store.channels(guildId).find((c) => c.name === "reminders");
    return rem && this.canShare(guildId, sourceChannel, rem.id) ? rem.id : sourceChannel;
  }

  // ───────────────────────── weekly review ─────────────────────────

  private async maybeWeeklyReview(): Promise<void> {
    const clock = localClock(this.config.timezone);
    if (clock.weekday !== this.config.reviewDay || clock.hour !== this.config.reviewHour) return;
    for (const guild of this.client.guilds.cache.values()) {
      const key = `review:${guild.id}`;
      if (this.store.getState(key) === clock.date) continue;
      this.store.setState(key, clock.date);
      await this.postReview(guild);
    }
  }

  private async postReview(guild: Guild, channelId?: string): Promise<void> {
    const target =
      channelId ??
      this.store.channels(guild.id).find((c) => c.name === "weekly-review")?.id ??
      this.store.channels(guild.id).find((c) => c.name === "ask")?.id ??
      guild.systemChannelId;
    const ch = target ? this.client.channels.cache.get(target) : null;
    if (!ch?.isSendable() || !target) return;
    const allowed = this.audienceCanView(guild, target);
    const full = new Set([...allowed].filter((id) => this.store.channelMode(id) === "full"));
    const upcoming = this.store.upcomingReminders(guild.id, Date.now() + 7 * DAY).filter((r) => allowed.has(r.channel_id));
    const calendar = await this.calendarText(guild.id, this.store.calendars(guild.id).map((c) => c.user_id), 7);
    const text = await weeklyReview(this.brain, this.store, guild.id, full, upcoming, this.config.timezone, calendar);
    const chart = this.chartFile(guild.id, full, 30);
    await ch.send({ content: text, files: chart ? [chart] : [], allowedMentions: { parse: [] } });
  }

  // ───────────────────────── slash commands + buttons ─────────────────────────

  private async onInteraction(i: Interaction): Promise<void> {
    if (i.isButton()) {
      const [kind, action, arg] = i.customId.split(":");
      if (kind === "rem") {
        const r = this.store.reminder(Number(arg));
        if (!r) return void i.reply({ content: "That reminder is gone.", ephemeral: true });
        if (action === "done") {
          if (!r.repeat) this.store.finishReminder(r.id);
          await i.update({ content: `✅ ~~${r.text}~~`, components: [] });
        } else {
          const when = action === "hour" ? Date.now() + 3_600_000 : Date.now() + DAY;
          this.store.rescheduleReminder(r.id, when);
          await i.update({ content: `😴 Snoozed: ${r.text} — back ${discordTime(when, "R")}`, components: [] });
        }
      } else if (kind === "cal") {
        const row = this.store.message(arg!);
        const raw = this.store.getState(`event:${arg}`);
        if (!row || !raw || !this.calendar) return void i.reply({ content: "That event is gone.", ephemeral: true });
        if (i.user.id !== row.author_id) return void i.reply({ content: "Only the person who posted it can add it to their calendar.", ephemeral: true });
        const calendarId = this.store.calendarFor(row.guild_id, row.author_id);
        if (!calendarId) return void i.reply({ content: "Connect your calendar first with `/calendar connect`.", ephemeral: true });
        const ev = JSON.parse(raw) as { start: number; end: number; title: string };
        try {
          const link = await this.calendar.addEvent(calendarId, { ...ev, summary: ev.title, description: `From Discord: ${jumpLink(row.guild_id, row.channel_id, row.id)}` });
          await i.update({ content: `${i.message.content}\n📅 Added — [open in Calendar](<${link}>)`, components: [] });
        } catch (err) {
          await i.reply({ content: (err as Error).message, ephemeral: true });
        }
      } else if (kind === "setup") {
        if (!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
          return void i.reply({ content: "Only someone who can manage channels can do that.", ephemeral: true });
        }
        if (action === "cancel") return void i.update({ content: "No changes made.", components: [] });
        await i.update({ content: "🔨 Building…", components: [] });
        const guild = i.guild!;
        const plan = this.layoutPlan(guild);
        const created = await buildLayout(guild, plan, guild.members.me!);
        for (const c of created) {
          this.store.upsertChannel(c.id, guild.id, c.name, c.mode);
          this.store.setChannelMode(c.id, c.mode);
          this.store.setChannelCollection(c.id, c.collection);
        }
        await i.editReply(`✨ Done. Added ${created.length} channel${created.length === 1 ? "" : "s"}. Drop anything in <#${created.find((c) => c.name === "inbox")?.id ?? i.channelId}> and I'll take it from there.`);
      }
      return;
    }
    if (!i.isChatInputCommand() || !i.guild) return;
    try {
      await this.runCommand(i);
    } catch (err) {
      const msg = { content: this.friendlyError(err), ephemeral: true };
      if (i.deferred || i.replied) await i.editReply(msg.content);
      else await i.reply(msg);
    }
  }

  private layoutPlan(guild: Guild) {
    const names = [...guild.channels.cache.values()].map((c) => c.name);
    const members = this.humans(guild).map((m) => ({ id: m.id, name: m.displayName }));
    return planLayout(names, members);
  }

  private async runCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    switch (i.commandName) {
      case "setup": {
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId("setup:build").setLabel("Build it").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("setup:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
        );
        await i.reply({ content: renderPlan(this.layoutPlan(guild)), components: [row] });
        return;
      }
      case "mode": {
        const ch = i.options.getChannel("channel") ?? i.channel;
        const mode = i.options.getString("mode", true) as ChannelMode;
        if (!ch || !CHANNEL_MODES.includes(mode)) return void i.reply({ content: "Pick a channel and a mode.", ephemeral: true });
        const chName = ("name" in ch && ch.name) || "channel";
        this.store.upsertChannel(ch.id, guild.id, chName, defaultModeFor(chName));
        this.store.setChannelMode(ch.id, mode);
        const what = {
          full: "I'll read, sort, and summarize everything here.",
          save: "I'll save and keyword-search it, but never send it to the AI.",
          off: "I won't read or save anything here. I also deleted what I'd saved from it.",
        }[mode];
        await i.reply({ content: `<#${ch.id}> → **${mode}**. ${what}`, ephemeral: true });
        return;
      }
      case "modes": {
        const rows = this.store.channels(guild.id).map((c) => `${{ full: "🧠", save: "🔐", off: "🚫" }[c.mode]} <#${c.id}>`);
        await i.reply({ content: `🧠 full · 🔐 save-only · 🚫 off\n${rows.join("\n")}`.slice(0, 1990), ephemeral: true });
        return;
      }
      case "review": {
        await i.deferReply({ ephemeral: true });
        await this.postReview(guild, i.channelId);
        await i.editReply("Posted.");
        return;
      }
      case "status": {
        const s = this.store.stats(guild.id);
        await i.reply({
          content: `📦 ${s.messages} messages saved · 🗂️ ${s.entries} filed · 🔗 ${s.links} links summarized · ⏰ ${s.reminders} reminders\n🔋 AI requests left today: ${this.brain.remaining("fast")} quick, ${this.brain.remaining("smart")} deep`,
          ephemeral: true,
        });
        return;
      }
      case "calendar": {
        const sub = i.options.getSubcommand();
        if (!this.calendar) {
          return void i.reply({ content: "Google Calendar isn't set up on the server yet. See docs/SETUP.md, step 5.", ephemeral: true });
        }
        if (sub === "connect") {
          const id = i.options.getString("calendar_id", true).trim();
          await i.deferReply({ ephemeral: true });
          try {
            await this.calendar.events(id, Date.now(), Date.now() + DAY); // proves we can see it
            const member = await guild.members.fetch(i.user.id);
            this.store.setCalendar(guild.id, i.user.id, member.displayName, id);
            await i.editReply("📅 Connected. I'll offer to add events you mention, and your week shows up in the Sunday review.");
          } catch (err) {
            await i.editReply(`${(err as Error).message}\nIn Google Calendar: Settings → your calendar → Share with specific people → add **${this.calendar.robotEmail}** with "Make changes to events".`);
          }
        } else if (sub === "disconnect") {
          this.store.setCalendar(guild.id, i.user.id, "", null);
          await i.reply({ content: "Disconnected. I won't read or add to your calendar.", ephemeral: true });
        } else {
          await i.deferReply({ ephemeral: true });
          const text = await this.calendarText(guild.id, [i.user.id], 7);
          await i.editReply(text || "Nothing on your calendar this week (or it isn't connected).");
        }
        return;
      }
      case "chart": {
        const days = i.options.getInteger("days") ?? 30;
        const member = await guild.members.fetch(i.user.id);
        const audience = this.audienceCanView(guild, i.channelId);
        const visible = new Set([...this.viewableBy(guild, member)].filter((id) => audience.has(id) && this.store.channelMode(id) === "full"));
        const file = this.chartFile(guild.id, visible, days);
        await i.reply(file ? { files: [file] } : { content: "Not enough numbers yet. Post things like \"skin 6/10\" or \"slept 7h\" and I'll chart them.", ephemeral: true });
        return;
      }
      case "export": {
        const member = await guild.members.fetch(i.user.id);
        const visible = this.viewableBy(guild, member);
        const lines: string[] = [`# Commonplace export — ${guild.name}`, ""];
        for (const c of [...new Set(this.store.channels(guild.id).map((c) => c.collection).filter(Boolean)), "other"]) {
          const entries = this.store.entriesIn(guild.id, c as string, 1000).filter((e) => visible.has(e.channel_id));
          if (!entries.length) continue;
          lines.push(`## ${collection(c as string)?.label ?? c}`, "");
          for (const e of entries) {
            lines.push(`- **${e.title}**${e.group_key ? ` (${e.group_key})` : ""} — ${e.summary} [link](${jumpLink(guild.id, e.channel_id, e.message_id)})`);
          }
          lines.push("");
        }
        const file = new AttachmentBuilder(Buffer.from(lines.join("\n")), { name: "commonplace-export.md" });
        await i.reply({ content: "Here's everything you can see, as a file you can hand to any AI.", files: [file], ephemeral: true });
        return;
      }
    }
  }

  // ───────────────────────── calendar + charts ─────────────────────────

  private humansWhoCanSee(guild: Guild, channelId: string): number {
    const ch = guild.channels.cache.get(channelId);
    return this.humans(guild).filter((mem) => ch?.permissionsFor(mem)?.has(PermissionFlagsBits.ViewChannel)).length;
  }

  /** Upcoming events from these people's connected calendars, as short lines. Empty if none. */
  private async calendarText(guildId: string, userIds: string[], days: number): Promise<string> {
    if (!this.calendar) return "";
    const conns = this.store.calendars(guildId).filter((c) => userIds.includes(c.user_id));
    const all = [];
    for (const c of conns) {
      try {
        const evs = await this.calendar.events(c.calendar_id, Date.now(), Date.now() + days * DAY);
        all.push(...evs.map((e) => ({ ...e, who: conns.length > 1 ? c.user_name : undefined })));
      } catch (err) {
        log(`calendar read failed for ${c.user_name}:`, (err as Error).message);
      }
    }
    return eventLines(all.sort((a, b) => a.start - b.start).slice(0, 30), this.config.timezone);
  }

  /** A chart of tracked numbers from these channels, or null if there's not enough to draw. */
  private chartFile(guildId: string, channels: Set<string>, days: number): AttachmentBuilder | null {
    const series = toSeries(this.store.metricsSince(guildId, Date.now() - days * DAY, channels));
    if (series.length === 0) return null;
    const png = chartPng(series, `Last ${days} days`, this.config.timezone);
    return new AttachmentBuilder(png, { name: "trends.png" });
  }

  // ───────────────────────── connector (Gemini app / Claude) ─────────────────────────

  private ownerContext(ownerId: string) {
    const guild = this.client.guilds.cache.find((g) => g.members.cache.has(ownerId));
    const member = guild?.members.cache.get(ownerId);
    if (!guild || !member) throw new Error("The connector owner isn't in any server with the bot.");
    // Save-only channels stay off-limits: the connector hands text to an AI app.
    const channels = [...this.viewableBy(guild, member)].filter((id) => this.store.channelMode(id) === "full");
    return { guild, member, channels };
  }

  async connectorSearch(ownerId: string, query: string): Promise<string> {
    const { guild, channels } = this.ownerContext(ownerId);
    const hits = this.store.search(searchQuery(query) || query, channels, 15);
    if (!hits.length) return "Nothing saved matches that.";
    const names = new Map(this.store.channels(guild.id).map((c) => [c.id, c.name]));
    return hits
      .map((h) => {
        const date = new Date(h.created_at).toISOString().slice(0, 10);
        const filed = h.title ? ` [${h.collection}: ${h.title}${h.summary ? ` — ${h.summary}` : ""}]` : "";
        return `- ${date} #${names.get(h.channel_id)} ${h.author_name}: ${h.content.slice(0, 400)}${filed}\n  ${jumpLink(guild.id, h.channel_id, h.message_id)}`;
      })
      .join("\n");
  }

  async connectorRecent(ownerId: string, collectionKey: string | null, days: number): Promise<string> {
    const { guild, channels } = this.ownerContext(ownerId);
    const allowed = new Set(channels);
    const entries = this.store.entriesSince(guild.id, Date.now() - days * DAY).filter((e) => allowed.has(e.channel_id) && (!collectionKey || e.collection === collectionKey));
    if (!entries.length) return "Nothing saved in that window.";
    return entries
      .slice(-60)
      .map((e) => `- [${e.collection}] ${e.title}${e.group_key ? ` (for ${e.group_key})` : ""}${e.summary ? ` — ${e.summary}` : ""} — ${jumpLink(guild.id, e.channel_id, e.message_id)}`)
      .join("\n");
  }

  async connectorReminders(ownerId: string): Promise<string> {
    const { guild, channels } = this.ownerContext(ownerId);
    const allowed = new Set(channels);
    const rs = this.store.upcomingReminders(guild.id, Date.now() + 30 * DAY).filter((r) => allowed.has(r.channel_id));
    const cal = await this.calendarText(guild.id, [ownerId], 14);
    const lines = rs.map((r) => `- ${new Date(r.due_at).toISOString()} ${r.text}${r.repeat ? ` (${r.repeat})` : ""}`).join("\n");
    return `Reminders:\n${lines || "(none)"}\n\nCalendar, next 2 weeks:\n${cal || "(not connected)"}`;
  }

  async connectorSave(ownerId: string, title: string, content: string, channelName: string | null): Promise<string> {
    const { guild, channels } = this.ownerContext(ownerId);
    const pick = (name: string) => this.store.channels(guild.id).find((c) => c.name === name.replace(/^#/, "") && channels.includes(c.id));
    const target = (channelName && pick(channelName)) || pick("inbox") || pick("general");
    const ch = target ? this.client.channels.cache.get(target.id) : null;
    if (!target || !ch?.isSendable()) return "I couldn't find a channel to post in. Try naming one, like inbox.";
    const body = `📝 **${title}**\n${content}`.slice(0, 1990);
    const sent = await ch.send({ content: `${body}\n_— saved from your AI chat_`, allowedMentions: { parse: [] } });
    // The bot ignores its own messages, so file this one directly, credited to the owner.
    const member = guild.members.cache.get(ownerId)!;
    this.store.saveMessage({
      id: sent.id, guild_id: guild.id, channel_id: ch.id, author_id: ownerId, author_name: member.displayName,
      content: `${title}\n${content}`, attachments: "[]", created_at: sent.createdTimestamp, reply_to: null,
    });
    this.enqueue(sent.id);
    return `Saved to #${target.name}: ${sent.url}`;
  }

  async connectorRemind(ownerId: string, text: string, whenIso: string, repeat: string | null): Promise<string> {
    const { guild } = this.ownerContext(ownerId);
    const at = Date.parse(whenIso);
    if (Number.isNaN(at) || at < Date.now() - 60_000) return "That time is in the past or unreadable. Use ISO 8601 with a time zone offset.";
    const rem = this.store.channels(guild.id).find((c) => c.name === "reminders");
    const channelId = rem?.id ?? this.store.channels(guild.id).find((c) => c.name === "inbox")?.id ?? guild.systemChannelId;
    if (!channelId) return "No channel to remind you in.";
    const ok = ["daily", "weekdays", "weekly", "monthly"].includes(repeat ?? "") ? repeat : null;
    this.store.addReminder({ guild_id: guild.id, user_id: ownerId, channel_id: channelId, text, due_at: at, repeat: ok, source_message_id: null });
    return `Reminder set for ${new Date(at).toISOString()}${ok ? `, repeating ${ok}` : ""}.`;
  }

  // ───────────────────────── small helpers ─────────────────────────

  private channelName(id: string): string {
    const ch = this.client.channels.cache.get(id);
    return ch && "name" in ch && ch.name ? ch.name : "unknown";
  }

  private homeChannel(guildId: string, coll: string): string | null {
    return this.store.channels(guildId).find((c) => c.collection === coll && c.mode === "full")?.id ?? null;
  }

  private async fetchMessage(channelId: string, messageId: string): Promise<Message | null> {
    const ch = this.client.channels.cache.get(channelId);
    if (!ch || !("messages" in ch)) return null;
    return ch.messages.fetch(messageId).catch(() => null);
  }

  private async deleteMessageById(channelId: string, messageId: string): Promise<void> {
    const m = await this.fetchMessage(channelId, messageId);
    await m?.delete().catch(() => {});
  }

  private friendlyError(err: unknown): string {
    if (err instanceof QuotaError) return "😮‍💨 I've used up today's free AI budget. Your stuff is saved; I'll catch up after midnight (Pacific).";
    log("error:", err);
    return "Something broke on my end. Your message is saved — I'll try again later.";
  }
}
