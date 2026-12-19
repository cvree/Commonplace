// The Discord side of daily check-ins and the "pick your routines" role menu.
// bot.ts hands over reactions, DMs, buttons, forms and /checkin; everything else lives here.
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type StringSelectMenuInteraction,
  type CategoryChannel,
  type ChatInputCommandInteraction,
  type Client,
  type Guild,
  type GuildMember,
  type Message,
  type MessageReaction,
  type ModalSubmitInteraction,
  type PartialGuildMember,
  type PartialMessageReaction,
  type PartialUser,
  type TextChannel,
  type User,
} from "discord.js";
import {
  BUILTIN_TRACKERS,
  CheckinStore,
  describeDraft,
  draftFromForm,
  findClock,
  hhmm,
  TIME_AGO,
  agoLabel,
  daysLoggedThisWeek,
  quickLabel,
  quickValues,
  recentAnswers,
  minutesOf,
  nextTrackerSuggestion,
  parseAnswer,
  perDay,
  prettyTime,
  shouldAsk,
  sparkline,
  takenAt,
  trackerFromDraft,
  trendLine,
  valueText,
  type Answer,
  type CheckinLog,
  type CustomDraft,
  type Tracker,
} from "./checkins.js";
import type { CheckinWeek } from "./recap.js";
import { area as areaOf, collection as collectionOf, collectionForChannel } from "./collections.js";
import type { Store } from "./db.js";
import { sectionCategoryName, sectionOfCategory, ARCHIVE } from "./garden.js";
import { parseTime, localTime } from "./life/guides.js";
import { datedLine, nameWords } from "./steward.js";
import { addDays } from "./life/schedule.js";
import { chartPng } from "./charts.js";
import { localClock, discordTime } from "./time.js";
import { trackerCard, type Card } from "./setup.js";
import { FEATURES, PLUS, featureItem, itemFor, pickerPosts, postEmbed, postReactions, roleName, trackerItem, type PickItem, type PickerPost } from "./roles.js";

const localDay = (timeZone: string, at: number) => localClock(timeZone, new Date(at)).date;

/** A line that starts with a check-in's name: "weight 178.6", "Weight: 178.6". */
function startsWithName(text: string, tr: Tracker): boolean {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^\\s*(${esc(tr.name)}|${esc(tr.id)})(?![a-z])`, "i").test(text);
}

const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);

/** What bot.ts does when a Dodo feature (not a check-in) is picked from the menu. */
export interface RoutineHooks {
  timezone: string;
  morningHour: number;
  /** Switch a feature on or off for someone. Returns a short line and the setup card for their DM. */
  feature(guild: Guild, member: GuildMember, key: string, on: boolean): Promise<FeatureDM>;
  featureOn(guildId: string, userId: string, key: string): boolean;
  /** Optional parts the server has set up (a feature with `needs` is hidden until then). */
  enabled?: { fitbit?: boolean };
}

/** What a feature sends when it's switched: a line (for slash replies) and the card for the DM. */
export interface FeatureDM {
  text: string;
  card?: Card;
}

interface PickerState {
  channelId: string;
  /** slot → message id */
  msgs: Record<string, string>;
}

interface AskRef {
  g: string;
  u: string;
  t: string;
  day: string;
}

/** Example answers, so the ask shows exactly what to type. */
const EXAMPLE: Record<string, string> = { weight: "182.4 at 7:10am", sleep: "7.5, woke 6:45am", water: "8", meds: "yes 9am", workout: "ran 2 miles, 25 min", mood: "7", journal: "Long day, good dinner with Sam." };

function example(tr: Tracker): string {
  if (EXAMPLE[tr.id] && tr.builtin) return EXAMPLE[tr.id]!;
  const at = tr.askTime ? " at 8am" : "";
  if (tr.kind === "yesno") return `yes${at}`;
  if (tr.kind === "scale") return "7";
  if (tr.kind === "text") return "a few words";
  return `12${tr.unit ? ` ${tr.unit}` : ""}${at}`;
}

export class Routines {
  readonly checkins: CheckinStore;
  /** People who just took a menu reaction back because we did, so it isn't read as "drop it". */
  private quietRemovals = new Set<string>();

  constructor(
    /** A getter: the client is swapped once at startup if Presence Intent is off. */
    private clientOf: () => Client,
    private store: Store,
    private hooks: RoutineHooks,
  ) {
    this.checkins = new CheckinStore(store.db);
  }

  private get client(): Client {
    return this.clientOf();
  }

  private today(): string {
    return localClock(this.hooks.timezone).date;
  }

  private nowMinutes(): number {
    const c = localClock(this.hooks.timezone);
    return c.hour * 60 + c.minute;
  }

  private state<T>(key: string): T | null {
    const raw = this.store.getState(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  // ───────────────────────── the menu ─────────────────────────

  private posts(guildId: string): PickerPost[] {
    return pickerPosts(BUILTIN_TRACKERS, this.checkins.custom(guildId), this.features());
  }

  /**
   * Post (or refresh in place) the role menu in the welcome channel, make the roles it gives,
   * and put the right emoji under each post. `fresh` deletes and reposts it, so it sits below the welcome posts again.
   */
  async ensurePicker(guild: Guild, channelId: string, fresh = false): Promise<string[]> {
    const ch = guild.channels.cache.get(channelId);
    if (!ch || ch.type !== ChannelType.GuildText) return ["The welcome channel is missing."];
    const problems: string[] = [];
    const me = guild.members.me!;
    // The welcome channel stops people adding new emoji, which also stops Dodo unless it's allowed by name.
    const perms = ch.permissionsFor(me);
    if (!perms?.has(PermissionFlagsBits.AddReactions) || !perms.has(PermissionFlagsBits.EmbedLinks)) {
      await ch.permissionOverwrites.edit(me.id, { AddReactions: true, EmbedLinks: true, ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => problems.push("I can't add emoji in the welcome channel. Give Dodo **Add Reactions** and **Embed Links** there."));
    }
    await this.ensureRoles(guild).catch((e) => problems.push(`Roles: ${(e as Error).message}`));

    const saved = this.state<PickerState>(`rolepicker:${guild.id}`);
    const old = saved?.channelId === ch.id ? saved.msgs : {};
    if (fresh) {
      for (const id of Object.values(old)) await ch.messages.delete(id).catch(() => {});
    }
    const msgs: Record<string, string> = {};
    const posts = this.posts(guild.id);
    let broke = fresh;
    for (const p of posts) {
      const embed = postEmbed(p);
      let msg = !broke && old[p.slot] ? await ch.messages.fetch(old[p.slot]!).catch(() => null) : null;
      if (msg) await msg.edit({ embeds: [embed], content: null });
      else {
        // A missing post in the middle would put the rest out of order: repost from here down.
        if (!broke) for (const [slot, id] of Object.entries(old)) if (!msgs[slot] && slot !== p.slot) await ch.messages.delete(id).catch(() => {});
        broke = true;
        msg = await ch.send({ embeds: [embed] });
      }
      msgs[p.slot] = msg.id;
      await this.syncReactions(msg, postReactions(p)).catch(() => problems.push(`Couldn't add the emoji under "${p.title}".`));
    }
    for (const [slot, id] of Object.entries(old)) if (!msgs[slot] && !Object.values(msgs).includes(id)) await ch.messages.delete(id).catch(() => {});
    this.store.setState(`rolepicker:${guild.id}`, JSON.stringify({ channelId: ch.id, msgs } satisfies PickerState));
    return problems;
  }

  /** The newest message id of the menu, so bot.ts can tell if the welcome posts were sent after it. */
  pickerFirstId(guildId: string): string | null {
    const s = this.state<PickerState>(`rolepicker:${guildId}`);
    return s?.msgs.intro ?? null;
  }

  private async syncReactions(msg: Message, want: string[]): Promise<void> {
    const me = this.client.user!.id;
    for (const r of msg.reactions.cache.values()) {
      if (!r.me) continue;
      if (!want.some((e) => e.replace(/\uFE0F/g, "") === (r.emoji.name ?? "").replace(/\uFE0F/g, ""))) await r.users.remove(me).catch(() => {});
    }
    for (const e of want) {
      const have = msg.reactions.cache.find((r) => (r.emoji.name ?? "").replace(/\uFE0F/g, "") === e.replace(/\uFE0F/g, ""));
      if (!have?.me) await msg.react(e);
    }
  }

  /**
   * Log a check-in for someone from another source (their watch), only if it's on for them and not logged today.
   * Goes through the same reader as a typed answer. True when it logged.
   */
  async autoLog(guild: Guild, userId: string, trackerId: string, text: string): Promise<boolean> {
    const tr = this.checkins.tracker(guild.id, trackerId);
    if (!tr || !this.checkins.isOn(guild.id, userId, tr.id) || this.checkins.loggedOn(guild.id, userId, tr.id, this.today())) return false;
    const ans = parseAnswer(tr, text);
    if (!ans.ok) return false;
    await this.record(guild, userId, tr, ans, "command");
    return true;
  }

  /** Every menu item: the check-ins, then Dodo's features. */
  menuItems(guildId: string): PickItem[] {
    return this.allItems(guildId);
  }

  private allItems(guildId: string): PickItem[] {
    return [...this.checkins.trackers(guildId).map(trackerItem), ...this.features().map(featureItem)];
  }

  /** The features this server offers: optional ones only once they're set up. */
  private features() {
    return FEATURES.filter((f) => !f.needs || this.hooks.enabled?.[f.needs]);
  }

  /** Make any missing roles, and keep names in step with the menu. Skipped quietly without Manage Roles. */
  async ensureRoles(guild: Guild): Promise<void> {
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error("Dodo needs **Manage Roles** to hand out roles. The menu still switches things on without it.");
    await guild.roles.fetch();
    for (const item of this.allItems(guild.id)) await this.roleFor(guild, item, true);
  }

  /** The role for a menu item, made if `create` and it doesn't exist yet. */
  private async roleFor(guild: Guild, item: PickItem, create: boolean): Promise<string | null> {
    const key = `role:${guild.id}:${item.key}`;
    const name = roleName(item);
    const savedId = this.store.getState(key);
    let role = savedId ? guild.roles.cache.get(savedId) : undefined;
    role ??= guild.roles.cache.find((r) => r.name === name);
    const me = guild.members.me;
    const canManage = Boolean(me?.permissions.has(PermissionFlagsBits.ManageRoles));
    if (!role && create && canManage) {
      role = await guild.roles.create({ name, colors: { primaryColor: item.color }, mentionable: false, hoist: false, permissions: [], reason: "Dodo: pick your routines" });
    } else if (role && canManage && role.editable && role.name !== name) {
      await role.setName(name, "Dodo: menu changed").catch(() => {});
    }
    if (!role) return null;
    if (role.id !== savedId) this.store.setState(key, role.id);
    return role.id;
  }

  private itemByRole(guildId: string, roleId: string): PickItem | null {
    return this.allItems(guildId).find((it) => this.store.getState(`role:${guildId}:${it.key}`) === roleId) ?? null;
  }

  private slotOf(guildId: string, messageId: string): string | null {
    const s = this.state<PickerState>(`rolepicker:${guildId}`);
    if (!s) return null;
    return Object.entries(s.msgs).find(([, id]) => id === messageId)?.[0] ?? null;
  }

  /** A tap on the menu. Returns true if it was a menu post. */
  async onReaction(r: MessageReaction | PartialMessageReaction, u: User | PartialUser, added: boolean): Promise<boolean> {
    const guildId = r.message.guildId;
    if (!guildId || u.id === this.client.user?.id) return false;
    const slot = this.slotOf(guildId, r.message.id);
    if (!slot) return false;
    const guild = this.client.guilds.cache.get(guildId);
    const member = await guild?.members.fetch(u.id).catch(() => null);
    if (!guild || !member || member.user.bot) return true;
    const item = itemFor(this.posts(guildId), slot, r.emoji.name);
    const quietKey = `${r.message.id}:${u.id}`;
    if (item === "plus") {
      if (!added) return true;
      this.quietRemovals.add(quietKey);
      await r.users.remove(u.id).catch(() => {});
      await this.startCustom(guild, member);
      return true;
    }
    if (!item) {
      // Someone added an emoji that isn't on the menu: take it off again.
      if (added) await r.users.remove(u.id).catch(() => {});
      return true;
    }
    if (!added && this.quietRemovals.delete(quietKey)) return true;
    await this.setItem(guild, member, item, added, "menu");
    return true;
  }

  /** Roles handed out by hand (Server Settings → Members) switch things on and off too. */
  async onMemberUpdate(before: GuildMember | PartialGuildMember, after: GuildMember): Promise<void> {
    if (before.partial || after.user.bot) return;
    const added = after.roles.cache.filter((r) => !before.roles.cache.has(r.id));
    const removed = before.roles.cache.filter((r) => !after.roles.cache.has(r.id));
    for (const role of added.values()) {
      const item = this.itemByRole(after.guild.id, role.id);
      if (item) await this.setItem(after.guild, after, item, true, "role");
    }
    for (const role of removed.values()) {
      const item = this.itemByRole(after.guild.id, role.id);
      if (item) await this.setItem(after.guild, after, item, false, "role");
    }
  }

  private isOn(guildId: string, userId: string, item: PickItem): boolean {
    return item.key.startsWith("t:") ? this.checkins.isOn(guildId, userId, item.key.slice(2)) : this.hooks.featureOn(guildId, userId, item.key.slice(2));
  }

  /** Turn one menu item on or off for someone: the role, the thing itself, and a DM saying what happens next. */
  async setItem(guild: Guild, member: GuildMember, item: PickItem, on: boolean, via: "menu" | "role" | "button" | "command"): Promise<string> {
    const already = this.isOn(guild.id, member.id, item) === on;
    const tr = item.key.startsWith("t:") ? this.checkins.tracker(guild.id, item.key.slice(2)) : undefined;
    if (item.key.startsWith("t:") && !tr) return "That check-in is gone.";
    // Switch it first, so the role change below (which Discord reports back to us) finds it already done.
    let featureDm: FeatureDM | null = null;
    if (!already) {
      if (tr) this.checkins.setOn(guild.id, member.id, tr, on, this.today());
      else featureDm = await this.hooks.feature(guild, member, item.key.slice(2), on);
    }
    if (via !== "role") {
      const roleId = await this.roleFor(guild, item, on).catch(() => null);
      if (roleId) {
        if (on && !member.roles.cache.has(roleId)) await member.roles.add(roleId, "Picked in Dodo's menu").catch(() => {});
        if (!on && member.roles.cache.has(roleId)) await member.roles.remove(roleId, "Dropped in Dodo's menu").catch(() => {});
      }
    }
    if (already) return on ? `${item.emoji} ${item.label} is already on.` : `${item.emoji} ${item.label} is already off.`;
    if (tr) {
      if (on) {
        const v = await this.welcomeView(guild, member.id, tr);
        await member.send({ embeds: v.embeds, components: v.components }).catch(() => null);
        return `${tr.emoji} **${tr.name} is on.** I sent you a DM with the details.`;
      }
      const text = `${tr.emoji} **${tr.name} is off.** I won't ask anymore. Everything you logged is kept: \`/checkin history\` shows it. Tap it in the menu again any time.`;
      await member.send({ embeds: [new EmbedBuilder().setColor(0x99aab5).setDescription(text)] }).catch(() => null);
      return text;
    }
    const dm = featureDm ?? { text: `${item.emoji} ${item.label}` };
    await member.send(dm.card ? { content: dm.card.content, embeds: dm.card.embeds, components: dm.card.components } : { content: dm.text }).catch(() => null);
    return dm.text;
  }

  /** The "you're on" DM for a check-in: when I'll ask, how to log, and buttons to change it. */
  private async welcomeView(guild: Guild, userId: string, tr: Tracker) {
    const u = this.checkins.user(guild.id, userId, tr.id)!;
    const today = this.today();
    // Picked after today's ask time: start tomorrow instead of pinging straight away.
    const late = this.nowMinutes() > minutesOf(u.ask_at) && !this.checkins.loggedOn(guild.id, userId, tr.id, today);
    if (late) this.store.setState(`ck-skip:${guild.id}:${userId}:${tr.id}:${today}`, "1");
    const ch = u.private ? null : await this.logChannel(guild, tr).catch(() => null);
    const embed = trackerCard({
      emoji: tr.emoji,
      name: tr.name,
      question: tr.question,
      at: prettyTime(u.ask_at),
      example: example(tr),
      late,
      channelId: ch?.id ?? null,
      color: trackerItem(tr).color,
    });
    return { embeds: [embed], components: [this.settingsRow(guild.id, tr, Boolean(u.private), ch?.name ?? tr.channel)] };
  }

  private settingsRow(guildId: string, tr: Tracker, priv: boolean, channelName: string) {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`ck:log:${guildId}:${tr.id}`).setLabel("Log now").setEmoji("✍️").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`ck:time:${guildId}:${tr.id}`).setLabel("Change time").setEmoji("⏰").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`ck:where:${guildId}:${tr.id}`)
        .setLabel(priv ? `Log in #${channelName}`.slice(0, 80) : "Keep it in DMs")
        .setEmoji(priv ? "📢" : "🔒")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`ck:stop:${guildId}:${tr.id}`).setLabel("Stop").setStyle(ButtonStyle.Secondary),
    );
  }

  // ───────────────────────── the log channel ─────────────────────────

  /**
   * Where a check-in is logged. An existing channel with its name wins wherever it is. Otherwise it's made next to
   * what's already there: in the category for its life area, a category of yours whose name fits that area,
   * or the category that already holds channels about it. Only if none fits is a new area category made.
   */
  async logChannel(guild: Guild, tr: Tracker): Promise<TextChannel | null> {
    const key = `ck-chan:${guild.id}:${tr.id}`;
    const saved = this.store.getState(key);
    const known = saved ? guild.channels.cache.get(saved) : undefined;
    if (known?.type === ChannelType.GuildText) return known;
    const byName = guild.channels.cache.find((c): c is TextChannel => c.type === ChannelType.GuildText && c.name === tr.channel);
    if (byName) {
      this.store.setState(key, byName.id);
      return byName;
    }
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) return null;
    const parent = await this.categoryFor(guild, tr.area);
    const ch = await guild.channels.create({
      name: tr.channel,
      type: ChannelType.GuildText,
      parent: parent?.id,
      topic: `${tr.emoji} ${tr.name} check-ins. Post here any time (like "${example(tr)}") and I'll log it. Pick it in the welcome channel to get a daily DM.`,
      reason: `Dodo: ${tr.name} check-ins`,
    });
    this.store.upsertChannel(ch.id, guild.id, ch.name, "save");
    this.store.setChannelMode(ch.id, "save");
    const coll = collectionForChannel(tr.channel) ?? (tr.area === "body" ? "health" : tr.area === "heart" ? "mood" : null);
    this.store.setChannelCollection(ch.id, coll);
    this.store.setChannelPlace(ch.id, tr.area, null);
    this.store.setState(key, ch.id);
    this.store.setState(`ck-made:${ch.id}`, tr.id);
    log(`Made #${ch.name} for ${tr.name} check-ins in ${guild.name}`);
    return ch;
  }

  private async categoryFor(guild: Guild, areaKey: Tracker["area"]): Promise<CategoryChannel | null> {
    const cats = [...guild.channels.cache.values()].filter((c): c is CategoryChannel => c.type === ChannelType.GuildCategory);
    const fitsArea = (name: string) => {
      if (sectionOfCategory(name, []) === areaKey) return true;
      const coll = collectionForChannel(name);
      return Boolean(coll && collectionOf(coll)?.area === areaKey);
    };
    const named = cats.find((c) => fitsArea(c.name) && c.name !== ARCHIVE);
    if (named) return named;
    // Where channels about this area already live (e.g. #health under your "Personal" category).
    const counts = new Map<string, number>();
    for (const c of guild.channels.cache.values()) {
      if (c.type !== ChannelType.GuildText || !c.parentId) continue;
      const parent = cats.find((x) => x.id === c.parentId);
      if (!parent || parent.name === ARCHIVE) continue;
      const coll = collectionForChannel(c.name);
      if (coll && collectionOf(coll)?.area === areaKey) counts.set(c.parentId, (counts.get(c.parentId) ?? 0) + 1);
    }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) return cats.find((c) => c.id === best[0]) ?? null;
    const name = sectionCategoryName(areaKey, []);
    const made = await guild.channels.create({ name, type: ChannelType.GuildCategory, reason: "Dodo: a home for check-ins" });
    // New categories go above the archive, not under it.
    const archive = cats.find((c) => c.name === ARCHIVE);
    if (archive) await made.setPosition(Math.max(0, archive.position)).catch(() => {});
    return made;
  }

  // ───────────────────────── asking ─────────────────────────

  /** Runs every minute: sends each due question once, and once a day offers one more check-in to people whose stick. */
  async tick(): Promise<void> {
    const clock = localClock(this.hooks.timezone);
    const nowMin = clock.hour * 60 + clock.minute;
    const now = Date.now();
    for (const guild of this.client.guilds.cache.values()) {
      for (const u of this.checkins.active(guild.id)) {
        const tr = this.checkins.tracker(guild.id, u.tracker_id);
        if (!tr) continue;
        const base = `${guild.id}:${u.user_id}:${tr.id}:${clock.date}`;
        const snooze = this.store.getState(`ck-snooze:${base}`);
        const due = shouldAsk({
          enabled: true,
          askAt: u.ask_at,
          nowMinutes: nowMin,
          loggedToday: this.checkins.loggedOn(guild.id, u.user_id, tr.id, clock.date),
          askedToday: Boolean(this.store.getState(`ck-ask:${base}`)),
          skippedToday: Boolean(this.store.getState(`ck-skip:${base}`)),
          snoozedUntil: snooze ? Number(snooze) : null,
          now,
        });
        if (!due) continue;
        this.store.setState(`ck-snooze:${base}`, "");
        await this.ask(guild, u.user_id, tr, clock.date).catch((e) => log(`check-in ask failed for ${tr.id}:`, e));
      }
      if (clock.hour === this.hooks.morningHour && this.store.getState(`ck-suggest-run:${guild.id}`) !== clock.date) {
        this.store.setState(`ck-suggest-run:${guild.id}`, clock.date);
        await this.suggestMore(guild, clock.date).catch((e) => log("check-in suggestion error", e));
      }
    }
  }

  private async ask(guild: Guild, userId: string, tr: Tracker, day: string): Promise<void> {
    const member = guild.members.cache.get(userId) ?? (await guild.members.fetch(userId).catch(() => null));
    if (!member) return;
    const sent = await member.send(this.askView(guild.id, userId, tr)).catch(() => null);
    const base = `${guild.id}:${userId}:${tr.id}:${day}`;
    // Marked as asked even if DMs are closed, so it doesn't retry every minute.
    this.store.setState(`ck-ask:${base}`, sent ? `${sent.channelId}:${sent.id}` : "closed");
    if (sent) this.store.setState(`ck-msg:${sent.id}`, JSON.stringify({ g: guild.id, u: userId, t: tr.id, day } satisfies AskRef));
  }

  /** Their newest log for a check-in, for centring the one-tap numbers and keeping their unit (kg stays kg). */
  private lastLog(guildId: string, userId: string, tr: Tracker): CheckinLog | null {
    const logs = this.checkins.logs(guildId, userId, tr.id, addDays(this.today(), -365)).filter((l) => tr.kind !== "number" || l.value !== null);
    return logs[logs.length - 1] ?? null;
  }

  /**
   * The question with one-tap answers: numbers around your last one, 1-10, Yes / Not today, or your recent
   * written answers again. "Type it" opens the form for anything else.
   */
  askView(guildId: string, userId: string, tr: Tracker, lead = `${tr.emoji} **${tr.name} check-in** · ${tr.question}`) {
    const rows = this.quickRows(guildId, userId, tr);
    const tappable = rows.length > 0;
    const hint =
      tr.kind === "text"
        ? tappable
          ? "Tap one you've done before, or reply in your own words."
          : `Reply in your own words (like \`${example(tr)}\`).`
        : tappable
          ? `Tap your answer${tr.askTime ? ", then when" : ""}. Or reply like \`${example(tr)}\`.`
          : `Reply like \`${example(tr)}\`, or tap **Type it**. After your first one, it's one tap.`;
    const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`ck:type:${guildId}:${tr.id}`).setLabel(tr.kind === "text" ? "Write it" : "Type it").setEmoji("✍️").setStyle(tappable ? ButtonStyle.Secondary : ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`ck:snooze:${guildId}:${tr.id}`).setLabel("In an hour").setEmoji("😴").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`ck:skip:${guildId}:${tr.id}`).setLabel("Skip today").setEmoji("⏭️").setStyle(ButtonStyle.Secondary),
    );
    return { content: `${lead}\n${hint}`, components: [...rows, controls] };
  }

  private quickRows(guildId: string, userId: string, tr: Tracker): ActionRowBuilder<ButtonBuilder>[] {
    const btn = (id: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id.slice(0, 100)).setLabel(label.slice(0, 80)).setStyle(style);
    if (tr.kind === "yesno") {
      return [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          btn(`ck:v:${guildId}:${tr.id}:1`, tr.askTime ? "Yes" : "Yes, done", ButtonStyle.Success).setEmoji("✅"),
          btn(`ck:v:${guildId}:${tr.id}:0`, "Not today").setEmoji("❌"),
        ),
      ];
    }
    if (tr.kind === "text") {
      const recent = recentAnswers(this.checkins.logs(guildId, userId, tr.id, addDays(this.today(), -60)));
      // A private diary line isn't repeated back as a button.
      if (!recent.length || tr.id === "journal") return [];
      return [new ActionRowBuilder<ButtonBuilder>().addComponents(recent.map((r) => btn(`ck:rep:${guildId}:${tr.id}:${r.id}`, r.text).setEmoji("↩️")))];
    }
    const last = this.lastLog(guildId, userId, tr);
    const values = quickValues(tr, last);
    if (!values.length) return [];
    const unit = last?.unit || tr.unit;
    const buttons = values.map((v) => btn(`ck:v:${guildId}:${tr.id}:${v}`, quickLabel(v, unit), last?.value === v ? ButtonStyle.Primary : ButtonStyle.Secondary));
    const rows: ActionRowBuilder<ButtonBuilder>[] = [];
    for (let k = 0; k < buttons.length; k += 5) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(k, k + 5)));
    return rows;
  }

  /** Step two for check-ins that ask when: Just now / 30 min ago / 1 hour ago / 2 hours ago / Other time. */
  private timeView(guildId: string, tr: Tracker, value: string, unit: string) {
    const shown = tr.kind === "yesno" ? "✅ yes" : quickLabel(Number(value), unit) + (unit === "lb" || unit === "kg" ? ` ${unit}` : "");
    const what = tr.timeLabel ? `When ${tr.id === "weight" ? "did you weigh in" : tr.id === "sleep" ? "did you wake up" : tr.id === "meds" ? "did you take them" : `(${tr.timeLabel})`}?` : "What time?";
    return {
      content: `${tr.emoji} **${tr.name}** · **${shown}**. ${what}`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          ...TIME_AGO.map((m) => new ButtonBuilder().setCustomId(`ck:at:${guildId}:${tr.id}:${value}:${m}`).setLabel(agoLabel(m)).setStyle(m === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)),
          new ButtonBuilder().setCustomId(`ck:atx:${guildId}:${tr.id}:${value}`).setLabel("Other time").setEmoji("⏰").setStyle(ButtonStyle.Secondary),
        ),
      ],
    };
  }

  /** Change-time menu: half-hour slots around the current time, so moving it is one tap. */
  private timeMenu(guildId: string, tr: Tracker, current: string) {
    const base = minutesOf(current);
    const options = [];
    for (let k = -6; k <= 6; k++) {
      const m = (((base + k * 30) % 1440) + 1440) % 1440;
      const at = hhmm({ hour: Math.floor(m / 60), minute: m % 60 });
      options.push({ label: `${prettyTime(at)}${k === 0 ? " (now)" : ""}`, value: at, default: k === 0 });
    }
    return {
      content: `⏰ When should I ask about ${tr.emoji} **${tr.name}**? Pick a time, or tap **Type a time** for another.`,
      components: [
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(`ck:tsel:${guildId}:${tr.id}`).setPlaceholder("Pick a time").addOptions(options)),
        new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`ck:ttype:${guildId}:${tr.id}`).setLabel("Type a time").setEmoji("✍️").setStyle(ButtonStyle.Secondary)),
      ],
    };
  }

  /** The change-time menu was used. */
  async onSelect(i: StringSelectMenuInteraction): Promise<void> {
    const [, action, guildId, arg] = i.customId.split(":") as [string, string, string, string];
    const tr = this.checkins.tracker(guildId, arg);
    if (action !== "tsel" || !tr) return void i.reply({ content: "That menu has expired.", ephemeral: true });
    const at = i.values[0]!;
    if (!this.checkins.user(guildId, i.user.id, tr.id)) this.checkins.setOn(guildId, i.user.id, tr, true, this.today());
    this.checkins.setAskAt(guildId, i.user.id, tr.id, at);
    return void i.update({ content: `⏰ ${tr.emoji} **${tr.name}**: I'll ask at **${prettyTime(at)}** from now on.`, components: [] });
  }

  /** Log a one-tap answer. On the question itself, the question turns into the logged line; anywhere else, the tapped message does. */
  private async logTap(i: ButtonInteraction | ModalSubmitInteraction, guild: Guild, tr: Tracker, ans: Extract<Answer, { ok: true }>): Promise<void> {
    const onAsk = i.message ? Boolean(this.state<AskRef>(`ck-msg:${i.message.id}`)) : false;
    if (onAsk && (i.isButton() || (i.isModalSubmit() && i.isFromMessage()))) {
      await i.deferUpdate();
      await this.record(guild, i.user.id, tr, ans, "button");
      return;
    }
    const { entry, line } = await this.record(guild, i.user.id, tr, ans, "button");
    const view = { content: `✅ Logged · ${line}${this.whereNote(guild, i.user.id, tr)}`, components: [this.undoRow(guild.id, entry.id)] };
    if (i.isButton() || (i.isModalSubmit() && i.isFromMessage())) return void (await i.update(view));
    await i.reply({ ...view, ephemeral: i.inGuild() });
  }

  /** A one-tap answer, before any time: the value and the unit they use. */
  private tapAnswer(guildId: string, userId: string, tr: Tracker, raw: string, clock: { hour: number; minute: number } | null): Extract<Answer, { ok: true }> | null {
    const value = Number(raw);
    if (!Number.isFinite(value)) return null;
    if (tr.kind === "yesno") return { ok: true, value: value ? 1 : 0, text: null, unit: "", clock: value ? clock : null };
    const unit = tr.kind === "scale" ? "/10" : this.lastLog(guildId, userId, tr)?.unit || tr.unit;
    return { ok: true, value, text: null, unit, clock };
  }

  /** Once a week at most: "your check-ins are sticking, add one more?" */
  private async suggestMore(guild: Guild, today: string): Promise<void> {
    const byUser = new Map<string, string[]>();
    for (const u of this.checkins.active(guild.id)) byUser.set(u.user_id, [...(byUser.get(u.user_id) ?? []), u.tracker_id]);
    const catalog = this.checkins.trackers(guild.id);
    for (const [userId, onIds] of byUser) {
      const key = `ck-suggest:${guild.id}:${userId}`;
      const logs = this.checkins.logs(guild.id, userId, null, addDays(today, -6));
      const everOn = new Set(this.checkins.mine(guild.id, userId).map((x) => x.tracker_id));
      const pick = nextTrackerSuggestion(onIds, logs, today, this.store.getState(key), catalog.filter((tr) => !everOn.has(tr.id) || onIds.includes(tr.id)));
      if (!pick) continue;
      this.store.setState(key, today);
      const member = guild.members.cache.get(userId);
      const names = onIds.map((id) => catalog.find((x) => x.id === id)).filter(Boolean).map((x) => `${x!.emoji} ${x!.name}`);
      await member
        ?.send({
          content: `🌱 **Your check-ins are sticking.** ${names.join(", ")}: at least 5 of the last 7 days. Ready to add one more?\n${pick.emoji} **${pick.name}**: ${pick.blurb}.`,
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder().setCustomId(`ck:add:${guild.id}:${pick.id}`).setLabel(`Add ${pick.name}`.slice(0, 80)).setEmoji(pick.emoji).setStyle(ButtonStyle.Primary),
              new ButtonBuilder().setCustomId(`ck:no:${guild.id}`).setLabel("Not now").setStyle(ButtonStyle.Secondary),
            ),
          ],
        })
        .catch(() => {});
    }
  }

  // ───────────────────────── logging ─────────────────────────

  /**
   * Save an answer, update today's ask (so it stops waiting), and log it in the channel.
   * `fromChannelMessage`: they posted it in the log channel themselves, so it isn't posted again.
   */
  async record(guild: Guild, userId: string, tr: Tracker, ans: Extract<Answer, { ok: true }>, source: "dm" | "channel" | "button" | "command", fromChannelMessage?: Message, onDay?: string): Promise<{ entry: CheckinLog; line: string }> {
    const now = Date.now();
    const today = this.today();
    // A line with its own date ("12.17 weight 178 9am") logs on that day, at its time (or now / midday).
    const { day, at } = onDay
      ? { day: onDay, at: ans.clock ? localTime(this.hooks.timezone, onDay, ans.clock.hour, ans.clock.minute) : onDay === today ? now : localTime(this.hooks.timezone, onDay, 12, 0) }
      : takenAt(this.hooks.timezone, today, ans.clock, now);
    const entry = this.checkins.log({ guild_id: guild.id, user_id: userId, tracker_id: tr.id, day, value: ans.value, text: ans.text, unit: ans.unit, taken_at: ans.clock || tr.askTime ? at : null, logged_at: now, source });
    const history = this.checkins.logs(guild.id, userId, tr.id, addDays(day, -30));
    const trend = trendLine(tr, history, entry);
    const time = entry.taken_at && tr.askTime ? ` · ${tr.timeLabel || "at"} ${discordTime(entry.taken_at, "t")}` : "";
    const line = `${tr.emoji} **${valueText(tr, entry)}**${time}${trend ? `\n${trend}` : ""}`;

    // Today's ask stops waiting: it turns into the logged line.
    const askRaw = this.store.getState(`ck-ask:${guild.id}:${userId}:${tr.id}:${day}`);
    if (askRaw && askRaw.includes(":")) {
      const [channelId, messageId] = askRaw.split(":") as [string, string];
      const ch = await this.client.channels.fetch(channelId).catch(() => null);
      const msg = ch?.isTextBased() ? await ch.messages.fetch(messageId).catch(() => null) : null;
      await msg?.edit({ content: `✅ **${tr.name}** logged · ${line}`, components: [this.undoRow(guild.id, entry.id)] }).catch(() => {});
    }
    if (!askRaw) this.store.setState(`ck-ask:${guild.id}:${userId}:${tr.id}:${day}`, "logged"); // logged before the ask: stay quiet today

    if (fromChannelMessage) {
      await fromChannelMessage.react("✅").catch(() => {});
      if (trend) await fromChannelMessage.reply({ content: trend, allowedMentions: { repliedUser: false } }).catch(() => {});
    } else if (!this.isPrivate(guild.id, userId, tr)) {
      const ch = await this.logChannel(guild, tr).catch(() => null);
      const member = guild.members.cache.get(userId);
      if (ch) await ch.send({ content: `**${member?.displayName ?? "Someone"}** · ${line}`, allowedMentions: { parse: [] } }).catch(() => {});
    }
    return { entry, line };
  }

  private undoRow(guildId: string, logId: number) {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`ck:undo:${guildId}:${logId}`).setLabel("Undo").setEmoji("↩️").setStyle(ButtonStyle.Secondary));
  }

  /** Open asks today that haven't been answered, newest first. */
  private openAsks(guildId: string, userId: string): { tr: Tracker; messageId: string }[] {
    const today = this.today();
    const out: { tr: Tracker; messageId: string; at: number }[] = [];
    for (const u of this.checkins.mine(guildId, userId)) {
      if (!u.enabled) continue;
      const raw = this.store.getState(`ck-ask:${guildId}:${userId}:${u.tracker_id}:${today}`);
      if (!raw || !raw.includes(":")) continue;
      if (this.checkins.loggedOn(guildId, userId, u.tracker_id, today)) continue;
      const tr = this.checkins.tracker(guildId, u.tracker_id);
      const messageId = raw.split(":")[1]!;
      if (tr) out.push({ tr, messageId, at: Number((BigInt(messageId) >> 22n) + 1420070400000n) });
    }
    return out.sort((a, b) => b.at - a.at);
  }

  /** A DM to Dodo that answers a check-in. True if it was one (handled), false to treat it as a normal DM. */
  async onDirectMessage(m: Message, guild: Guild): Promise<boolean> {
    const text = m.content.trim();
    if (!text) return false;
    // 1. A reply to the question itself.
    if (m.reference?.messageId) {
      const ref = this.state<AskRef>(`ck-msg:${m.reference.messageId}`);
      const tr = ref ? this.checkins.tracker(ref.g, ref.t) : undefined;
      if (ref && tr) return this.answerFrom(m, this.client.guilds.cache.get(ref.g) ?? guild, tr, text);
    }
    // 2. Named: "weight 182.4", "sleep 7.5 woke 6am", "journal: long day". A question ("weight loss tips?") isn't one.
    const mine = this.checkins.mine(guild.id, m.author.id).filter((u) => u.enabled);
    for (const u of mine) {
      const tr = this.checkins.tracker(guild.id, u.tracker_id);
      if (!tr || text.endsWith("?")) continue;
      const name = `(${tr.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}|${tr.id})`;
      const re = tr.kind === "text" ? new RegExp(`^${name}\\s*:\\s*\\S`, "i") : new RegExp(`^${name}\\b\\s*[:=-]?\\s*\\S`, "i");
      if (!re.test(text)) continue;
      const ans = parseAnswer(tr, text);
      if (ans.ok) return this.answerFrom(m, guild, tr, text, ans);
    }
    // 3. Right after a question: a plain answer to the newest one that's still open.
    const open = this.openAsks(guild.id, m.author.id);
    const newest = open[0];
    if (newest && !text.endsWith("?")) {
      const ans = parseAnswer(newest.tr, text);
      const recent = Date.now() - Number((BigInt(newest.messageId) >> 22n) + 1420070400000n) < 6 * 3_600_000;
      if (ans.ok && (newest.tr.kind !== "text" || recent)) return this.answerFrom(m, guild, newest.tr, text, ans);
    }
    return false;
  }

  private async answerFrom(m: Message, guild: Guild, tr: Tracker, text: string, parsed?: Answer): Promise<boolean> {
    const ans = parsed ?? parseAnswer(tr, text);
    if (!ans.ok) {
      await m.reply({ content: `${tr.emoji} ${ans.why}`, allowedMentions: { repliedUser: false } });
      return true;
    }
    const { entry, line } = await this.record(guild, m.author.id, tr, ans, "dm");
    const where = this.whereNote(guild, m.author.id, tr);
    await m.reply({ content: `✅ Logged · ${line}${where}`, components: [this.undoRow(guild.id, entry.id)], allowedMentions: { repliedUser: false } });
    return true;
  }

  /** Their own choice wins; someone who never turned it on gets the check-in's default. */
  private isPrivate(guildId: string, userId: string, tr: Tracker): boolean {
    const u = this.checkins.user(guildId, userId, tr.id);
    return u ? Boolean(u.private) : Boolean(tr.privateByDefault);
  }

  private whereNote(guild: Guild, userId: string, tr: Tracker): string {
    const chId = this.store.getState(`ck-chan:${guild.id}:${tr.id}`);
    return !this.isPrivate(guild.id, userId, tr) && chId ? `\n_Also in <#${chId}>._` : "";
  }

  /**
   * A post in a channel a check-in logs to ("182.4 at 7am" in #weight, or "12.18 weight 178.6 10:20am" in #skin-track).
   * True if it was logged. Several check-ins can share one channel; a line that starts with a date logs on that day.
   */
  async onChannelMessage(m: Message): Promise<boolean> {
    if (!m.guild) return false;
    const guildId = m.guild.id;
    const here = this.checkins.trackers(guildId).filter((x) => this.store.getState(`ck-chan:${guildId}:${x.id}`) === m.channelId);
    if (!here.length) return false;
    const dated = datedLine(m.content, this.today());
    const body = dated?.rest ?? m.content;
    for (const tr of here) {
      // In a channel Dodo made for it, anyone's number is a log. In a channel of yours that it shares
      // (you pointed the check-in there), a line has to start with the check-in's name ("weight 178.6"),
      // so "12.17 food: 3 spoonfuls" stays a note. Elsewhere, only people who have the check-in on.
      const dodoMade = this.store.getState(`ck-made:${m.channelId}`) === tr.id;
      const shared = !dodoMade && this.store.getState(`ck-shared:${m.channelId}:${tr.id}`) === "1";
      const on = this.checkins.isOn(guildId, m.author.id, tr.id);
      if (!dodoMade && !shared && !on) continue;
      if (dodoMade && !on && tr.kind === "text") continue;
      // A channel named for the check-in (#weight) takes bare numbers; a shared one wants the name first.
      const ownName = "name" in m.channel && m.channel.name === tr.channel;
      if (!dodoMade && !ownName && !startsWithName(body, tr)) continue;
      const ans = parseAnswer(tr, body);
      if (!ans.ok) continue;
      if (tr.kind !== "text" && tr.kind !== "yesno" && !/\d/.test(body)) continue;
      await this.record(m.guild, m.author.id, tr, ans, "channel", m, dated?.day);
      return true;
    }
    return false;
  }

  /**
   * Log a check-in in a channel of yours instead of its own (weight in #skin-track). Lines already in that
   * channel that log it ("12.18 weight 178.6 10:20am") are added to your history, skipping days already logged.
   */
  async pointTracker(guild: Guild, trackerId: string, channelId: string): Promise<{ tr: Tracker; imported: number } | null> {
    const tr = this.checkins.tracker(guild.id, trackerId);
    if (!tr) return null;
    this.store.setState(`ck-chan:${guild.id}:${tr.id}`, channelId);
    if (this.store.getState(`ck-made:${channelId}`) !== tr.id) this.store.setState(`ck-shared:${channelId}:${tr.id}`, "1");
    // Anyone with it on who kept it in DMs only because there was no channel now logs here too.
    return { tr, imported: this.importHistory(guild.id, tr, [channelId]) };
  }

  /** Read old dated log lines from saved messages into check-in history. Returns how many were added. */
  importHistory(guildId: string, tr: Tracker, channelIds: string[]): number {
    let n = 0;
    const today = this.today();
    const rows = this.store.messagesInChannels(channelIds, 5000).sort((a, b) => a.created_at - b.created_at);
    for (const row of rows) {
      for (const line of row.content.split(/\n+/)) {
        const dated = datedLine(line, today);
        const body = dated?.rest ?? line;
        if (!startsWithName(body, tr)) continue;
        const ans = parseAnswer(tr, body);
        if (!ans.ok || (tr.kind === "number" && ans.value === null)) continue;
        const day = dated?.day ?? localDay(this.hooks.timezone, row.created_at);
        if (this.checkins.loggedOn(guildId, row.author_id, tr.id, day)) continue;
        const at = ans.clock ? localTime(this.hooks.timezone, day, ans.clock.hour, ans.clock.minute) : row.created_at;
        this.checkins.log({ guild_id: guildId, user_id: row.author_id, tracker_id: tr.id, day, value: ans.value, text: ans.text, unit: ans.unit, taken_at: ans.clock ? at : null, logged_at: row.created_at, source: "import" });
        n++;
      }
    }
    return n;
  }

  /** Check-ins and the channel each logs to, for spotting a new channel that repeats one. */
  trackerHomes(guild: Guild): { words: string[]; label: string; channelId: string; trackerId: string }[] {
    const out: { words: string[]; label: string; channelId: string; trackerId: string }[] = [];
    for (const tr of this.checkins.trackers(guild.id)) {
      const id = this.store.getState(`ck-chan:${guild.id}:${tr.id}`);
      if (!id || !guild.channels.cache.has(id)) continue;
      out.push({ words: [...new Set([...nameWords(tr.name), ...nameWords(tr.id), ...nameWords(tr.channel)])], label: `${tr.emoji} ${tr.name}`, channelId: id, trackerId: tr.id });
    }
    return out;
  }

  /**
   * Check-ins whose log channel is this one. A channel named for a check-in (#weight) counts too while that
   * check-in hasn't logged anywhere else yet, so moving #weight away also moves where weight logs.
   */
  trackersIn(guild: Guild, channelId: string): Tracker[] {
    const name = (guild.channels.cache.get(channelId) as { name?: string } | undefined)?.name;
    return this.checkins.trackers(guild.id).filter((x) => {
      const saved = this.store.getState(`ck-chan:${guild.id}:${x.id}`);
      if (saved === channelId) return true;
      return !!name && x.channel === name && (!saved || !guild.channels.cache.has(saved));
    });
  }

  // ───────────────────────── making your own ─────────────────────────

  private async startCustom(guild: Guild, member: GuildMember): Promise<void> {
    await member
      .send({
        content: [
          "✨ **Let's make a new check-in.** It becomes a role in the menu that anyone here can pick.",
          "I'll ask you 5 quick things: what it's called, its emoji, what I should ask, what kind of answer, and what time.",
          "_Examples: 💊 Vitamins · yes/no + time · 9am. 👟 Steps · number steps · 9pm. 📖 Reading · number pages · 10pm._",
        ].join("\n"),
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`ck:new:${guild.id}`).setLabel("Start").setEmoji("✨").setStyle(ButtonStyle.Primary))],
      })
      .catch(() => {});
  }

  private customModal(guildId: string, prefill?: CustomDraft & { answer?: string; when?: string }): ModalBuilder {
    const input = (id: string, label: string, placeholder: string, value: string | undefined, required: boolean, style = TextInputStyle.Short, max = 100) => {
      const b = new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(required).setMaxLength(max);
      if (value) b.setValue(value);
      return new ActionRowBuilder<TextInputBuilder>().addComponents(b);
    };
    return new ModalBuilder()
      .setCustomId(`ckm:new:${guildId}`)
      .setTitle("Make a new check-in")
      .addComponents(
        input("name", "What's it called?", "Vitamins", prefill?.name, true, TextInputStyle.Short, 32),
        input("emoji", "Its emoji", "💊", prefill?.emoji, false, TextInputStyle.Short, 16),
        input("question", "What should I ask you?", "Did you take your vitamins?", prefill?.question, false, TextInputStyle.Short, 200),
        input("answer", "What kind of answer?", "yes/no · number lb · 1-10 · words (add 'time')", prefill?.answer, false, TextInputStyle.Short, 60),
        input("when", "What time should I ask?", "9am", prefill?.when ?? (prefill ? prettyTime(prefill.at) : undefined), false, TextInputStyle.Short, 20),
      );
  }

  private draftView(guildId: string, draftId: string, d: CustomDraft) {
    return {
      content: `**Here's your new check-in:**\n${describeDraft(d)}\n\nLook right? **Make it** adds it to the menu with its own role and turns it on for you.`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`ck:make:${guildId}:${draftId}`).setLabel("Make it").setEmoji("✨").setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`ck:dtime:${guildId}:${draftId}`)
            .setLabel(d.askTime ? "Don't ask what time" : "Also ask what time")
            .setEmoji("⏰")
            .setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId(`ck:edit:${guildId}:${draftId}`).setLabel("Change").setEmoji("✏️").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId(`ck:cancel:${guildId}:${draftId}`).setLabel("Cancel").setStyle(ButtonStyle.Secondary),
        ),
      ],
    };
  }

  private async makeCustom(guild: Guild, member: GuildMember, d: CustomDraft): Promise<string> {
    if (this.checkins.custom(guild.id).length >= 60) return "This server has 60 homemade check-ins already. Remove one with `/checkin remove` first.";
    const existing = this.checkins.trackers(guild.id).find((x) => x.name.toLowerCase() === d.name.toLowerCase());
    if (existing) {
      await this.setItem(guild, member, trackerItem(existing), true, "button");
      return `${existing.emoji} **${existing.name}** already exists, so I turned it on for you instead.`;
    }
    const tr = trackerFromDraft(d, this.checkins.newId(guild.id, d.name), member.id);
    this.checkins.addCustom(guild.id, tr);
    const welcome = this.state<PickerState>(`rolepicker:${guild.id}`);
    if (welcome) await this.ensurePicker(guild, welcome.channelId).catch((e) => log("menu refresh error", e));
    else await this.roleFor(guild, trackerItem(tr), true).catch(() => null);
    await this.setItem(guild, member, trackerItem(tr), true, "button");
    return `✨ **${tr.emoji} ${tr.name}** is made. It has its own role and sits in the menu${welcome ? ` in <#${welcome.channelId}>` : ""} for anyone to pick. You're on it already.`;
  }

  // ───────────────────────── buttons and forms ─────────────────────────

  async onButton(i: ButtonInteraction): Promise<void> {
    const [, action, guildId, arg, x, y] = i.customId.split(":") as [string, string, string, string | undefined, string | undefined, string | undefined];
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return void i.reply({ content: "I can't find that server anymore.", ephemeral: true });
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    if (!member) return void i.reply({ content: "You're not in that server anymore.", ephemeral: true });
    const tr = arg ? this.checkins.tracker(guild.id, arg) : undefined;
    const today = this.today();
    const base = (t: Tracker) => `${guild.id}:${i.user.id}:${t.id}:${today}`;

    switch (action) {
      case "log": {
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        // From an older question message: the form, as before. From settings: the one-tap picker when there is one.
        if (this.state<AskRef>(`ck-msg:${i.message.id}`) || !this.quickRows(guild.id, i.user.id, tr).length) return void i.showModal(this.logModal(guild.id, tr));
        return void i.reply({ ...this.askView(guild.id, i.user.id, tr, `${tr.emoji} **Log ${tr.name}** · ${tr.question}`), ephemeral: i.inGuild() });
      }
      case "type":
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        return void i.showModal(this.logModal(guild.id, tr));
      case "v": {
        if (!tr || x === undefined) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        const ans = this.tapAnswer(guild.id, i.user.id, tr, x, null);
        if (!ans) return void i.reply({ content: "That button has expired. Reply with your answer instead.", ephemeral: true });
        if (tr.askTime && ans.value !== 0) return void i.update(this.timeView(guild.id, tr, x, ans.unit));
        return this.logTap(i, guild, tr, ans);
      }
      case "at": {
        if (!tr || x === undefined) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        const mins = Number(y) || 0;
        const c = mins ? localClock(this.hooks.timezone, new Date(Date.now() - mins * 60_000)) : null;
        const ans = this.tapAnswer(guild.id, i.user.id, tr, x, c ? { hour: c.hour, minute: c.minute } : null);
        if (!ans) return void i.reply({ content: "That button has expired. Reply with your answer instead.", ephemeral: true });
        return this.logTap(i, guild, tr, ans);
      }
      case "atx":
        if (!tr || x === undefined) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        return void i.showModal(
          new ModalBuilder()
            .setCustomId(`ckm:at:${guild.id}:${tr.id}:${x}`.slice(0, 100))
            .setTitle(`${tr.name}: what time?`.slice(0, 45))
            .addComponents(
              new ActionRowBuilder<TextInputBuilder>().addComponents(
                new TextInputBuilder().setCustomId("time").setLabel(`What time${tr.timeLabel ? ` (${tr.timeLabel})` : ""}?`.slice(0, 45)).setPlaceholder("7:10am").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20),
              ),
            ),
        );
      case "rep": {
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        const prev = this.checkins.logs(guild.id, i.user.id, tr.id, addDays(today, -120)).find((l) => l.id === Number(x));
        if (!prev?.text) return void i.reply({ content: "I can't find that one anymore. Reply in your own words.", ephemeral: true });
        return this.logTap(i, guild, tr, { ok: true, value: null, text: prev.text, unit: "", clock: null });
      }
      case "snooze": {
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        const when = Date.now() + 3_600_000;
        this.store.setState(`ck-snooze:${base(tr)}`, String(when));
        return void i.update({ content: `😴 **${tr.name}**: I'll ask again ${discordTime(when, "R")}. Or reply any time.`, components: [] });
      }
      case "skip":
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        this.store.setState(`ck-skip:${base(tr)}`, "1");
        return void i.update({ content: `⏭️ **${tr.name}**: skipped today. See you tomorrow.`, components: [] });
      case "time": {
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        const current = this.checkins.user(guild.id, i.user.id, tr.id)?.ask_at ?? tr.at;
        return void i.reply({ ...this.timeMenu(guild.id, tr, current), ephemeral: i.inGuild() });
      }
      case "ttype":
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        return void i.showModal(
          new ModalBuilder()
            .setCustomId(`ckm:time:${guild.id}:${tr.id}`)
            .setTitle(`When should I ask about ${tr.name}?`.slice(0, 45))
            .addComponents(
              new ActionRowBuilder<TextInputBuilder>().addComponents(
                new TextInputBuilder().setCustomId("at").setLabel("Time of day").setPlaceholder("7:30am").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20),
              ),
            ),
        );
      case "where": {
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        const u = this.checkins.user(guild.id, i.user.id, tr.id);
        if (!u) return void i.reply({ content: "Turn it on first in the welcome channel menu.", ephemeral: true });
        const priv = !u.private;
        this.checkins.setPrivate(guild.id, i.user.id, tr.id, priv);
        const ch = priv ? null : await this.logChannel(guild, tr).catch(() => null);
        await i.update({ components: [this.settingsRow(guild.id, tr, priv, ch?.name ?? tr.channel)] });
        return void i.followUp({ content: priv ? `🔒 ${tr.name} now stays in our DMs.` : ch ? `📢 ${tr.name} now logs in <#${ch.id}>.` : "I couldn't make the channel (I need Manage Channels).", ephemeral: true });
      }
      case "stop":
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        await this.setItem(guild, member, trackerItem(tr), false, "button");
        return void i.update({ components: [] });
      case "undo": {
        const id = Number(arg);
        const row = this.checkins.logs(guild.id, i.user.id, null, addDays(today, -3)).find((l) => l.id === id);
        if (!row) return void i.reply({ content: "That one's already gone.", ephemeral: true });
        this.checkins.deleteLog(id);
        return void i.update({ content: `↩️ Took that back. Reply with the right one when you're ready.`, components: [] });
      }
      case "add":
        if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
        await i.update({ content: `${i.message.content}\n➕ Adding ${tr.emoji} **${tr.name}**…`, components: [] });
        await this.setItem(guild, member, trackerItem(tr), true, "button");
        return;
      case "no":
        return void i.update({ content: `${i.message.content}\n👍 Next week, maybe.`, components: [] });
      case "new":
        return void i.showModal(this.customModal(guild.id));
      case "make":
      case "dtime":
      case "edit":
      case "cancel": {
        const draft = this.state<{ user: string; d: CustomDraft; answer: string; when: string }>(`ck-draft:${arg}`);
        if (!draft || draft.user !== i.user.id) return void i.reply({ content: "That draft is gone. Tap ➕ in the menu to start again.", ephemeral: true });
        if (action === "cancel") return void i.update({ content: "Okay, nothing made.", components: [] });
        if (action === "edit") return void i.showModal(this.customModal(guild.id, { ...draft.d, answer: draft.answer, when: draft.when }));
        if (action === "dtime") {
          draft.d.askTime = !draft.d.askTime;
          this.store.setState(`ck-draft:${arg}`, JSON.stringify(draft));
          return void i.update(this.draftView(guild.id, arg!, draft.d));
        }
        await i.update({ content: `${describeDraft(draft.d)}\n\n✨ Making it…`, components: [] });
        const text = await this.makeCustom(guild, member, draft.d);
        this.store.setState(`ck-draft:${arg}`, "");
        await i.editReply({ content: `${describeDraft(draft.d)}\n\n${text}` });
        return;
      }
    }
  }

  private logModal(guildId: string, tr: Tracker): ModalBuilder {
    const valueLabel = tr.kind === "yesno" ? "Done? (yes or no)" : tr.kind === "scale" ? "1 to 10" : tr.kind === "text" ? tr.name : `${tr.name}${tr.unit ? ` (${tr.unit})` : ""}`;
    const rows = [
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("value")
          .setLabel(valueLabel.slice(0, 45))
          .setPlaceholder(tr.kind === "yesno" ? "yes" : example(tr).replace(/ at .*$/, "").slice(0, 100))
          .setStyle(tr.kind === "text" ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(tr.kind === "text" ? 500 : 40),
      ),
    ];
    if (tr.askTime) {
      rows.push(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("time")
            .setLabel(`What time${tr.timeLabel ? ` (${tr.timeLabel})` : ""}?`.slice(0, 45))
            .setPlaceholder("7:10am · leave empty for now")
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
            .setMaxLength(20),
        ),
      );
    }
    return new ModalBuilder().setCustomId(`ckm:log:${guildId}:${tr.id}`).setTitle(`${tr.name} check-in`.slice(0, 45)).addComponents(...rows);
  }

  async onModal(i: ModalSubmitInteraction): Promise<void> {
    const [, action, guildId, arg, value] = i.customId.split(":") as [string, string, string, string | undefined, string | undefined];
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return void i.reply({ content: "I can't find that server anymore.", ephemeral: true });
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    if (!member) return void i.reply({ content: "You're not in that server anymore.", ephemeral: true });
    const field = (id: string) => {
      try {
        return i.fields.getTextInputValue(id) ?? "";
      } catch {
        return "";
      }
    };
    if (action === "log") {
      const tr = this.checkins.tracker(guild.id, arg ?? "");
      if (!tr) return void i.reply({ content: "That check-in is gone.", ephemeral: true });
      const time = field("time").trim();
      const ans = parseAnswer(tr, `${field("value")}${time ? ` at ${time}` : ""}`);
      if (time && ans.ok && !ans.clock) {
        const c = parseTime(time) ?? findClock(time)?.clock ?? null;
        if (c) ans.clock = { hour: c.hour, minute: c.minute };
      }
      if (!ans.ok) return void i.reply({ content: `${tr.emoji} ${ans.why}`, ephemeral: true });
      // From the question itself: the question turns into the logged line, so no new message is needed.
      if (i.isFromMessage() && this.state<AskRef>(`ck-msg:${i.message.id}`)) {
        await i.deferUpdate();
        await this.record(guild, i.user.id, tr, ans, "button");
        return;
      }
      await i.deferReply({ ephemeral: i.inGuild() });
      const { entry, line } = await this.record(guild, i.user.id, tr, ans, "button");
      return void i.editReply({ content: `✅ Logged · ${line}${this.whereNote(guild, i.user.id, tr)}`, components: [this.undoRow(guild.id, entry.id)] });
    }
    if (action === "at") {
      const tr = this.checkins.tracker(guild.id, arg ?? "");
      const raw = field("time");
      const c = parseTime(raw) ?? findClock(raw)?.clock ?? null;
      if (!tr || !c) return void i.reply({ content: "I couldn't read that time. Try `7:10am` or `19:30`.", ephemeral: true });
      const ans = this.tapAnswer(guild.id, i.user.id, tr, value ?? "", { hour: c.hour, minute: c.minute });
      if (!ans) return void i.reply({ content: "That form has expired. Reply with your answer instead.", ephemeral: true });
      return this.logTap(i, guild, tr, ans);
    }
    if (action === "time") {
      const tr = this.checkins.tracker(guild.id, arg ?? "");
      const raw = field("at");
      const c = parseTime(raw) ?? findClock(raw)?.clock ?? null;
      if (!tr || !c) return void i.reply({ content: "I couldn't read that time. Try `7:30am` or `19:30`.", ephemeral: true });
      const at = hhmm(c);
      this.checkins.setAskAt(guild.id, i.user.id, tr.id, at);
      return void i.reply({ content: `⏰ ${tr.emoji} **${tr.name}**: I'll ask at **${prettyTime(at)}** from now on.`, ephemeral: i.inGuild() });
    }
    if (action === "new") {
      const form = { name: field("name"), emoji: field("emoji"), question: field("question"), answer: field("answer"), when: field("when") };
      const r = draftFromForm(form);
      if (!r.ok) return void i.reply({ content: r.why, ephemeral: i.inGuild() });
      const draftId = `${i.user.id}-${Date.now().toString(36)}`;
      this.store.setState(`ck-draft:${draftId}`, JSON.stringify({ user: i.user.id, d: r.draft, answer: form.answer, when: form.when }));
      return void i.reply({ ...this.draftView(guild.id, draftId, r.draft), ephemeral: i.inGuild() });
    }
  }

  // ───────────────────────── /checkin and /roles ─────────────────────────

  async onAutocomplete(i: AutocompleteInteraction): Promise<void> {
    const q = String(i.options.getFocused()).toLowerCase();
    const guildId = i.guildId ?? "";
    const sub = i.options.getSubcommand(false);
    const mine = new Set(this.checkins.mine(guildId, i.user.id).filter((u) => u.enabled).map((u) => u.tracker_id));
    const list = this.checkins
      .trackers(guildId)
      .filter((tr) => (sub === "remove" ? !tr.builtin : true))
      .filter((tr) => !q || tr.name.toLowerCase().includes(q) || tr.id.includes(q))
      .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)))
      .slice(0, 25);
    await i.respond(list.map((tr) => ({ name: `${tr.emoji} ${tr.name}${mine.has(tr.id) ? " (on)" : ""}`.slice(0, 100), value: tr.id }))).catch(() => {});
  }

  async runCommand(i: ChatInputCommandInteraction, welcomeChannel: () => Promise<string | null>): Promise<void> {
    const guild = i.guild!;
    const member = i.member as GuildMember;
    if (i.commandName === "roles") {
      await i.deferReply({ ephemeral: true });
      const ch = await welcomeChannel();
      if (!ch) return void i.editReply("I couldn't find or make the welcome channel (I need Manage Channels).");
      const problems = await this.ensurePicker(guild, ch, i.options.getBoolean("repost") ?? false);
      return void i.editReply([`🎮 The routines menu is up to date in <#${ch}>, with a role for each one.`, ...problems.map((p) => `⚠️ ${p}`)].join("\n"));
    }
    const sub = i.options.getSubcommand();
    const pickTracker = () => {
      const id = i.options.getString("what", true);
      const tr = this.checkins.tracker(guild.id, id) ?? this.checkins.trackers(guild.id).find((x) => x.name.toLowerCase() === id.toLowerCase());
      if (!tr) throw new Error(`I don't know a check-in called "${id}". \`/checkin list\` shows them all.`);
      return tr;
    };
    switch (sub) {
      case "log": {
        const tr = pickTracker();
        const value = i.options.getString("value");
        if (!value) return void i.showModal(this.logModal(guild.id, tr));
        const time = i.options.getString("time");
        const ans = parseAnswer(tr, `${value}${time ? ` at ${time}` : ""}`);
        if (!ans.ok) return void i.reply({ content: `${tr.emoji} ${ans.why}`, ephemeral: true });
        await i.deferReply({ ephemeral: true });
        const { entry, line } = await this.record(guild, i.user.id, tr, ans, "command");
        return void i.editReply({ content: `✅ Logged · ${line}${this.whereNote(guild, i.user.id, tr)}`, components: [this.undoRow(guild.id, entry.id)] });
      }
      case "on":
      case "off": {
        const tr = pickTracker();
        await i.deferReply({ ephemeral: true });
        const text = await this.setItem(guild, member, trackerItem(tr), sub === "on", "command");
        return void i.editReply(text.slice(0, 1990));
      }
      case "time": {
        const tr = pickTracker();
        const raw = i.options.getString("at", true);
        const c = parseTime(raw) ?? findClock(raw)?.clock ?? null;
        if (!c) return void i.reply({ content: "I couldn't read that time. Try `7:30am` or `19:30`.", ephemeral: true });
        if (!this.checkins.user(guild.id, i.user.id, tr.id)) this.checkins.setOn(guild.id, i.user.id, tr, true, this.today());
        this.checkins.setAskAt(guild.id, i.user.id, tr.id, hhmm(c));
        return void i.reply({ content: `⏰ ${tr.emoji} **${tr.name}**: I'll ask at **${prettyTime(hhmm(c))}**.`, ephemeral: true });
      }
      case "where": {
        const tr = pickTracker();
        const ch = i.options.getChannel("channel", true);
        if (ch.type !== ChannelType.GuildText && ch.type !== ChannelType.PublicThread && ch.type !== ChannelType.PrivateThread) {
          return void i.reply({ content: "Pick a text channel or a thread.", ephemeral: true });
        }
        const done = await this.pointTracker(guild, tr.id, ch.id);
        if (this.checkins.user(guild.id, i.user.id, tr.id)) this.checkins.setPrivate(guild.id, i.user.id, tr.id, false);
        const imported = done?.imported ?? 0;
        return void i.reply({
          content: [
            `📍 ${tr.emoji} **${tr.name}** now logs in <#${ch.id}>. Write lines like \`${this.today().slice(5).replace("-", ".")} ${tr.id} ${example(tr)}\` there and I'll log them; other notes there stay notes.`,
            imported ? `📈 Found **${imported}** earlier ${tr.name.toLowerCase()} line${imported === 1 ? "" : "s"} there and added them to your history.` : "",
          ]
            .filter(Boolean)
            .join("\n"),
          ephemeral: true,
        });
      }
      case "list":
        return void i.reply({ content: this.listText(guild.id, i.user.id), ephemeral: true });
      case "history": {
        const tr = pickTracker();
        const days = i.options.getInteger("days") ?? 30;
        const view = this.historyView(guild.id, i.user.id, tr, days);
        return void i.reply({ ...view, ephemeral: true });
      }
      case "new":
        return void i.showModal(this.customModal(guild.id));
      case "remove": {
        const tr = pickTracker();
        if (tr.builtin) return void i.reply({ content: "Built-in check-ins can't be removed, only switched off.", ephemeral: true });
        const canManage = member.permissions.has(PermissionFlagsBits.ManageRoles);
        if (tr.createdBy !== i.user.id && !canManage) return void i.reply({ content: "Only the person who made it (or someone who can manage roles) can remove it.", ephemeral: true });
        await i.deferReply({ ephemeral: true });
        this.checkins.removeCustom(guild.id, tr.id);
        for (const u of this.checkins.active(guild.id).filter((x) => x.tracker_id === tr.id)) this.checkins.setOn(guild.id, u.user_id, tr, false, this.today());
        const roleId = this.store.getState(`role:${guild.id}:t:${tr.id}`);
        const role = roleId ? guild.roles.cache.get(roleId) : undefined;
        if (role?.editable) await role.delete("Dodo: check-in removed").catch(() => {});
        const welcome = this.state<PickerState>(`rolepicker:${guild.id}`);
        if (welcome) await this.ensurePicker(guild, welcome.channelId).catch(() => {});
        return void i.editReply(`🗑️ Removed ${tr.emoji} **${tr.name}** from the menu and its role. Logs people saved are kept.`);
      }
    }
  }

  private listText(guildId: string, userId: string): string {
    const today = this.today();
    const mine = new Map(this.checkins.mine(guildId, userId).map((u) => [u.tracker_id, u]));
    const lines = ["📋 **Your check-ins**"];
    const on = this.checkins.trackers(guildId).filter((tr) => mine.get(tr.id)?.enabled);
    if (!on.length) lines.push("None yet. Pick some in the welcome channel menu, or `/checkin on`.");
    for (const tr of on) {
      const u = mine.get(tr.id)!;
      const logs = this.checkins.logs(guildId, userId, tr.id, addDays(today, -60));
      const last = logs[logs.length - 1];
      const week = daysLoggedThisWeek(new Set(logs.map((l) => l.day)), today);
      lines.push(
        `${tr.emoji} **${tr.name}** · asks at ${prettyTime(u.ask_at)}${u.private ? " · 🔒 DMs only" : ""}${last ? ` · last: ${valueText(tr, last)} (${last.day === today ? "today" : last.day})` : ""}${week ? ` · ${week}/7 this week` : ""}`,
      );
    }
    const off = this.checkins.trackers(guildId).filter((tr) => !mine.get(tr.id)?.enabled);
    if (off.length) lines.push("", `**More you can add:** ${off.map((tr) => `${tr.emoji} ${tr.name}`).join(" · ")}`, "_Tap them in the welcome channel menu, or `/checkin on`._");
    return lines.join("\n").slice(0, 1990);
  }

  private historyView(guildId: string, userId: string, tr: Tracker, days: number) {
    const today = this.today();
    const logs = this.checkins.logs(guildId, userId, tr.id, addDays(today, -(days - 1)));
    if (!logs.length) return { content: `${tr.emoji} No ${tr.name} logs in the last ${days} days.`, files: [] as AttachmentBuilder[] };
    const daily = perDay(logs);
    const lines = [`${tr.emoji} **${tr.name}**, last ${days} days · ${daily.length} day${daily.length === 1 ? "" : "s"} logged`];
    const files: AttachmentBuilder[] = [];
    if (tr.kind === "number" || tr.kind === "scale") {
      const vals = daily.filter((l) => l.value !== null).map((l) => l.value!);
      const unit = daily[daily.length - 1]!.unit || tr.unit;
      lines.push(`${sparkline(vals)}  low ${Math.min(...vals)} · high ${Math.max(...vals)}${unit && unit !== "/10" ? ` ${unit}` : ""}`);
      if (vals.length >= 2) {
        const png = chartPng([{ label: `${tr.name}${unit ? ` (${unit})` : ""}`, points: daily.filter((l) => l.value !== null).map((l) => ({ at: l.taken_at ?? l.logged_at, value: l.value! })) }], `${tr.name}, last ${days} days`, this.hooks.timezone);
        files.push(new AttachmentBuilder(png, { name: `${tr.id}.png` }));
      }
    }
    for (const l of daily.slice(-10).reverse()) lines.push(`\`${l.day}\` ${valueText(tr, l)}${l.taken_at && tr.askTime ? ` · ${discordTime(l.taken_at, "t")}` : ""}`);
    return { content: lines.join("\n").slice(0, 1990), files };
  }

  /** Each switched-on check-in's last two weeks, for the weekly recap. Check-ins kept in DMs only come along when `withPrivate`. */
  recapWeeks(guildId: string, userId: string, today: string, withPrivate: boolean): { weeks: CheckinWeek[]; hidden: number } {
    const from = addDays(today, -6);
    const prevFrom = addDays(from, -7);
    const weeks: CheckinWeek[] = [];
    let hidden = 0;
    for (const u of this.checkins.mine(guildId, userId).filter((x) => x.enabled)) {
      const tr = this.checkins.tracker(guildId, u.tracker_id);
      if (!tr) continue;
      if (u.private && !withPrivate) {
        hidden++;
        continue;
      }
      const logs = this.checkins.logs(guildId, userId, tr.id, prevFrom);
      weeks.push({ tr, week: logs.filter((l) => l.day >= from && l.day <= today), before: logs.filter((l) => l.day < from) });
    }
    return { weeks, hidden };
  }

  /** Has anyone in this server got check-ins on? (For the Sunday recap's list of people.) */
  users(guildId: string): string[] {
    return [...new Set(this.checkins.active(guildId).map((u) => u.user_id))];
  }

  /** The area a check-in lives in, for messages. */
  static areaName(tr: Tracker): string {
    return areaOf(tr.area)?.category ?? tr.area;
  }
}

export { PLUS };
