// The Discord side of the steward (steward.ts has the rules): the weekly tidy, new-channel checks,
// archive weeding, and /transfer, which moves every message from one channel or thread into another.
import {
  ActionRowBuilder,
  AuditLogEvent,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  type AnyThreadChannel,
  type ButtonInteraction,
  type CategoryChannel,
  type ChatInputCommandInteraction,
  type Client,
  type Guild,
  type GuildBasedChannel,
  type GuildChannel,
  type Message,
  type NewsChannel,
  type TextChannel,
} from "discord.js";
import { HQ_CHANNELS } from "./collections.js";
import type { Store } from "./db.js";
import { ARCHIVE, moveKeepingAccess, readServer, takeSnapshot, type Snapshot } from "./garden.js";
import { GUIDE_CHANNEL } from "./optimize.js";
import type { Routines } from "./routines.js";
import { CATEGORY_CAP, findDuplicates, planTidy, renderPrune, renderTidy, tidyIsEmpty, type Candidate, type Prune, type TidyPlan } from "./steward.js";
import { localClock } from "./time.js";

const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);
const DAY = 86_400_000;
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The hour on Sundays when the weekly tidy runs. Evening, so the week starts in the same shape. */
const TIDY_HOUR = 18;

export interface StewardHooks {
  timezone: string;
  /** Default days before a quiet channel archives. */
  quietDays: number;
  routines: Routines;
  /** Put the server back the way the last snapshot saw it. */
  undo(guild: Guild): Promise<string>;
}

type Movable = TextChannel | NewsChannel | AnyThreadChannel;

export class Steward {
  /** Channels being emptied right now, so a double tap can't start a second copy. */
  private moving = new Set<string>();

  constructor(
    private clientOf: () => Client,
    private store: Store,
    private hooks: StewardHooks,
  ) {}

  private get client(): Client {
    return this.clientOf();
  }

  // ───────────────────────── settings ─────────────────────────

  private flag(key: string, fallback: boolean): boolean {
    const v = this.store.getState(key);
    return v === null ? fallback : v === "1";
  }
  autoOn(guildId: string): boolean {
    return this.flag(`tidy:auto:${guildId}`, true);
  }
  checkNewOn(guildId: string): boolean {
    return this.flag(`tidy:checknew:${guildId}`, true);
  }
  quietDays(guildId: string): number {
    return Number(this.store.getState(`tidy:quiet:${guildId}`) ?? this.hooks.quietDays) || this.hooks.quietDays;
  }
  pins(guildId: string): Set<string> {
    return new Set(JSON.parse(this.store.getState(`tidy:pins:${guildId}`) ?? "[]") as string[]);
  }
  private setPins(guildId: string, pins: Set<string>): void {
    this.store.setState(`tidy:pins:${guildId}`, JSON.stringify([...pins]));
  }

  private archiveCategory(guild: Guild): CategoryChannel | undefined {
    return guild.channels.cache.find((c): c is CategoryChannel => c.type === ChannelType.GuildCategory && letters(c.name) === letters(ARCHIVE));
  }

  private async ensureArchive(guild: Guild): Promise<CategoryChannel> {
    const have = this.archiveCategory(guild);
    if (have) return have;
    const made = await guild.channels.create({ name: ARCHIVE, type: ChannelType.GuildCategory, reason: "Dodo: a place for quiet channels" });
    await made.setPosition(guild.channels.cache.filter((c) => c.type === ChannelType.GuildCategory).size - 1).catch(() => {});
    return made;
  }

  /** Move a channel into the archive, remembering where it lived so it can go back there. */
  private async toArchive(guild: Guild, ch: GuildChannel): Promise<void> {
    const archive = await this.ensureArchive(guild);
    if (ch.parentId && ch.parentId !== archive.id) this.store.setState(`tidy:home:${ch.id}`, ch.parentId);
    this.store.setState(`tidy:archived:${ch.id}`, String(Date.now()));
    await moveKeepingAccess(ch, archive.id);
  }

  // ───────────────────────── the weekly tidy ─────────────────────────

  /** What a tidy would do right now. */
  async plan(guild: Guild): Promise<TidyPlan> {
    await guild.channels.fetch();
    const modes = new Map(this.store.channels(guild.id).map((c) => [c.id, c.mode]));
    const { channels, categories } = await readServer(guild, modes);
    const now = Date.now();
    const recent = new Map<string, number>();
    // Thread messages count for the channel they're in.
    for (const [id, n] of this.store.messageCountsSince(guild.id, now - 30 * DAY)) {
      const live = guild.channels.cache.get(id);
      const key = live?.isThread() ? (live.parentId ?? id) : id;
      recent.set(key, (recent.get(key) ?? 0) + n);
    }
    // Channels Dodo doesn't save from still count as used when Discord saw a message lately.
    for (const c of channels) if (!recent.get(c.id) && c.lastActivity && now - c.lastActivity < 30 * DAY) recent.set(c.id, 1);
    const totals = this.store.messageCountsSince(guild.id, 0);
    const trackers = this.hooks.routines.trackerHomes(guild);
    const protect = new Set<string>(trackers.map((t) => t.channelId));
    const keepNames = new Set([...HQ_CHANNELS, GUIDE_CHANNEL, "screen-time", "daily-printout"]);
    for (const c of channels) {
      if (c.pinned || c.privateTo || keepNames.has(c.name) || c.name.startsWith("daily-printout")) protect.add(c.id);
    }
    const homes = new Map<string, string>();
    const archivedAt = new Map<string, number>();
    for (const r of this.store.statesLike("tidy:home:")) homes.set(r.key.slice(10), r.value);
    for (const r of this.store.statesLike("tidy:archived:")) archivedAt.set(r.key.slice(14), Number(r.value));
    const plan = planTidy({
      channels,
      categories,
      archiveId: this.archiveCategory(guild)?.id ?? null,
      now,
      quietDays: this.quietDays(guild.id),
      recent,
      totals,
      pins: this.pins(guild.id),
      protect,
      homes,
      archivedAt,
      trackers,
    });
    plan.prune = plan.prune.filter((p) => this.store.getState(`tidy:keep:${p.id}`) !== "1");
    return plan;
  }

  /** Carry out the moves (never the weeding). One snapshot first, so the usual Undo puts everything back. */
  async apply(guild: Guild, plan: TidyPlan): Promise<string[]> {
    const errors: string[] = [];
    const step = async (what: string, fn: () => Promise<unknown>) => {
      try {
        await fn();
      } catch (err) {
        errors.push(`${what}: ${(err as Error).message}`);
      }
    };
    await guild.channels.fetch();
    const snap: Snapshot = takeSnapshot(guild);
    const snapId = this.store.saveSnapshot(guild.id, JSON.stringify(snap));
    try {
      for (const r of plan.revive) {
        await step(`bring back #${r.name}`, async () => {
          const ch = guild.channels.cache.get(r.id) as GuildChannel | undefined;
          if (!ch || !guild.channels.cache.has(r.to)) return;
          await moveKeepingAccess(ch, r.to);
          this.clearState(r.id);
        });
      }
      for (const a of plan.archive) {
        await step(`archive #${a.name}`, async () => {
          const ch = guild.channels.cache.get(a.id) as GuildChannel | undefined;
          if (ch) await this.toArchive(guild, ch);
        });
      }
      for (const r of plan.reorder) {
        await step(`order ${r.categoryName}`, async () => {
          const ids = r.order.filter((id) => guild.channels.cache.get(id)?.parentId === r.categoryId);
          await guild.channels.setPositions(ids.map((id, position) => ({ channel: id, position })));
        });
      }
      // The archive reads newest first, so what's been dead longest sinks out of sight.
      const archive = this.archiveCategory(guild);
      if (archive && (plan.archive.length || plan.revive.length)) {
        await step("order the archive", async () => {
          const kids = [...guild.channels.cache.filter((c) => c.parentId === archive.id && !c.isThread()).values()];
          const when = (id: string) => Number(this.store.getState(`tidy:archived:${id}`) ?? 0);
          kids.sort((a, b) => when(b.id) - when(a.id));
          await guild.channels.setPositions(kids.map((c, position) => ({ channel: c.id, position })));
        });
      }
    } finally {
      this.store.updateSnapshot(snapId, JSON.stringify(snap));
    }
    return errors;
  }

  /** Runs every minute; on Sunday evening tidies each server that has auto-tidy on and tells its owner what moved. */
  async tick(): Promise<void> {
    const clock = localClock(this.hooks.timezone);
    if (clock.weekday !== 0 || clock.hour !== TIDY_HOUR) return;
    for (const guild of this.client.guilds.cache.values()) {
      const key = `tidy:ran:${guild.id}`;
      if (this.store.getState(key) === clock.date || !this.autoOn(guild.id)) continue;
      this.store.setState(key, clock.date);
      await this.weekly(guild).catch((e) => log("weekly tidy error", e));
    }
  }

  private async weekly(guild: Guild): Promise<void> {
    if (!guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) return;
    const plan = await this.plan(guild);
    const moved = !tidyIsEmpty(plan);
    const pruneKey = plan.prune.map((p) => p.id).sort().join(",");
    const newWeeds = pruneKey && this.store.getState(`tidy:pruned:${guild.id}`) !== pruneKey;
    if (!moved && !newWeeds) return;
    const errors = moved ? await this.apply(guild, plan) : [];
    if (newWeeds) this.store.setState(`tidy:pruned:${guild.id}`, pruneKey);
    const admin = this.store.getState(`tidy:admin:${guild.id}`) ?? guild.ownerId;
    const user = await this.client.users.fetch(admin).catch(() => null);
    const text = [moved ? renderTidy(plan, true) : renderPrune(plan.prune), ...errorLines(errors)].join("\n").slice(0, 1990);
    await user?.send({ content: text, components: this.resultRows(guild.id, moved, plan.prune.length), allowedMentions: { parse: [] } }).catch(() => {});
    log(`Weekly tidy in ${guild.name}: ${plan.archive.length} archived, ${plan.revive.length} back, ${plan.reorder.length} categories reordered`);
  }

  private resultRows(guildId: string, undo: boolean, weeds: number) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    if (undo) row.addComponents(new ButtonBuilder().setCustomId(`td:undo:${guildId}`).setLabel("Undo").setEmoji("↩️").setStyle(ButtonStyle.Secondary));
    if (weeds) row.addComponents(new ButtonBuilder().setCustomId(`td:prune:${guildId}`).setLabel(`Weed the archive (${weeds})`).setEmoji("🪴").setStyle(ButtonStyle.Primary));
    row.addComponents(new ButtonBuilder().setCustomId(`td:settings:${guildId}`).setLabel("Settings").setEmoji("⚙️").setStyle(ButtonStyle.Secondary));
    return [row];
  }

  // ───────────────────────── archive weeding ─────────────────────────

  private pruneView(guild: Guild, list: Prune[]) {
    const items = list.filter((p) => guild.channels.cache.has(p.id)).slice(0, 8);
    const rows: ActionRowBuilder<ButtonBuilder>[] = [];
    for (let n = 0; n < items.length; n += 2) {
      const row = new ActionRowBuilder<ButtonBuilder>();
      for (const [k, p] of items.slice(n, n + 2).entries()) {
        const label = p.action === "merge" ? `${n + k + 1}. Merge #${p.name} → #${p.into!.name}` : `${n + k + 1}. Delete #${p.name}`;
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(p.action === "merge" ? `td:pm:${guild.id}:${p.id}:${p.into!.id}` : `td:pd:${guild.id}:${p.id}`)
            .setLabel(label.slice(0, 80))
            .setStyle(p.action === "merge" ? ButtonStyle.Primary : ButtonStyle.Danger),
        );
      }
      rows.push(row);
    }
    if (items.length) {
      rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`td:pkeep:${guild.id}`).setLabel("Keep the rest, stop asking").setStyle(ButtonStyle.Secondary)));
    }
    return { content: renderPrune(items), components: rows };
  }

  // ───────────────────────── new channels ─────────────────────────

  /** A channel someone just made: if it repeats one you already have, say so before it grows. */
  async onChannelCreate(ch: GuildBasedChannel): Promise<void> {
    if (ch.type !== ChannelType.GuildText && ch.type !== ChannelType.GuildForum) return;
    const guild = ch.guild;
    if (!this.checkNewOn(guild.id)) return;
    await sleep(4000); // let Discord settle (and let a bot that made it finish what it's doing)
    if (!guild.channels.cache.has(ch.id)) return;
    // Channels made by Dodo or another bot aren't someone's new idea.
    const audit = await guild.fetchAuditLogs({ type: AuditLogEvent.ChannelCreate, limit: 6 }).catch(() => null);
    const entry = audit?.entries.find((e) => (e.target as { id?: string } | null)?.id === ch.id);
    if (entry?.executor?.bot) return;
    if (!audit) {
      // Can't see the audit log: skip channels Dodo itself just made (check-in logs, tidy-ups, kits).
      const snap = this.store.latestSnapshot(guild.id);
      const made = snap && Date.now() - snap.at < 10 * 60_000 && (JSON.parse(snap.data) as Snapshot).created.channels.includes(ch.id);
      if (made || this.store.getState(`ck-made:${ch.id}`)) return;
    }

    const archiveId = this.archiveCategory(guild)?.id;
    const totals = this.store.messageCountsSince(guild.id, 0);
    const others: Candidate[] = guild.channels.cache
      .filter((c) => (c.type === ChannelType.GuildText || c.type === ChannelType.GuildForum) && c.id !== ch.id)
      .filter((c) => this.store.getState(`tidy:distinct:${ch.id}:${c.id}`) !== "1")
      .map((c) => ({ id: c.id, name: c.name, archived: (c as GuildChannel).parentId === archiveId, messages: totals.get(c.id) ?? 0 }));
    const matches = findDuplicates(ch.name, ch.id, others, this.hooks.routines.trackerHomes(guild)).slice(0, 2);
    if (!matches.length || ch.type !== ChannelType.GuildText) return;
    const lines = [
      `🧐 **Quick check before #${ch.name} grows.** It looks a lot like:`,
      ...matches.map((m) => `• <#${m.id}>${m.archived ? ` (in the archive, ${totals.get(m.id) ?? 0} messages)` : ""}: ${m.why}`),
      "",
      "One home per thing keeps everything where you expect it, and stops the archive filling with half-used channels.",
      "_Anything already posted here moves over with it._",
    ];
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (const m of matches) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`td:dup:${m.archived ? "revive" : "use"}:${ch.id}:${m.id}`)
          .setLabel((m.archived ? `Bring back #${m.name} instead` : `Use #${m.name} instead`).slice(0, 80))
          .setEmoji(m.archived ? "♻️" : "👉")
          .setStyle(ButtonStyle.Primary),
      );
    }
    row.addComponents(new ButtonBuilder().setCustomId(`td:dup:keep:${ch.id}:${matches.map((m) => m.id).join(".")}`).setLabel(`Keep #${ch.name}`.slice(0, 80)).setStyle(ButtonStyle.Secondary));
    await ch.send({ content: lines.join("\n"), components: [row], allowedMentions: { parse: [] } }).catch(() => {});
  }

  // ───────────────────────── moving messages ─────────────────────────

  /** Every message in a channel or thread, oldest first. Dodo's own cards from this feature are left out. */
  private async allMessages(ch: Movable): Promise<Message[]> {
    const out: Message[] = [];
    let before: string | undefined;
    for (;;) {
      const batch = await ch.messages.fetch({ limit: 100, before });
      if (!batch.size) break;
      out.push(...batch.values());
      before = batch.last()!.id;
      if (batch.size < 100) break;
    }
    const me = this.client.user?.id;
    return out
      .filter((m) => !m.system && !(m.author.id === me && m.components.some((r) => "components" in r && r.components.some((c) => "customId" in c && c.customId?.startsWith("td:")))))
      .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
  }

  private async threadsOf(ch: Movable): Promise<AnyThreadChannel[]> {
    if (ch.isThread()) return [];
    const active = await ch.threads.fetchActive().catch(() => null);
    const archived = await ch.threads.fetchArchived({ limit: 100 }).catch(() => null);
    const all = new Map<string, AnyThreadChannel>();
    for (const t of active?.threads.values() ?? []) all.set(t.id, t);
    for (const t of archived?.threads.values() ?? []) all.set(t.id, t);
    return [...all.values()].sort((a, b) => (a.createdTimestamp ?? 0) - (b.createdTimestamp ?? 0));
  }

  /** Forward one message; if Discord won't forward it, post a copy with its author, date and files. */
  private async carry(m: Message, to: Movable): Promise<boolean> {
    try {
      await m.forward(to);
      return true;
    } catch {
      const who = m.member?.displayName ?? m.author.displayName ?? m.author.username;
      const files = [...m.attachments.values()].filter((a) => a.size <= 10 * 1024 * 1024).map((a) => ({ attachment: a.url, name: a.name }));
      const content = `-# ${who} · <t:${Math.floor(m.createdTimestamp / 1000)}:f>\n${m.content}`.slice(0, 2000);
      if (!m.content.trim() && !files.length) return false;
      await to.send({ content, files, allowedMentions: { parse: [] } }).catch(() => null);
      return true;
    }
  }

  /**
   * Move every message (and every thread) from one channel or thread into another, oldest first, as forwarded
   * messages that keep their original date. Threads come along as threads of the same name. Nothing is deleted.
   */
  async transfer(from: Movable, to: Movable, progress: (done: number, total: number) => Promise<void>): Promise<{ moved: number; failed: number; threads: number; imported: { label: string; n: number }[] }> {
    if (this.moving.has(from.id)) throw new Error(`#${from.name} is already being moved.`);
    this.moving.add(from.id);
    try {
      const guild = from.guild;
      const main = await this.allMessages(from);
      const threads = await this.threadsOf(from);
      const threadMsgs = new Map<string, Message[]>();
      for (const t of threads) threadMsgs.set(t.id, await this.allMessages(t));
      const total = main.length + [...threadMsgs.values()].reduce((n, l) => n + l.length, 0);
      const span = (list: Message[]) => (list.length ? `${fmtDay(list[0]!.createdTimestamp)} – ${fmtDay(list[list.length - 1]!.createdTimestamp)}` : "");
      let moved = 0;
      let failed = 0;
      const tick = async () => {
        if ((moved + failed) % 10 === 0) await progress(moved + failed, total).catch(() => {});
      };
      const authors = new Set(main.filter((m) => !m.author.bot).map((m) => m.author.id));
      await to.send({ content: `📦 **Moved here from #${from.name}** · ${main.length} message${main.length === 1 ? "" : "s"}${main.length ? ` · ${span(main)}` : ""}`, allowedMentions: { parse: [] } });
      let lastAuthor = "";
      for (const m of main) {
        if (authors.size > 1 && !m.author.bot && m.author.id !== lastAuthor) {
          await to.send({ content: `-# ${m.member?.displayName ?? m.author.username}`, allowedMentions: { parse: [] } }).catch(() => {});
        }
        lastAuthor = m.author.id;
        if (await this.carry(m, to)) moved++;
        else failed++;
        await tick();
      }
      // Threads: into a thread of the same name (made if needed); into a thread, a header and then its messages.
      let threadCount = 0;
      for (const t of threads) {
        const list = threadMsgs.get(t.id) ?? [];
        if (!list.length) continue;
        let target: Movable = to;
        if (!to.isThread() && "threads" in to) {
          const existing = (await to.threads.fetchActive().catch(() => null))?.threads.find((x) => x.name === t.name);
          target = existing ?? (await to.threads.create({ name: t.name, reason: `Dodo: moved from #${from.name}` }));
        } else {
          await to.send({ content: `🧵 **From the thread “${t.name}”**`, allowedMentions: { parse: [] } });
        }
        if (target !== to) await target.send({ content: `📦 **Moved here from #${from.name} › ${t.name}** · ${list.length} messages · ${span(list)}`, allowedMentions: { parse: [] } });
        for (const m of list) {
          if (await this.carry(m, target)) moved++;
          else failed++;
          await tick();
        }
        this.store.moveChannelMessages(t.id, target.id);
        threadCount++;
      }
      // What Dodo saved, and any check-in that logged there, now belong to the new home.
      this.store.moveChannelMessages(from.id, to.id);
      const imported: { label: string; n: number }[] = [];
      for (const tr of this.hooks.routines.trackersIn(guild, from.id)) {
        const r = await this.hooks.routines.pointTracker(guild, tr.id, to.id);
        imported.push({ label: `${tr.emoji} ${tr.name}`, n: r?.imported ?? 0 });
      }
      await progress(total, total).catch(() => {});
      log(`Moved ${moved} messages and ${threadCount} threads from #${from.name} to #${to.name} in ${guild.name}`);
      return { moved, failed, threads: threadCount, imported };
    } finally {
      this.moving.delete(from.id);
    }
  }

  // ───────────────────────── commands ─────────────────────────

  async runCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    if (i.commandName === "transfer") return this.transferPreview(i);
    this.store.setState(`tidy:admin:${guild.id}`, i.user.id);
    const sub = i.options.getSubcommand();
    switch (sub) {
      case "now": {
        await i.deferReply({ ephemeral: true });
        const plan = await this.plan(guild);
        const rows: ActionRowBuilder<ButtonBuilder>[] = [];
        if (!tidyIsEmpty(plan)) {
          rows.push(
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder().setCustomId(`td:go:${guild.id}`).setLabel("Do it").setEmoji("🧹").setStyle(ButtonStyle.Primary),
              new ButtonBuilder().setCustomId(`td:cancel:${guild.id}`).setLabel("Not now").setStyle(ButtonStyle.Secondary),
            ),
          );
        }
        if (plan.prune.length) rows.push(this.resultRows(guild.id, false, plan.prune.length)[0]!);
        const when = this.autoOn(guild.id) ? "\n_I do this by myself every Sunday evening and DM you what moved. `/server tidy settings` changes that._" : "";
        return void i.editReply({ content: `${renderTidy(plan, false)}${when}`.slice(0, 1990), components: rows });
      }
      case "archive": {
        await i.deferReply({ ephemeral: true });
        const plan = await this.plan(guild);
        return void i.editReply(this.pruneView(guild, plan.prune));
      }
      case "pin":
      case "unpin": {
        const ch = i.options.getChannel("channel", true);
        const pins = this.pins(guild.id);
        if (sub === "pin") pins.add(ch.id);
        else pins.delete(ch.id);
        this.setPins(guild.id, pins);
        return void i.reply({
          content: sub === "pin" ? `📌 <#${ch.id}> stays exactly where it is and never goes to the archive.` : `<#${ch.id}> moves with use again.`,
          ephemeral: true,
        });
      }
      case "settings": {
        const auto = i.options.getBoolean("auto");
        const quiet = i.options.getInteger("quiet_days");
        const check = i.options.getBoolean("check_new");
        if (auto !== null) this.store.setState(`tidy:auto:${guild.id}`, auto ? "1" : "0");
        if (quiet !== null) this.store.setState(`tidy:quiet:${guild.id}`, String(quiet));
        if (check !== null) this.store.setState(`tidy:checknew:${guild.id}`, check ? "1" : "0");
        return void i.reply({ content: this.settingsText(guild), ephemeral: true });
      }
    }
  }

  private settingsText(guild: Guild): string {
    const pins = [...this.pins(guild.id)].filter((id) => guild.channels.cache.has(id));
    return [
      "⚙️ **Tidy settings**",
      `• Weekly tidy: **${this.autoOn(guild.id) ? "on" : "off"}** (Sundays around ${TIDY_HOUR > 12 ? TIDY_HOUR - 12 : TIDY_HOUR} PM, DMs you what moved, one tap undoes it)`,
      `• A channel archives after **${this.quietDays(guild.id)} days** without a message (never pinned ones, check-in logs or Dodo's own)`,
      `• New-channel check: **${this.checkNewOn(guild.id) ? "on" : "off"}**`,
      `• Pinned: ${pins.length ? pins.map((id) => `<#${id}>`).join(" ") : "none (`/server tidy pin`)"}`,
      "_Change any of it with `/server tidy settings`._",
    ].join("\n");
  }

  private movable(ch: unknown): ch is Movable {
    const c = ch as GuildBasedChannel | null;
    return !!c && [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread, ChannelType.PrivateThread, ChannelType.AnnouncementThread].includes(c.type);
  }

  private async transferPreview(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const from = guild.channels.cache.get(i.options.getChannel("from", true).id) ?? (await guild.channels.fetch(i.options.getChannel("from", true).id).catch(() => null));
    const to = guild.channels.cache.get(i.options.getChannel("to", true).id) ?? (await guild.channels.fetch(i.options.getChannel("to", true).id).catch(() => null));
    if (!this.movable(from) || !this.movable(to)) return void i.reply({ content: "Pick a text channel or thread for both.", ephemeral: true });
    if (from.id === to.id) return void i.reply({ content: "Those are the same channel.", ephemeral: true });
    if (to.isThread() && to.parentId === from.id) return void i.reply({ content: `That thread lives inside #${from.name}, so it would go when #${from.name} does. Pick a channel outside it.`, ephemeral: true });
    const problem = this.cantMove(from, to);
    if (problem) return void i.reply({ content: `⚠️ ${problem}`, ephemeral: true });
    await i.deferReply({ ephemeral: true });
    await i.editReply(await this.transferCard(from, to));
  }

  private cantMove(from: Movable, to: Movable): string | null {
    const me = from.guild.members.me!;
    if (!from.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) return `I can't read #${from.name}. Give Dodo **View Channel** and **Read Message History** there.`;
    const need = to.isThread() ? [PermissionFlagsBits.SendMessagesInThreads] : [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.SendMessagesInThreads];
    if (!to.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel, ...need])) return `I can't post in #${to.name}. Give Dodo **Send Messages** and **Create Public Threads** there.`;
    return null;
  }

  private async transferCard(from: Movable, to: Movable) {
    const msgs = await this.allMessages(from);
    const threads = (await this.threadsOf(from)).filter((t) => (t.messageCount ?? 1) > 0);
    const trackers = this.hooks.routines.trackersIn(from.guild, from.id);
    const lines = [
      `📦 **Move ${msgs.length} message${msgs.length === 1 ? "" : "s"}${threads.length ? ` and ${threads.length} thread${threads.length === 1 ? "" : "s"} (${threads.map((t) => `“${t.name}”`).join(", ")})` : ""} from <#${from.id}> into <#${to.id}>?**`,
      "They arrive oldest first as forwarded messages, each keeping its original date, under a “Moved here from” line. Threads come along as threads.",
      ...trackers.map((tr) => `${tr.emoji} ${tr.name} check-ins will log in <#${to.id}> from now on, and its earlier lines there get added to your chart.`),
      "Nothing is deleted. After it's done you choose whether to delete, archive or keep the old one.",
    ];
    return {
      content: lines.join("\n").slice(0, 1990),
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`td:tx:${from.id}:${to.id}`).setLabel("Move them").setEmoji("📦").setStyle(ButtonStyle.Primary).setDisabled(!msgs.length && !threads.length),
          new ButtonBuilder().setCustomId(`td:cancel:${from.guild.id}`).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
        ),
      ],
    };
  }

  /** Run a transfer from a button, showing progress, and end on "what about the old one?". */
  private async runTransfer(i: ButtonInteraction, from: Movable, to: Movable, then: "ask" | "delete"): Promise<void> {
    const problem = this.cantMove(from, to);
    if (problem) return void i.followUp({ content: `⚠️ ${problem}`, ephemeral: true });
    const started = Date.now();
    const show = async (text: string, components: ActionRowBuilder<ButtonBuilder>[] = []) => {
      // An interaction can be edited for 15 minutes; a huge move finishes by DM instead.
      if (Date.now() - started < 14 * 60_000) await i.editReply({ content: text, components });
      else await i.user.send({ content: text, components }).catch(() => {});
    };
    await show(`📦 Moving #${from.name} into #${to.name}…`);
    const result = await this.transfer(from, to, (done, total) => show(`📦 Moving #${from.name} into #${to.name}… **${done}/${total}**`));
    const lines = [
      `✅ **Moved ${result.moved} message${result.moved === 1 ? "" : "s"}${result.threads ? ` and ${result.threads} thread${result.threads === 1 ? "" : "s"}` : ""} into <#${to.id}>.**`,
      result.failed ? `⚠️ ${result.failed} couldn't be moved (empty or system messages).` : "",
      ...result.imported.map((x) => `${x.label} now logs in <#${to.id}>${x.n ? `, and ${x.n} earlier entr${x.n === 1 ? "y was" : "ies were"} added to your chart` : ""}.`),
    ].filter(Boolean);
    if (then === "delete") {
      await from.delete(`Dodo: merged into #${to.name}`).catch((e) => lines.push(`⚠️ I couldn't delete #${from.name}: ${(e as Error).message}`));
      if (!from.isThread()) this.clearState(from.id);
      lines.push(`🗑️ Deleted #${from.name}. Dodo's saved copy of it stays searchable.`);
      return show(lines.join("\n"));
    }
    lines.push(`What about **#${from.name}** now?`);
    await show(lines.join("\n"), [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`td:del:${from.id}`).setLabel(`Delete #${from.name}`.slice(0, 80)).setEmoji("🗑️").setStyle(ButtonStyle.Danger),
        ...(from.isThread() ? [] : [new ButtonBuilder().setCustomId(`td:arch:${from.id}`).setLabel("Archive it").setEmoji("🗄️").setStyle(ButtonStyle.Secondary)]),
        new ButtonBuilder().setCustomId(`td:done:${from.id}`).setLabel("Keep it").setStyle(ButtonStyle.Secondary),
      ),
    ]);
  }

  private clearState(channelId: string): void {
    this.store.setState(`tidy:home:${channelId}`, "");
    this.store.setState(`tidy:archived:${channelId}`, "");
  }

  private confirmDelete(id: string, name: string, extra: string, yesId: string, backId: string) {
    return {
      content: `🗑️ **Delete #${name} for good?** Discord can't bring it back.${extra}`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(yesId).setLabel(`Yes, delete #${name}`.slice(0, 80)).setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId(backId).setLabel("No, keep it").setStyle(ButtonStyle.Secondary),
        ),
      ],
    };
  }

  // ───────────────────────── buttons ─────────────────────────

  async onButton(i: ButtonInteraction): Promise<void> {
    const [, action, a, b, c] = i.customId.split(":") as [string, string, string, string?, string?];
    const guildFor = (id: string) => this.client.guilds.cache.get(id) ?? null;
    const channel = async (id: string) => {
      const g = i.guild ?? this.client.guilds.cache.find((x) => x.channels.cache.has(id));
      return (g?.channels.cache.get(id) ?? (await this.client.channels.fetch(id).catch(() => null))) as GuildBasedChannel | null;
    };
    const canManage = async (guild: Guild) => {
      const m = await guild.members.fetch(i.user.id).catch(() => null);
      return Boolean(m?.permissions.has(PermissionFlagsBits.ManageChannels));
    };
    const deny = () => i.reply({ content: "Only people who can manage channels can do that.", ephemeral: true });

    switch (action) {
      case "cancel":
        return void i.update({ content: "👍 Left everything as it is.", components: [] });
      case "go": {
        const guild = guildFor(a);
        if (!guild || !(await canManage(guild))) return void deny();
        await i.update({ content: "🧹 Tidying…", components: [] });
        const plan = await this.plan(guild);
        const errors = await this.apply(guild, plan);
        return void i.editReply({ content: [renderTidy(plan, true), ...errorLines(errors)].join("\n").slice(0, 1990), components: this.resultRows(guild.id, !tidyIsEmpty(plan), plan.prune.length) });
      }
      case "undo": {
        const guild = guildFor(a);
        if (!guild || !(await canManage(guild))) return void deny();
        await i.update({ content: "↩️ Putting things back…", components: [] });
        return void i.editReply({ content: await this.hooks.undo(guild) });
      }
      case "settings": {
        const guild = guildFor(a);
        if (!guild) return;
        return void i.reply({ content: this.settingsText(guild), ephemeral: !!i.guild });
      }
      case "prune": {
        const guild = guildFor(a);
        if (!guild || !(await canManage(guild))) return void deny();
        await i.deferReply({ ephemeral: !!i.guild });
        const plan = await this.plan(guild);
        return void i.editReply(this.pruneView(guild, plan.prune));
      }
      case "pkeep": {
        const guild = guildFor(a);
        if (!guild || !(await canManage(guild))) return void deny();
        const plan = await this.plan(guild);
        for (const p of plan.prune) this.store.setState(`tidy:keep:${p.id}`, "1");
        return void i.update({ content: `👍 Keeping ${plan.prune.length} archived channel${plan.prune.length === 1 ? "" : "s"}. I won't ask about them again.`, components: [] });
      }
      case "pd": {
        // Delete an archived channel: ask once more first.
        const guild = guildFor(a);
        const ch = await channel(b!);
        if (!guild || !ch || !(await canManage(guild))) return void (ch ? deny() : i.update({ content: "That channel is already gone.", components: [] }));
        const n = this.store.messageCountsSince(guild.id, 0).get(ch.id) ?? 0;
        return void i.update(this.confirmDelete(ch.id, ch.name, n ? ` It has ${n} message${n === 1 ? "" : "s"}; Dodo's saved copy stays searchable.` : " It's empty.", `td:pdy:${guild.id}:${ch.id}`, `td:prune:${guild.id}`));
      }
      case "pdy": {
        const guild = guildFor(a);
        const ch = await channel(b!);
        if (!guild || !(await canManage(guild))) return void deny();
        if (ch) {
          const name = ch.name;
          await ch.delete("Dodo: archive weeding");
          this.clearState(ch.id);
          await i.update({ content: `🗑️ Deleted #${name}.`, components: [] });
        } else await i.update({ content: "That channel is already gone.", components: [] });
        return;
      }
      case "pm": {
        // Merge an archived channel into its live twin: confirm, then move everything and delete it.
        const guild = guildFor(a);
        const from = await channel(b!);
        const to = await channel(c!);
        if (!guild || !(await canManage(guild))) return void deny();
        if (!this.movable(from) || !this.movable(to)) return void i.update({ content: "One of those channels is gone.", components: [] });
        return void i.update({
          content: `📦 **Merge #${from.name} into #${to.name}?** Every message moves over first (oldest first, original dates kept), then #${from.name} is deleted.`,
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder().setCustomId(`td:pmy:${from.id}:${to.id}`).setLabel(`Merge and delete #${from.name}`.slice(0, 80)).setStyle(ButtonStyle.Danger),
              new ButtonBuilder().setCustomId(`td:prune:${guild.id}`).setLabel("Back").setStyle(ButtonStyle.Secondary),
            ),
          ],
        });
      }
      case "pmy":
      case "tx": {
        const from = await channel(a);
        const to = await channel(b!);
        if (!this.movable(from) || !this.movable(to)) return void i.update({ content: "One of those channels is gone.", components: [] });
        if (!(await canManage(from.guild))) return void deny();
        await i.update({ content: `📦 Starting…`, components: [] });
        return this.runTransfer(i, from, to, action === "pmy" ? "delete" : "ask");
      }
      case "del": {
        const ch = await channel(a);
        if (!ch) return void i.update({ content: "That channel is already gone.", components: [] });
        if (!(await canManage(ch.guild))) return void deny();
        return void i.update(this.confirmDelete(ch.id, ch.name, " Its messages are safe in their new home.", `td:dely:${ch.id}`, `td:done:${ch.id}`));
      }
      case "dely": {
        const ch = await channel(a);
        if (!ch) return void i.update({ content: "That channel is already gone.", components: [] });
        if (!(await canManage(ch.guild))) return void deny();
        const name = ch.name;
        await ch.delete("Dodo: moved into another channel");
        this.clearState(ch.id);
        return void i.update({ content: `🗑️ Deleted #${name}. Everything it held lives in its new home.`, components: [] });
      }
      case "arch": {
        const ch = await channel(a);
        if (!ch || ch.isThread()) return void i.update({ content: "That channel is already gone.", components: [] });
        if (!(await canManage(ch.guild))) return void deny();
        await this.toArchive(ch.guild, ch as GuildChannel);
        return void i.update({ content: `🗄️ #${ch.name} is in the archive. If it stays empty, the weekly tidy will offer to delete it.`, components: [] });
      }
      case "done":
        return void i.update({ content: "👍 Kept it as it is.", components: [] });
      case "dup":
        return this.onDuplicateButton(i, a, b!, c!);
    }
  }

  private async onDuplicateButton(i: ButtonInteraction, choice: string, newId: string, matchIds: string): Promise<void> {
    const guild = i.guild;
    if (!guild) return;
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    if (!member?.permissions.has(PermissionFlagsBits.ManageChannels)) return void i.reply({ content: "Only people who can manage channels can do that.", ephemeral: true });
    const fresh = guild.channels.cache.get(newId);
    if (choice === "keep") {
      for (const id of matchIds.split(".")) this.store.setState(`tidy:distinct:${newId}:${id}`, "1");
      return void i.update({ content: `👍 Keeping #${fresh?.name ?? "this channel"}. I won't bring it up again.`, components: [] });
    }
    const home = guild.channels.cache.get(matchIds);
    if (!this.movable(fresh) || !this.movable(home)) return void i.update({ content: "One of those channels is gone.", components: [] });
    await i.update({ content: `👉 Moving over to #${home.name}…`, components: [] });
    if (choice === "revive" && !home.isThread()) {
      // Back from the archive, into the spot the new channel took.
      await moveKeepingAccess(home as GuildChannel, (fresh as GuildChannel).parentId).catch(() => {});
      await (home as TextChannel).setPosition((fresh as TextChannel).position).catch(() => {});
      this.clearState(home.id);
    }
    const posted = (await this.allMessages(fresh)).filter((m) => m.author.id !== this.client.user?.id);
    if (posted.length) await this.transfer(fresh, home, async () => {}).catch((e) => log("duplicate move error", e));
    await i.user.send({ content: `👉 Using <#${home.id}>${choice === "revive" ? ", back from the archive" : ""}. I removed the new #${fresh.name}${posted.length ? ` after moving its ${posted.length} message${posted.length === 1 ? "" : "s"} over` : ""}.`, allowedMentions: { parse: [] } }).catch(() => {});
    await fresh.delete("Dodo: repeated an existing channel").catch(() => {});
  }
}

function fmtDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function errorLines(errors: string[]): string[] {
  if (!errors.length) return [];
  return [`⚠️ ${errors.length} step${errors.length === 1 ? "" : "s"} didn't work (Dodo needs **Manage Channels**):`, ...errors.slice(0, 4).map((e) => `• ${e}`)];
}

export { CATEGORY_CAP };
