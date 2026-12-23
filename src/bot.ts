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
  StringSelectMenuBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type Interaction,
  type Message,
  type ModalSubmitInteraction,
  type PartialMessage,
  type SendableChannels,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
  type TextChannel,
  type MessageActionRowComponentBuilder,
} from "discord.js";
import type { Config } from "./config.js";
import { parseJson, type Brain } from "./brain/brain.js";
import { QuotaError } from "./brain/limiter.js";
import { CHANNEL_MODES, type ChannelMode, type StoredChannel, type StoredMessage, type Store } from "./db.js";
import { AREAS, areaOfCollection, collection, collectionForChannel, defaultModeFor, emojiFor, isInboxLike } from "./collections.js";
import { triage, planFor, type TriageInput, type TriageItem } from "./triage.js";
import { extractUrls, platformOf, renderSummary, summarizeLink, worthSummarizing } from "./links.js";
import { Library } from "./library.js";
import { SavesUi } from "./saves.js";
import { answerQuestion, jumpLink, searchQuery, splitByAudience } from "./answer.js";
import { renderList } from "./lists.js";
import { askModal, billChecklist, guideFor, guidePath, listLines, localTime, nextDaily, nextMonthly, parseBills, parseBirthdayLines, parseTime, renderWalkthrough, timeLabel, type Ask } from "./life/guides.js";
import { weeklyReview } from "./review.js";
import { RECAP_CHANNEL, checkinLine, composeRecap, recapWindow, screenCallouts } from "./recap.js";
import { perDay } from "./checkins.js";
import {
  applyGarden,
  guessCollections,
  planGarden,
  planIsEmpty,
  planSummary,
  readServer,
  renderGarden,
  takeSnapshot,
  undoGarden,
  ARCHIVE,
  type ApplyResult,
  type GardenPlan,
  type Member,
  type Snapshot,
} from "./garden.js";
import { SYSTEMS, findSystem, playbook, system } from "./life/systems.js";
import { SMALL_START, addDays, weekdayOf, digestFor, needsSetup, nextSuggestion, scorecard, startsWithSetup, type Slot } from "./life/schedule.js";
import { birthdayLabel, packingList, parseBirthday, renderBoard, renderDigest, startCard, systemLine, upcomingBirthdays, type DigestRecord } from "./life/ui.js";
import { commandData } from "./commands.js";
import { PANEL, PANEL_TEXT, addressedText, classifyIntent, describeCall, legacyName, looksLikeCommand, matchIntent, permissionFor, type CommandCall } from "./intents.js";
import { NeedsTap, asCommand, messageCommand, optionsFor } from "./surface.js";
import { GARDEN_PARTS, OPTIMIZE_PARTS, PART_INFO, PICK_AREAS, allPick, decodePick, describePick, encodePick, filterGarden, type Pick, type PickArea, type Part } from "./pick.js";
import { kit as kitOf, planKit, renderKit } from "./kits.js";
import { GUIDE_CHANNEL, WINDOW_DAYS, channelIntro, channelRank, filterOptimize, optimizeIsEmpty, planOptimize, renderGuide, renderOptimize, sectionBlurb, type GuideSection, type OptimizePlan } from "./optimize.js";
import { discordTime, localClock, nextRepeat, type Repeat } from "./time.js";
import { describeImages, imageAttachments, imageParts } from "./media.js";
import { barChartPng, chartPng, toSeries } from "./charts.js";
import { MacroLog, addDays as macroAddDays, dayTotals as dayTotalsOf, dayTitle, foodPostsFor, macroText, postsSig, readFood, resolveMacroDay, usualOf, type MacroDay } from "./macros.js";
import { CheckinStore } from "./checkins.js";
import type { Part as AiPart } from "./brain/brain.js";
import { ScreenLog, SCREEN_WORDS, dayFor, dayLabel, readScreenshot, readingLine, screenGuide, screenSummary, type Device } from "./screentime.js";
import { buildTimeline, dayBounds, dayTotals, timelineText, weekLines, type DayData, type DayTotals } from "./timeline.js";
import { printPdf, type PrintExtras, type PrintInput } from "./print.js";
import { fetchWorld, type WorldFeed } from "./news.js";
import { dailyPuzzles, makeSudoku } from "./puzzles.js";
import { eventLines, type GoogleCalendar } from "./calendar.js";
import type { ConnectorBackend } from "./connector.js";
import { GameLog, gameSummary, playingFrom, sessionLines, duration } from "./games.js";
import { isDisallowedIntents } from "./startup.js";
import { Routines, type FeatureDM } from "./routines.js";
import { FORMS, defaultSub, formDef, formLinks, formsCard, inviteCard, inviteMenu, isDue, reminderCard, whenLabel as formWhen, whenMenus, type FormSub, type FormSubs } from "./forms.js";
import { FitbitClient, authUrl, checkinText, codeFrom, exchangeCode, fitLine, isSignedOut, refreshTokens, type FitDay, type FitTokens } from "./fitbit.js";
import { inDaysLabel, birthdayCard, birthdayReminder, featureCard, hourLabel, hourMenu, leadsLabel, leadsMenu, offCard, parseLeads, removeMenu, DAILY_HOURS, type Card, type PersonRow } from "./setup.js";
import { PLAIN_TAKE, QUOTE_BANK, answerQuiz, cleanQuote, isQuoteChannel, isVocabChannel, pickQuote, pickWord, quizCard, quoteCard, seedOf, vocabFromPost, wordsFromSaved, type QuizState, type QuoteTake, type Word } from "./daily.js";
import { WELCOME_CHANNEL, faq, findFaq, renderChecklist, welcomeButtons, welcomePosts, type ChannelIds, type CheckItem } from "./welcome.js";
import {
  CHAPTER_TITLE,
  SETUP_CHAPTERS,
  chaptersFor,
  gid,
  guideMenu,
  guideModal,
  guideView,
  isChapter,
  isGuideForm,
  markDone,
  neighbour,
  parseDuration,
  parseGid,
  parseRemindWhen,
  screenStepView,
  type ChapterId,
  type GuideContext,
  type GuideProgress,
} from "./guide.js";
import { whenLabel } from "./when.js";
import { Steward } from "./tidy.js";
import { PaperService } from "./paper/service.js";
import { PaperDiscord, issueControls, paperNote, sourceChannels, withArchivedThreads } from "./paper/discord.js";
import type { IssueTrigger } from "./paper/dates.js";
import type { Issue } from "./paper/types.js";
import { changesSince, readDeployStatus, readVersion, updateNotice, versionLines } from "./version.js";

const log = (...args: unknown[]) => console.log(new Date().toISOString(), ...args);
const DAY = 86_400_000;
/** A short pause so a long history import never holds up live commands on a small server. */
const breather = () => new Promise<void>((resolve) => setTimeout(resolve, 25));

/** Text channels and threads the bot can store messages from. */
/**
 * A message from a person, or from a webhook someone set up (shortcuts, AI-chat logs). Not Dodo's own replies:
 * a reply to a button tap also comes with a webhook id (the app's own), and treating those as yours made Dodo
 * answer itself ("🗑️ Removed Kurbo." got searched like a question).
 */
export function isHumanMessage(
  m: { author: { bot: boolean; id: string }; webhookId: string | null; applicationId: string | null; interactionMetadata?: unknown; interaction?: unknown },
  botId: string | null,
): boolean {
  if (!m.author.bot) return true;
  if (!m.webhookId) return false;
  if (botId && (m.author.id === botId || m.webhookId === botId || m.applicationId === botId)) return false;
  if (m.interactionMetadata || m.interaction) return false;
  return true;
}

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

export class Dodo implements ConnectorBackend {
  readonly client: Client;
  /** Servers being reorganized right now, so a double tap can't run two at once. */
  private reorganizing = new Set<string>();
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
    this.games = new GameLog(store.db);
    this.screen = new ScreenLog(store.db);
    this.macros = new MacroLog(store.db);
    this.client = this.makeClient(true);
    this.routines = new Routines(() => this.client, store, {
      timezone: config.timezone,
      morningHour: config.morningHour,
      feature: (guild, member, key, on) => this.setFeature(guild, member, key, on),
      featureOn: (guildId, userId, key) => this.featureOn(guildId, userId, key),
      enabled: { fitbit: Boolean(config.fitbit) },
    });
    this.fitbit = config.fitbit ? new FitbitClient(config.fitbit, undefined, (m) => log(m)) : null;
    this.paper = new PaperService({
      store,
      brain,
      config: { timezone: config.timezone, eveningHour: config.eveningHour, ...config.paper },
      botUserId: () => this.client.user?.id ?? null,
      calendar: (g, u, from, to) => this.calendarEvents(g, u, from, to),
      worldNews: async (day) => (await this.worldFeed(day)).news,
    });
    this.paperUi = new PaperDiscord(this.paper, store);
    this.saves = new SavesUi({
      store,
      brain,
      library: new Library(store.db),
      guildFor: (userId) => this.client.guilds.cache.find((g) => g.members.cache.has(userId)) ?? null,
      log,
    });
    this.steward = new Steward(() => this.client, store, {
      timezone: config.timezone,
      quietDays: config.quietDays,
      routines: this.routines,
      undo: (guild) => this.undoLayout(guild),
    });
  }

  /** The weekly tidy, new-channel checks, archive weeding and /transfer. */
  readonly steward: Steward;

  /** The Instagram saves library: shared reels, the one-time export import, folders and search by meaning. */
  readonly saves: SavesUi;

  /** Dodo Daily, the four-page paper (a per-person printout style). */
  readonly paper: PaperService;
  private paperUi: PaperDiscord;

  /** Daily check-ins by DM and the pick-your-routines role menu. */
  readonly routines: Routines;

  /** Game time and setup status. */
  private games: GameLog;
  /** Screen time read from screenshots. */
  private screen: ScreenLog;
  private macros: MacroLog;
  private macroWarming = new Set<string>();
  /** False when Presence Intent is off in the Developer Portal, so game time can't be seen. */
  presenceOn = true;

  private makeClient(presence: boolean): Client {
    return new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
        ...(presence ? [GatewayIntentBits.GuildPresences] : []),
      ],
      partials: [Partials.Channel, Partials.Message, Partials.Reaction],
    });
  }

  async start(): Promise<void> {
    this.listen();
    try {
      await this.client.login(this.config.discordToken);
    } catch (err) {
      if (!isDisallowedIntents(err)) throw err;
      // Presence Intent is the optional one (game time). Start without it rather than not at all.
      log("Presence Intent is off in the Discord Developer Portal, so game time is paused. Starting without it.");
      await this.client.destroy();
      this.presenceOn = false;
      (this as { client: Client }).client = this.makeClient(false); // swapped once, before anything else uses it
      this.listen();
      await this.client.login(this.config.discordToken);
    }
  }

  private listen(): void {
    const c = this.client;
    c.once(Events.ClientReady, () => this.onReady().catch((e) => log("startup error", e)));
    c.on(Events.MessageCreate, (m) => this.onMessage(m).catch((e) => log("message error", e)));
    c.on(Events.MessageUpdate, (_, m) => this.onEdit(m).catch((e) => log("edit error", e)));
    c.on(Events.MessageDelete, (m) => this.onDelete(m).catch((e) => log("delete error", e)));
    c.on(Events.InteractionCreate, (i) => this.onInteraction(i).catch((e) => log("interaction error", e)));
    c.on(Events.MessageReactionAdd, (r, u) =>
      this.routines
        .onReaction(r, u, true)
        .then((menu) => (menu ? undefined : this.onReaction(r.message.id, r.emoji.name, u.id)))
        .catch((e) => log("reaction error", e)),
    );
    c.on(Events.MessageReactionRemove, (r, u) => this.routines.onReaction(r, u, false).catch((e) => log("reaction error", e)));
    c.on(Events.GuildMemberUpdate, (before, after) => this.routines.onMemberUpdate(before, after).catch((e) => log("role sync error", e)));
    c.on(Events.ChannelCreate, (ch) => {
      if (isStorable(ch)) this.store.upsertChannel(ch.id, ch.guildId, ch.name, defaultModeFor(ch.name));
      this.steward.onChannelCreate(ch).catch((e) => log("new channel check error", e));
    });
    c.on(Events.GuildCreate, (g) => this.syncGuild(g).catch((e) => log("guild sync error", e)));
    c.on(Events.PresenceUpdate, (_, p) => {
      if (p.guild && p.userId) this.onPresence(p.guild.id, p.userId, p.activities);
    });
    c.on(Events.GuildMemberAdd, (mem) => this.greetMember(mem).catch((e) => log("welcome DM error", e)));
  }

  // ───────────────────────── startup ─────────────────────────

  /** After a restart: tell the server owner what's new (or that an update was rolled back), once. */
  private async announceUpdate(): Promise<void> {
    const cur = readVersion();
    const status = readDeployStatus();
    const prev = this.store.getState("running_version");
    const changes = cur && prev && prev !== cur.sha ? changesSince(prev, cur.sha) : [];
    const { text, failureKey } = updateNotice(prev, cur, changes, status, this.store.getState("reported_update_failure"));
    if (cur) this.store.setState("running_version", cur.sha);
    if (failureKey) this.store.setState("reported_update_failure", failureKey);
    if (!text) return;
    const guild = this.client.guilds.cache.first();
    const owner = guild ? await guild.fetchOwner().catch(() => null) : null;
    if (owner) await owner.send({ content: text.slice(0, 1990), allowedMentions: { parse: [] } }).catch((e) => log("update DM failed", e));
    log(text);
  }

  private async onReady(): Promise<void> {
    log(`Logged in as ${this.client.user?.tag} in ${this.client.guilds.cache.size} server(s)`);
    // Timers first, so reminders and check-ins run while history is still loading.
    setInterval(() => this.checkReminders().catch((e) => log("reminder error", e)), 20_000);
    setInterval(() => this.flushLists().catch((e) => log("list error", e)), 15_000);
    setInterval(() => this.runLinkWorker().catch((e) => log("link worker error", e)), 60_000);
    setInterval(() => this.runBacklog().catch((e) => log("backlog error", e)), 10 * 60_000);
    setInterval(() => this.maybeWeeklyReview().catch((e) => log("review error", e)), 5 * 60_000);
    setInterval(() => this.lifeTick().catch((e) => log("life systems error", e)), 60_000);
    setInterval(() => this.dailyTick().catch((e) => log("daily DM error", e)), 60_000);
    setInterval(() => this.gameTick().catch((e) => log("game time error", e)), 60_000);
    setInterval(() => this.routines.tick().catch((e) => log("check-in error", e)), 60_000);
    setInterval(() => this.steward.tick().catch((e) => log("tidy error", e)), 60_000);
    setInterval(() => this.saves.tick().catch((e) => log("saves library error", e)), 60_000);
    this.games.closeStale(); // sessions cut off while the bot was offline end where they were last seen
    void this.announceUpdate().catch((e) => log("update notice error", e));
    void this.runBacklog();
    for (const guild of this.client.guilds.cache.values()) await this.syncGuild(guild);
  }

  private async syncGuild(guild: Guild): Promise<void> {
    await guild.commands.set(commandData);
    await guild.members.fetch();
    this.resumeGames(guild);
    const channels = await guild.channels.fetch();
    const threads = await guild.channels.fetchActiveThreads().catch(() => null);
    const all = [...channels.values(), ...(threads?.threads.values() ?? [])].filter(
      (c): c is GuildBasedChannel => c !== null && isStorable(c),
    );
    for (const ch of all) {
      this.store.upsertChannel(ch.id, guild.id, ch.name, defaultModeFor(ch.name));
      const known = this.store.channels(guild.id).find((c) => c.id === ch.id);
      if (!known?.collection) {
        const coll = collectionForChannel(ch.name) ?? (ch.isThread() && ch.parent ? collectionForChannel(ch.parent.name) : null);
        if (coll) this.store.setChannelCollection(ch.id, coll);
        if (coll && !known?.area) this.store.setChannelPlace(ch.id, areaOfCollection(coll), known?.owner_id ?? null);
      }
    }
    log(`Synced ${guild.name}: ${all.length} channels. Backfilling history…`);
    for (const ch of all) await this.backfill(ch).catch((e) => log(`backfill #${ch.name} failed:`, e.message));
    log(`Backfill done for ${guild.name}.`);
    await this.ensureWelcome(guild, false).catch((e) => log("welcome channel error", e.message));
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
        after = sorted[sorted.length - 1]!.id;
        saved += this.store.transaction(() => {
          let n = 0;
          for (const m of sorted) if (this.saveIncoming(m, true)) n++;
          this.store.setLastBackfilled(ch.id, after);
          return n;
        });
        await breather(); // let slash commands and buttons through between batches
      }
    } else {
      // First time: walk back through the whole history.
      let before: string | undefined;
      let newest: string | null = null;
      for (;;) {
        const batch = await ch.messages.fetch({ limit: 100, before });
        if (batch.size === 0) break;
        saved += this.store.transaction(() => {
          let n = 0;
          for (const m of batch.values()) {
            if (this.saveIncoming(m, true)) n++;
            if (!newest || BigInt(m.id) > BigInt(newest)) newest = m.id;
          }
          return n;
        });
        before = [...batch.values()].sort((a, b) => a.createdTimestamp - b.createdTimestamp)[0]!.id;
        await breather(); // let slash commands and buttons through between batches
      }
      if (newest) this.store.setLastBackfilled(ch.id, newest);
    }
    this.backfilled.add(ch.id);
    if (saved) log(`  #${ch.name}: saved ${saved} messages`);
  }

  // ───────────────────────── incoming messages ─────────────────────────

  private isHuman(m: Message): boolean {
    return isHumanMessage(m, this.client.user?.id ?? null);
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
    // "182.4 at 7am" in #weight is a check-in, logged without the AI.
    if (await this.routines.onChannelMessage(m)) {
      this.store.markFiled(m.id, 2);
      return;
    }
    if (mode === "save") return; // kept and searchable, never sent to the AI

    const mentioned = m.mentions.users.has(this.client.user!.id);
    const channelName = (m.channel as GuildBasedChannel).name;

    // Replying to one of the bot's cards (or @-ing it in a reply) = a correction.
    if (m.reference?.messageId) {
      const target = this.store.entryByCard(m.reference.messageId) ?? (mentioned ? this.store.entry(m.reference.messageId) : null);
      if (target) return this.correct(m, target.message_id);
    }

    if (hasImage(m) && (SCREEN_WORDS.test(m.content) || channelName === "screen-time")) {
      this.store.markFiled(m.id, 2);
      return this.takeScreenshot(m, m.guild);
    }

    if (channelName === "ask") {
      this.store.markFiled(m.id, 2);
      if (await this.tryPlainWords(m, m.guild, m.content)) return;
      return this.answer(m, m.content);
    }
    // "@Dodo print my paper" or "dodo, turn on screen time" anywhere runs it.
    if ((mentioned || addressedText(m.content).addressed) && (await this.tryPlainWords(m, m.guild, m.content))) return;
    if (await this.quickReply(m)) return;
    this.enqueue(m.id); // @-mentions go through sorting too: "@bot remember…" files, "@bot what…" answers
  }

  private async onDirectMessage(m: Message): Promise<void> {
    const guild = this.client.guilds.cache.find((g) => g.members.cache.has(m.author.id));
    if (!guild) return;
    // Instagram's export file, sent to start (or add to) the saves library.
    if (await this.saves.onDirectMessage(m, guild)) return;
    // A picture sent to Dodo by someone tracking screen time (or saying it's screen time) is their screenshot.
    if (hasImage(m)) {
      const prompted = m.reference?.messageId ? this.store.getState(`stprompt:${m.reference.messageId}`) : null;
      if (prompted || this.screen.isOn(guild.id, m.author.id) || SCREEN_WORDS.test(m.content)) return this.takeScreenshot(m, guild, prompted ?? undefined);
    }
    // An answer to a check-in question ("182.4 at 7:10am", or a reply to the question).
    if (await this.routines.onDirectMessage(m, guild)) return;
    // "print my paper", "what did I eat yesterday": plain words that ask for a feature run it.
    if (await this.tryPlainWords(m, guild, m.content)) return;
    await this.answer(m, m.content, guild);
  }

  private async onEdit(m: Message | PartialMessage): Promise<void> {
    if (!this.store.message(m.id)) return;
    const full = m.partial ? await m.fetch().catch(() => null) : m;
    if (!full) return;
    this.store.updateMessageContent(full.id, full.content);
    this.paper.onMessageChanged(full.id, false);
    if (this.store.channelMode(full.channelId) !== "full" || !this.store.entry(full.id)) return;
    // Already filed: re-sort quietly (no new reactions, cards, or reminders).
    const row = this.store.message(full.id)!;
    const [item] = await triage(this.brain, [this.toTriageInput(row)], this.config.timezone).catch(() => []);
    if (item) await this.apply(row, item, false);
  }

  private async onDelete(m: Message | PartialMessage): Promise<void> {
    this.paper.onMessageChanged(m.id, true);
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
      for (const r of rows) {
        if (SCREEN_WORDS.test(this.store.mediaFor(r.id) ?? "") && this.screen.isOn(r.guild_id, r.author_id)) {
          const msg = await this.fetchMessage(r.channel_id, r.id);
          const guild = this.client.guilds.cache.get(r.guild_id);
          if (msg && guild) await this.takeScreenshot(msg, guild);
        }
      }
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
    const content = botId ? r.content.replaceAll(`<@${botId}>`, "@Dodo").replaceAll(`<@!${botId}>`, "@Dodo") : r.content;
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
    if (item.birthday && item.group) {
      const [month, day] = item.birthday.split("-").map(Number) as [number, number];
      this.store.setBirthday(row.guild_id, item.group, month, day, row.author_id, row.id);
    }
    for (const url of urls) this.store.addLink(row.id, url, platformOf(url));
    this.saves.onShared(row); // Instagram posts and reels also go into your saves library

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
    await this.lifeHooks(msg, row, item, entry.collection).catch((e) => log("life hook error", e));
    if (urls.length) void this.runLinkWorker();
  }

  /** Post a small card in the collection's own channel when something was dropped somewhere general. */
  private async copyToHome(row: StoredMessage, coll: string): Promise<void> {
    const home = this.homeChannel(row.guild_id, coll, row.author_id);
    if (!home || home === row.channel_id || !isInboxLike(this.channelName(row.channel_id))) return;
    if (!this.canShare(row.guild_id, row.channel_id, home)) return; // don't move private stuff somewhere more public
    const e = this.store.entry(row.id)!;
    const ch = this.client.channels.cache.get(home);
    if (!ch?.isSendable()) return;
    const group = e.group_key ? ` · for **${e.group_key}**` : "";
    const card = await ch.send({
      content: `${emojiFor(coll)} **${e.title}**${group}\n${e.summary ? `${e.summary}\n` : ""}_from ${row.author_name} in <#${row.channel_id}> · ${discordTime(row.created_at)} · [jump](<${jumpLink(row.guild_id, row.channel_id, row.id)}>) · reply to fix, ❌ to undo_`,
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
    // "find that pasta reel I saved": your Instagram saves answer, privately.
    if (await this.saves.maybeAnswer(m, question, guild).catch((e) => (log("saves answer error", e), false))) return;
    const asker = guild.members.cache.get(m.author.id) ?? (await guild.members.fetch(m.author.id).catch(() => null));
    if (!asker) return;
    if ("sendTyping" in m.channel) await m.channel.sendTyping().catch(() => {});
    try {
      const result = await this.answerFor(guild, asker, question, m.guild ? m.channelId : null);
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

  /** Answer a question for one person. `channelId` is where the answer will be shown; null means only the asker sees it. */
  private async answerFor(guild: Guild, asker: GuildMember, question: string, channelId: string | null) {
    const askerCanView = this.viewableBy(guild, asker);
    const audience = channelId ? this.audienceCanView(guild, channelId) : null;
    const { shareable, hidden } = splitByAudience(askerCanView, audience);
    const modes = new Map(this.store.channels(guild.id).map((c) => [c.id, c.mode]));
    const names = new Map(this.store.channels(guild.id).map((c) => [c.id, c.name]));
    const alone = audience === null || this.humansWhoCanSee(guild, channelId!) <= 1;
    return answerQuestion(this.brain, this.store, {
      guildId: guild.id,
      question: question.replace(/<@!?\d+>/g, "").trim(),
      asker: asker.displayName,
      aiChannels: [...shareable].filter((id) => modes.get(id) === "full"),
      saveOnlyChannels: [...shareable].filter((id) => modes.get(id) === "save"),
      hiddenChannels: [...hidden],
      channelNames: names,
      reminders: this.store.upcomingReminders(guild.id, Date.now() + 14 * DAY).filter((r) => shareable.has(r.channel_id)),
      // Your calendar and game time only show up in answers only you can see (DMs) or when you're alone in the channel.
      calendar: alone ? await this.calendarText(guild.id, [asker.id], 14) : "",
      timeZone: this.config.timezone,
      activity: alone ? this.gameContext(guild.id, asker.id) : "",
    });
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
            this.saves.onSummary(link.message_id, link.url, s.title, [...s.takeaways, s.verdict, s.tags.join(", ")].join("\n"), s.creator);
            const e = this.store.entry(row.id);
            if (e) {
              this.store.saveEntry({ ...e, title: s.title, summary: s.verdict, tags: [...new Set([...s.tags, ...e.tags])].slice(0, 6) });
              this.markListDirty(row.guild_id, e.collection);
              if (e.card_channel_id && e.card_message_id) {
                const card = await this.fetchMessage(e.card_channel_id, e.card_message_id);
                await card?.edit(`${text}\n_from ${row.author_name} · ${discordTime(row.created_at)} · [jump](<${jumpLink(row.guild_id, row.channel_id, row.id)}>)_`).catch(() => {});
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
    const rem = this.namedChannel(guildId, "reminders", "today");
    return rem && this.canShare(guildId, sourceChannel, rem) ? rem : sourceChannel;
  }

  /** The first of these channel names that exists (and isn't switched off). */
  private namedChannel(guildId: string, ...names: string[]): string | null {
    const all = this.store.channels(guildId).filter((c) => c.mode !== "off");
    for (const n of names) {
      const hit = all.find((c) => c.name === n);
      if (hit) return hit.id;
    }
    return null;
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
      await this.weeklyRecap(guild).catch((e) => log("weekly recap error", e));
    }
  }

  private async postReview(guild: Guild, channelId?: string): Promise<void> {
    const target = channelId ?? this.namedChannel(guild.id, "weekly-review", "today", "ask") ?? guild.systemChannelId;
    const ch = target ? this.client.channels.cache.get(target) : null;
    if (!ch?.isSendable() || !target) return;
    const allowed = this.audienceCanView(guild, target);
    const full = new Set([...allowed].filter((id) => this.store.channelMode(id) === "full"));
    const upcoming = this.store.upcomingReminders(guild.id, Date.now() + 7 * DAY).filter((r) => allowed.has(r.channel_id));
    const calendar = await this.calendarText(guild.id, this.store.calendars(guild.id).map((c) => c.user_id), 7);
    const text = await weeklyReview(this.brain, this.store, guild.id, full, upcoming, this.config.timezone, calendar);
    const chart = this.chartFile(guild.id, full, 30);
    await ch.send({ content: text, files: chart ? [chart] : [], allowedMentions: { parse: [] } });
    const extra = this.lifeReviewText(guild, allowed);
    if (extra) await ch.send({ content: extra, allowedMentions: { parse: [] } });
  }

  // ───────────────────────── slash commands + buttons ─────────────────────────

  private async onInteraction(i: Interaction): Promise<void> {
    if (i.isAutocomplete()) return i.commandName === "checkin" && i.options.getSubcommandGroup(false) !== "life" ? this.routines.onAutocomplete(i) : this.onAutocomplete(i);
    if (((i.isButton() || i.isStringSelectMenu()) && i.customId.startsWith("ck:")) || (i.isModalSubmit() && i.customId.startsWith("ckm:"))) {
      return (i.isButton() ? this.routines.onButton(i) : i.isStringSelectMenu() ? this.routines.onSelect(i) : this.routines.onModal(i as ModalSubmitInteraction)).catch(async (err) => {
        log("check-in button error", err);
        if (!i.replied && !i.deferred) await i.reply({ content: this.friendlyError(err), ephemeral: true }).catch(() => {});
      });
    }
    if ((i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) && i.customId.startsWith("gd:")) {
      return this.onGuideInteraction(i).catch(async (err) => {
        log("guide error", err);
        if (!i.replied && !i.deferred) await i.reply({ content: this.friendlyError(err), ephemeral: true }).catch(() => {});
      });
    }
    if ((i.isButton() || i.isStringSelectMenu() || i.isUserSelectMenu() || i.isModalSubmit()) && i.customId.startsWith("su:")) {
      return this.onSetupInteraction(i).catch(async (err) => {
        log("setup card error", err);
        if (!i.replied && !i.deferred) await i.reply({ content: this.friendlyError(err), ephemeral: true }).catch(() => {});
      });
    }
    if (i.isButton() && i.customId.startsWith("td:")) {
      return this.steward.onButton(i).catch(async (err) => {
        log("tidy button error", err);
        const msg = { content: this.friendlyError(err), ephemeral: true };
        if (i.replied || i.deferred) await i.followUp(msg).catch(() => {});
        else await i.reply(msg).catch(() => {});
      });
    }
    if ((i.isButton() || i.isStringSelectMenu()) && i.customId.startsWith("pp:")) {
      return this.paperUi.onComponent(i).catch(async (err) => {
        log("paper button error", err);
        if (!i.replied && !i.deferred) await i.reply({ content: this.friendlyError(err), ephemeral: true }).catch(() => {});
      });
    }
    if (i.isButton() && i.customId.startsWith("dd:")) {
      return this.onDodoButton(i).catch(async (err) => {
        log("dodo button error", err);
        const msg = { content: this.friendlyError(err), ephemeral: true };
        if (i.replied || i.deferred) await i.followUp(msg).catch(() => {});
        else await i.reply(msg).catch(() => {});
      });
    }
    if ((i.isButton() || i.isStringSelectMenu() || i.isModalSubmit()) && i.customId.startsWith("lib:")) {
      return this.saves.onComponent(i).catch(async (err) => {
        log("saves button error", err);
        if (!i.replied && !i.deferred) await i.reply({ content: this.friendlyError(err), ephemeral: true }).catch(() => {});
      });
    }
    if (i.isButton() && i.customId.startsWith("tour:")) return this.onTourButton(i);
    if (i.isStringSelectMenu() && i.customId.startsWith("pk:")) return this.onPickMenu(i);
    if (i.isButton() && !i.guild) {
      // A result sent by DM (from plain words or a /dodo button) can carry buttons too: they act in your server.
      const home = this.homeGuild(i.user.id);
      if (home) return this.onInteraction(asCommand(i, "", { guild: home, member: home.members.cache.get(i.user.id) ?? null }) as unknown as ButtonInteraction);
    }
    if (i.isButton()) {
      const [kind, action, arg, x, y] = i.customId.split(":");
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
      } else if (kind === "life") {
        await this.onLifeButton(i);
      } else if (kind === "garden") {
        await this.onGardenButton(i, action!, action === "keep" ? { parts: new Set(GARDEN_PARTS.filter((p) => p !== "archive")), areas: new Set(PICK_AREAS) } : decodePick(arg, x));
      } else if (kind === "opt") {
        const pick = action === "keep" ? { parts: new Set(OPTIMIZE_PARTS.filter((p) => p !== "archive")), areas: new Set(PICK_AREAS) } : decodePick(x, y);
        await this.onOptimizeButton(i, action!, arg === "everyone" ? "everyone" : "me", pick);
      } else if (kind === "kit") {
        await this.onKitButton(i, action!, arg ?? "");
      } else if (kind === "st") {
        await this.onScreenButton(i);
      } else if (kind === "print") {
        await this.onPrintButton(i, arg!);
      }
      return;
    }
    if (i.isModalSubmit() && i.customId.startsWith("life:m:")) return this.onGuideModal(i);
    if (i.isStringSelectMenu() && i.customId.startsWith("life:ts:")) return this.onGuideTimePick(i);
    if (!i.isChatInputCommand() || !i.guild) return;
    try {
      await this.runSlash(i);
    } catch (err) {
      const msg = { content: this.friendlyError(err), ephemeral: true };
      if (i.deferred || i.replied) await i.editReply(msg.content);
      else await i.reply(msg);
    }
  }

  // ───────────────────────── one path for every way of asking ─────────────────────────

  /** A typed slash command. The 14 commands land on the same handlers the old ones did. */
  private async runSlash(i: ChatInputCommandInteraction): Promise<void> {
    const legacy = legacyName({
      command: i.commandName,
      group: i.options.getSubcommandGroup(false) ?? undefined,
      sub: i.options.getSubcommand(false) ?? undefined,
      hasQuestion: i.commandName === "guide" && Boolean(i.options.getString("question")),
    });
    await this.runCommand(legacy === i.commandName ? i : asCommand(i, legacy));
  }

  /** Run a call through a real interaction: /dodo say, a /dodo button, or a "Do it" tap. Works from DMs too. */
  private async runCall(i: ChatInputCommandInteraction | ButtonInteraction, guild: Guild, call: CommandCall): Promise<void> {
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    if (!member) return void i.reply({ content: "You'll need to be in the server for this.", ephemeral: true });
    const legacy = legacyName({ ...call, hasQuestion: Boolean(call.options?.question) });
    const run = asCommand(i, legacy, { guild, member, options: optionsFor(call, guild) });
    try {
      await this.runCommand(run);
    } catch (err) {
      const msg = this.friendlyError(err);
      if (run.deferred || run.replied) await run.editReply(msg).catch(() => {});
      else await run.reply({ content: msg, ephemeral: true }).catch(() => {});
    }
  }

  /** The first server this person shares with Dodo: where their DMs act. */
  private homeGuild(userId: string): Guild | null {
    return this.client.guilds.cache.find((g) => g.members.cache.has(userId)) ?? null;
  }

  /** What plain words ask for: free rules first, then one quick AI look if the words sound like an order. */
  private async intentFor(guild: Guild, text: string): Promise<CommandCall | null> {
    const ctx = { checkins: this.routines.checkins.trackers(guild.id).flatMap((t) => [t.id, t.name.toLowerCase()]) };
    const local = matchIntent(text, ctx);
    if (local) return local;
    if (!looksLikeCommand(text)) return null;
    return classifyIntent(this.brain, text, ctx).catch((err) => {
      log("intent AI error", err);
      return null;
    });
  }

  /** A "how do I…" question runs as help only when the FAQ has an answer; otherwise it's a question for search. */
  private helpHasAnswer(guild: Guild, call: CommandCall): boolean {
    const q = call.options?.question;
    return typeof q !== "string" || findFaq(q, faq(this.channelIds(guild.id))).length > 0;
  }

  /**
   * Plain words in a message that ask for a feature run it, and true comes back. Where only the
   * asker can see (a DM, or a channel that's just theirs) it runs right there; anywhere else it
   * offers a "Do it" button, so private things like food and screen time stay private.
   */
  private async tryPlainWords(m: Message, guild: Guild, text: string): Promise<boolean> {
    const call = await this.intentFor(guild, text);
    if (!call || !this.helpHasAnswer(guild, call)) return false;
    const member = await guild.members.fetch(m.author.id).catch(() => null);
    if (!member) return false;
    if (m.guild) this.store.markFiled(m.id, 2);
    const onlyThem = !m.guild || this.humansWhoCanSee(guild, m.channelId) <= 1;
    if (!onlyThem) {
      await this.offerTap(m, guild, call);
      return true;
    }
    const legacy = legacyName({ ...call, hasQuestion: Boolean(call.options?.question) });
    try {
      await this.runCommand(messageCommand(m, guild, member, legacy, optionsFor(call, guild)));
    } catch (err) {
      if (err instanceof NeedsTap) await this.offerTap(m, guild, call);
      else await m.reply({ content: this.friendlyError(err), allowedMentions: { repliedUser: false, parse: [] } }).catch(() => {});
    }
    return true;
  }

  /** One button that runs the call for the person who asked, privately. */
  private async offerTap(m: Message, guild: Guild, call: CommandCall): Promise<void> {
    this.store.setState(`dd-run:${m.id}`, JSON.stringify({ user: m.author.id, guild: guild.id, call }));
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`dd:run:${m.id}`).setLabel("Do it").setEmoji("▶️").setStyle(ButtonStyle.Primary));
    await m
      .reply({ content: `Tap to run \`${describeCall(call)}\`. Only you will see what comes back.`, components: [row], allowedMentions: { repliedUser: false, parse: [] } })
      .catch(() => {});
  }

  /** The /dodo home: every feature one tap away. Admin buttons only for people who can manage channels. */
  private dodoPanel(guild: Guild, member: GuildMember | null) {
    const admin = member?.permissions.has(PermissionFlagsBits.ManageChannels) ?? false;
    const items = PANEL.filter((p) => !p.admin || admin);
    const rows: ActionRowBuilder<ButtonBuilder>[] = [];
    for (let k = 0; k < items.length && rows.length < 5; k += 5) {
      rows.push(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          items.slice(k, k + 5).map((p) => new ButtonBuilder().setCustomId(`dd:p:${p.key}:${guild.id}`).setLabel(p.label).setEmoji(p.emoji).setStyle(p.admin ? ButtonStyle.Secondary : ButtonStyle.Primary)),
        ),
      );
    }
    return { content: PANEL_TEXT, components: rows };
  }

  /** /dodo: the panel, or whatever `say:` asks for (a feature, a how-to, or a question about what's saved). */
  private async runDodo(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    const say = i.options.getString("say")?.trim();
    if (!say) return void i.reply({ ...this.dodoPanel(guild, member), ephemeral: true });
    const call = await this.intentFor(guild, say);
    if (call?.command === "dodo") return void i.reply({ ...this.dodoPanel(guild, member), ephemeral: true });
    if (call && this.helpHasAnswer(guild, call)) return this.runCall(i, guild, call);
    if (!member) return void i.reply({ content: "You'll need to be in the server for this.", ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const result = await this.answerFor(guild, member, say, null);
    await i.editReply(result.text.slice(0, 1990));
  }

  private async onDodoButton(i: ButtonInteraction): Promise<void> {
    const [, kind, key, gid] = i.customId.split(":");
    if (kind === "p") {
      const item = PANEL.find((p) => p.key === key);
      const guild = this.client.guilds.cache.get(gid ?? "") ?? i.guild;
      if (!item || !guild) return void i.reply({ content: "That button is out of date. Type `/dodo` for a fresh one.", ephemeral: true });
      return this.runCall(i, guild, item.call);
    }
    if (kind === "run") {
      const raw = this.store.getState(`dd-run:${key}`);
      if (!raw) return void i.reply({ content: "That button is out of date. Just ask me again.", ephemeral: true });
      const saved = JSON.parse(raw) as { user: string; guild: string; call: CommandCall };
      if (saved.user !== i.user.id) return void i.reply({ content: "That button is for whoever asked. Tell me in your own words and I'll make you one.", ephemeral: true });
      const guild = this.client.guilds.cache.get(saved.guild);
      if (!guild) return void i.reply({ content: "I can't find that server anymore.", ephemeral: true });
      return this.runCall(i, guild, saved.call);
    }
  }

  private async runCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    // Plain words and buttons skip Discord's own command permissions, so check them here.
    const need = permissionFor(i.commandName);
    if (need && !i.memberPermissions?.has(PermissionFlagsBits[need])) {
      return void i.reply({ content: `That one is for people who can ${need === "ManageRoles" ? "manage roles" : "manage channels"} in this server.`, ephemeral: true });
    }
    switch (i.commandName) {
      case "dodo":
        return this.runDodo(i);
      case "checkin":
      case "roles":
        return this.routines.runCommand(i, () => this.ensureWelcome(guild, true));
      case "tidy":
      case "transfer":
        return this.steward.runCommand(i);
      case "saves":
        return this.saves.command(i);
      case "setup":
      case "garden": {
        if (i.commandName === "garden" && i.options.getSubcommand() === "undo") {
          await i.deferReply();
          await i.editReply(await this.undoLayout(guild));
          return;
        }
        await i.deferReply({ ephemeral: true });
        await i.editReply(await this.gardenPreview(guild));
        return;
      }
      case "optimize": {
        await i.deferReply({ ephemeral: true }); // reading the server takes longer than Discord's 3 seconds
        const want = i.options.getString("for") === "everyone" ? "everyone" : "me";
        await i.editReply(await this.optimizePreview(guild, i.user.id, want));
        return;
      }
      case "build": {
        await i.deferReply({ ephemeral: true });
        await i.editReply(await this.kitPreview(guild, i.user.id, i.options.getString("kit", true)));
        return;
      }
      case "life":
        return this.runLifeCommand(i);
      case "birthday": {
        const name = i.options.getString("name", true).trim().slice(0, 60);
        const when = parseBirthday(i.options.getString("date", true));
        if (!when) return void i.reply({ content: "I couldn't read that date. Try \"March 3\" or \"3/3\".", ephemeral: true });
        this.store.setBirthday(guild.id, name, when.month, when.day, i.user.id, null);
        await i.reply({ content: `🎂 Saved: ${name}, ${birthdayLabel(when)}. I'll remind you ${leadsLabel(this.birthdayLeads(guild.id, i.user.id))}.`, ephemeral: true });
        return;
      }
      case "birthdays": {
        const list = upcomingBirthdays(this.store.birthdays(guild.id), localClock(this.config.timezone).date, 366);
        const text = list.length
          ? list.map(({ b, inDays }) => `🎂 **${b.name}**: ${birthdayLabel(b)}${inDays === 0 ? " (today!)" : inDays <= 30 ? ` (in ${inDays} days)` : ""}`).join("\n")
          : "No birthdays yet. Say \"Mom's birthday is March 3\" anywhere, or use `/birthdays add`.";
        await i.reply({ content: text.slice(0, 1990), ephemeral: true });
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
          content: `📦 ${s.messages} messages saved · 🗂️ ${s.entries} filed · 🔗 ${s.links} links summarized · ⏰ ${s.reminders} reminders\n🔋 AI requests left today: ${this.brain.remaining("fast")} quick, ${this.brain.remaining("smart")} deep\n${versionLines(readVersion(), readDeployStatus()).join("\n")}\n\n**Setup**\n${renderChecklist(this.setupChecks(guild, i.user.id))}`.slice(0, 1990),
          ephemeral: true,
        });
        return;
      }
      case "help": {
        const q = i.options.getString("question")?.trim();
        const items = faq(this.channelIds(guild.id));
        if (!q) {
          return void i.reply({ content: `**New here?** \`/guide\` walks you through everything and sets it up with you.\n**Just tell me what you want:** DM me or use \`/dodo say:\` in plain words, like \"print my paper\".\n**Every feature as a button:** \`/dodo\`.\n\n${items.map((it) => `• ${it.q}`).join("\n")}`.slice(0, 1990), ephemeral: true });
        }
        const hits = findFaq(q, items);
        const ask = this.namedChannel(guild.id, "ask");
        const text = hits.length
          ? hits.map((it) => `**${it.q}**\n${it.a}`).join("\n\n")
          : `I don't have that in the FAQ yet. Ask in ${ask ? `<#${ask}>` : "#ask"} and I'll look through what's saved, or try \`/guide question:\` on its own for the list.`;
        return void i.reply({ content: text.slice(0, 1990), ephemeral: true });
      }
      case "welcome": {
        await i.deferReply({ ephemeral: true });
        const id = await this.ensureWelcome(guild, true);
        await i.editReply(id ? `Done: <#${id}> has the guide button and the FAQ. I keep it up to date on every restart.` : "I couldn't make the channel. Give my role **Manage Channels** in Server Settings → Roles.");
        return;
      }
      case "guide":
      case "tour": {
        const step = i.commandName === "guide" ? i.options.getString("step") : null;
        return this.openGuide(i, guild, isChapter(step ?? undefined) ? (step as ChapterId) : undefined);
      }
      case "games":
        return this.runGamesCommand(i);
      case "screentime":
        return this.runScreenCommand(i);
      case "macro":
        return this.runMacroCommand(i);
      case "recap":
        return this.runRecapCommand(i);
      case "timeline": {
        await i.deferReply({ ephemeral: true });
        const day = i.options.getString("day") === "yesterday" ? addDays(this.today(), -1) : this.today();
        await i.editReply(await this.timelineView(guild, i.user.id, day));
        return;
      }
      case "paper":
        return this.paperUi.onCommand(i, guild, async () => {
          const issue = await this.paper.issue(guild.id, i.user.id, { kind: "manual", eveningHour: this.config.eveningHour }, await this.paperChannels(guild, i.user.id), { preview: true });
          return { file: await this.paperFile(issue), issue };
        });
      case "printout": {
        const every = i.options.getString("every_day");
        const edition = i.options.getString("edition");
        if (edition === "daily" || edition === "classic") this.paper.setEdition(guild.id, i.user.id, edition);
        let note = "";
        if (every) {
          this.setPrintAuto(guild.id, i.user.id, every === "off" ? null : every === "morning" ? "morning" : "evening");
          if (every === "off") return void i.reply({ content: "🖨️ Stopped. `/printout` still makes one any time.", ephemeral: true });
          note = `\n📬 From now on I'll DM you a fresh one every ${every} at ${every === "evening" ? this.config.eveningHour : this.config.morningHour}:00.`;
        }
        await i.deferReply({ ephemeral: true });
        if (this.paper.edition(guild.id, i.user.id) === "daily") {
          // Asking for it counts as getting it: the paper is snapshotted, sent here, and the ledger advances once.
          const issue = await this.paper.issue(guild.id, i.user.id, { kind: "manual", eveningHour: this.config.eveningHour }, await this.paperChannels(guild, i.user.id));
          const sent = await i.editReply({ content: `${paperNote(issue)}${note}`, files: [await this.paperFile(issue)], components: issueControls(issue) }).catch(() => null);
          this.paper.delivered(guild.id, i.user.id, issue, [{ destination: "reply", status: sent ? "sent" : "failed", messageId: sent?.id ?? null }]);
          return;
        }
        const day = i.options.getString("day") === "yesterday" ? addDays(this.today(), -1) : this.today();
        const { file, pages } = await this.printout(guild, i.user.id, day, false);
        await i.editReply({ content: `${printNote(pages)}${note}`, files: [file] });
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
        // In a DM (from plain words) only you see the chart, so it can use everything you can see.
        const audience = guild.channels.cache.has(i.channelId) ? this.audienceCanView(guild, i.channelId) : this.viewableBy(guild, member);
        const visible = new Set([...this.viewableBy(guild, member)].filter((id) => audience.has(id) && this.store.channelMode(id) === "full"));
        const file = this.chartFile(guild.id, visible, days);
        await i.reply(file ? { files: [file] } : { content: "Not enough numbers yet. Post things like \"skin 6/10\" or \"slept 7h\" and I'll chart them.", ephemeral: true });
        return;
      }
      case "export": {
        const member = await guild.members.fetch(i.user.id);
        const visible = this.viewableBy(guild, member);
        const lines: string[] = [`# Dodo export — ${guild.name}`, ""];
        for (const c of [...new Set(this.store.channels(guild.id).map((c) => c.collection).filter(Boolean)), "other"]) {
          const entries = this.store.entriesIn(guild.id, c as string, 1000).filter((e) => visible.has(e.channel_id));
          if (!entries.length) continue;
          lines.push(`## ${collection(c as string)?.label ?? c}`, "");
          for (const e of entries) {
            lines.push(`- **${e.title}**${e.group_key ? ` (${e.group_key})` : ""} · ${whenLabel(e.created_at, this.config.timezone, true)} — ${e.summary} [link](${jumpLink(guild.id, e.channel_id, e.message_id)})`);
          }
          lines.push("");
        }
        const file = new AttachmentBuilder(Buffer.from(lines.join("\n")), { name: "dodo-export.md" });
        await i.reply({ content: "Here's everything you can see, as a file you can hand to any AI.", files: [file], ephemeral: true });
        return;
      }
    }
  }

  // ───────────────────────── life systems ─────────────────────────

  /** Check-ins being posted right now, so two quick taps can't post two. */
  private postingDigest = new Set<string>();

  private today(): string {
    return localClock(this.config.timezone).date;
  }

  /** Packing-list shortcuts. No AI needed. */
  private async quickReply(m: Message): Promise<boolean> {
    const text = m.content.trim();
    if (/^packing list\??$/i.test(text)) {
      this.store.markFiled(m.id, 2);
      await m.reply({ content: packingList(this.packingExtras(m.guildId!, m.author.id)), allowedMentions: { repliedUser: false } });
      return true;
    }
    const add = text.match(/^pack(?:ing)?\s*:\s*(.{1,80})$/i);
    if (add) {
      this.store.markFiled(m.id, 2);
      const item = add[1]!.trim();
      const list = this.packingExtras(m.guildId!, m.author.id);
      if (!list.some((x) => x.toLowerCase() === item.toLowerCase())) list.push(item);
      this.store.setState(`packing:${m.guildId}:${m.author.id}`, JSON.stringify(list.slice(-40)));
      await m.react("🧳").catch(() => {});
      return true;
    }
    return false;
  }

  private packingExtras(guildId: string, userId: string): string[] {
    const raw = this.store.getState(`packing:${guildId}:${userId}`);
    return raw ? (JSON.parse(raw) as string[]) : [];
  }

  /** What a freshly filed message means for its author's life systems. */
  private async lifeHooks(msg: Message, row: StoredMessage, item: TriageItem, coll: string): Promise<void> {
    if (!this.store.lifeUser(row.guild_id, row.author_id)) return;
    const states = this.store.lifeStates(row.guild_id, row.author_id);
    const on = (id: string) => states.get(id)?.on ?? false;
    const today = this.today();

    // Saving in a system's collection counts as doing it.
    for (const s of SYSTEMS) {
      if (on(s.id) && s.feeds?.includes(coll)) this.store.logSystem(row.guild_id, row.author_id, s.id, today, "done");
    }

    // Decision journal: check back in 3 months.
    if (coll === "decisions" && on("decision-journal")) {
      const title = this.store.entry(row.id)?.title ?? row.content.slice(0, 80);
      this.store.addReminder({
        guild_id: row.guild_id,
        user_id: row.author_id,
        channel_id: this.reminderChannel(row.guild_id, row.channel_id),
        text: `⚖️ 3 months ago you decided: "${title}". How did it turn out?`,
        due_at: Date.now() + 90 * DAY,
        repeat: null,
        source_message_id: row.id,
      });
      await msg.react("⏳").catch(() => {});
    }

    // A low mood gets your own lift-me-up songs back.
    const mood = item.metrics.find((x) => /mood/.test(x.name));
    const scale = mood ? (mood.unit.includes("5") ? 5 : mood.unit.includes("10") || mood.value > 5 ? 10 : 0) : 0;
    if (mood && scale && mood.value / scale <= 0.4 && on("mood-playlist")) {
      const guild = this.client.guilds.cache.get(row.guild_id)!;
      const allowed = this.audienceCanView(guild, row.channel_id);
      const songs = this.store
        .entriesIn(row.guild_id, "mood", 300)
        .filter((e) => allowed.has(e.channel_id) && this.store.message(e.message_id)?.author_id === row.author_id)
        .filter((e) => this.store.linksFor(e.message_id).length > 0 || e.tags.some((t) => /song|music|playlist/.test(t)))
        .sort(() => Math.random() - 0.5)
        .slice(0, 5);
      const content = songs.length
        ? `🎶 For right now:\n${songs.map((e) => `• [${e.title}](<${jumpLink(row.guild_id, e.channel_id, e.message_id)}>)`).join("\n")}`
        : "🎶 Rough one. Post a song that always lifts you and I'll keep it for days like this.";
      await msg.reply({ content, allowedMentions: { repliedUser: false, parse: [] } });
    }

    // A trip gets the packing list.
    if ((item.kind === "event" || item.kind === "reminder") && /\b(trip|flight|fly|flying|travel|vacation|hotel|airport|camping|getaway)\b/i.test(`${item.title} ${row.content}`) && on("packing-checklist")) {
      await msg.reply({ content: packingList(this.packingExtras(row.guild_id, row.author_id)), allowedMentions: { repliedUser: false } });
    }
  }

  /** Morning and evening check-ins, birthdays, and the monthly garden check. Runs every minute; each acts once a day. */
  private async lifeTick(): Promise<void> {
    const clock = localClock(this.config.timezone);
    const slot: Slot | null = clock.hour === this.config.morningHour ? "morning" : clock.hour === this.config.eveningHour ? "evening" : null;
    if (!slot) return;
    for (const guild of this.client.guilds.cache.values()) {
      const key = `life:${slot}:${guild.id}`;
      if (this.store.getState(key) === clock.date) continue;
      this.store.setState(key, clock.date);
      for (const u of this.store.lifeUsers(guild.id)) {
        await this.postDigest(guild, u.user_id, slot, clock.date).catch((e) => log(`check-in for ${u.user_name} failed:`, e));
      }
      if (slot === "evening") await this.screenPrompts(guild, clock.date).catch((e) => log("screen time prompt error", e));
      await this.autoPrintouts(guild, slot, clock.date).catch((e) => log("printout error", e));
      if (slot === "morning") {
        await this.birthdayCheck(guild, clock.date).catch((e) => log("birthday check error", e));
        if (clock.date.endsWith("-01")) await this.gardenNudge(guild).catch((e) => log("garden nudge error", e));
      }
    }
  }

  private async postDigest(guild: Guild, userId: string, slot: Slot, day: string): Promise<void> {
    const u = this.store.lifeUser(guild.id, userId);
    const member = guild.members.cache.get(userId);
    if (!u || u.digest === "off" || !member) return;
    const states = this.store.lifeStates(guild.id, userId);
    const d = digestFor(slot, states, day, u.start_day, 2, this.setUpIds(guild.id, userId));
    let suggest: string | undefined;
    if (slot === "morning") {
      const key = `life-suggest:${guild.id}:${userId}`;
      const pick = nextSuggestion(states, this.store.lifeLogs(guild.id, userId, addDays(day, -8)), day, u.start_day, this.store.getState(key));
      if (pick) {
        suggest = pick.id;
        this.store.setState(key, day); // offered at most once a week, tapped or not
      }
    }
    if (!d.habits.length && !d.due.length && !d.setup.length) return;
    const todayId = u.digest === "today" ? this.namedChannel(guild.id, "today") : null;
    const todayCh = todayId ? this.client.channels.cache.get(todayId) : null;
    const rec: DigestRecord = {
      guild: guild.id,
      uid: userId,
      mention: Boolean(todayCh?.isSendable()),
      name: member.displayName,
      day,
      slot,
      habits: d.habits.map((s) => s.id),
      due: d.due.map((s) => s.id),
      setup: d.setup.map((s) => s.id),
      ...(suggest ? { suggest } : {}),
    };
    // One check-in per person per slot per day. Tapping Start again, or Start landing in the check-in hour,
    // used to post a second (and third) copy; now the first one is redrawn in place instead.
    const slotKey = `digest-for:${guild.id}:${userId}:${day}:${slot}`;
    if (this.postingDigest.has(slotKey)) return;
    this.postingDigest.add(slotKey);
    try {
      const prev = this.store.getState(slotKey);
      if (prev) {
        const [channelId, messageId] = prev.split(":") as [string, string];
        const old = await this.fetchMessage(channelId, messageId);
        if (old) {
          const keep = JSON.parse(this.store.getState(`digest:${old.id}`) ?? "null") as DigestRecord | null;
          const merged: DigestRecord = { ...rec, mention: keep?.mention ?? rec.mention, suggest: rec.suggest ?? keep?.suggest };
          this.store.setState(`digest:${old.id}`, JSON.stringify(merged));
          await old.edit({ ...this.digestView(merged), allowedMentions: { parse: [] } });
          return;
        }
      }
      const view = this.digestView(rec);
      const sent = todayCh?.isSendable()
        ? await todayCh.send({ ...view, allowedMentions: { users: [userId] } })
        : await member.send(view).catch(() => null);
      if (sent) {
        this.store.setState(`digest:${sent.id}`, JSON.stringify(rec));
        this.store.setState(slotKey, `${sent.channelId}:${sent.id}`);
      }
    } finally {
      this.postingDigest.delete(slotKey);
    }
  }

  /** Redraw today's check-ins for one person, after something got checked off elsewhere. */
  private async refreshDigests(guildId: string, userId: string): Promise<void> {
    for (const slot of ["morning", "evening"] as const) {
      const prev = this.store.getState(`digest-for:${guildId}:${userId}:${this.today()}:${slot}`);
      if (!prev) continue;
      const [channelId, messageId] = prev.split(":") as [string, string];
      const raw = this.store.getState(`digest:${messageId}`);
      const msg = raw ? await this.fetchMessage(channelId, messageId) : null;
      if (msg && raw) await msg.edit({ ...this.digestView(JSON.parse(raw) as DigestRecord), allowedMentions: { parse: [] } }).catch(() => {});
    }
  }

  private digestView(rec: DigestRecord) {
    const logs = this.store.lifeLogs(rec.guild, rec.uid, rec.day).filter((l) => l.day === rec.day);
    const done = new Set(logs.filter((l) => l.result === "done").map((l) => l.system_id));
    const skipped = new Set(logs.filter((l) => l.result === "skip").map((l) => l.system_id));
    const states = this.store.lifeStates(rec.guild, rec.uid);
    const setUp = this.setUpIds(rec.guild, rec.uid);
    const fresh = new Set([...rec.habits, ...rec.due].filter((id) => needsSetup(system(id)!, states.get(id), setUp)));
    return renderDigest(rec, done, skipped, fresh);
  }

  /** Systems whose walkthrough this person finished (or said they already had). */
  private setUpIds(guildId: string, userId: string): Set<string> {
    return new Set(SYSTEMS.filter((s) => this.store.getState(`setup:${guildId}:${userId}:${s.id}`)).map((s) => s.id));
  }

  /** Turn someone's systems on: all 52, or the 12 basics. */
  private startLife(guild: Guild, member: GuildMember, which: "all" | "basic" | "small"): string {
    const fresh = !this.store.lifeUser(guild.id, member.id);
    this.store.setLifeUser(guild.id, member.id, member.displayName, this.today());
    const pick = (s: (typeof SYSTEMS)[number]) => (which === "all" ? true : which === "basic" ? Boolean(s.basic) : SMALL_START.includes(s.id));
    for (const s of SYSTEMS) this.store.setSystemOn(guild.id, member.id, s.id, pick(s));
    const n = SYSTEMS.filter(pick).length;
    const where = this.namedChannel(guild.id, "today");
    const more = which === "all" ? "" : " Once they stick, I'll suggest one more each week.";
    return `${fresh ? "🚀" : "🔁"} ${n} ${which === "small" ? "habits" : "systems"} on. Check-ins come at ${this.config.morningHour}:00 and ${this.config.eveningHour}:00${where ? ` in <#${where}>` : " by DM"}. Anything new walks you through setting it up.${more} Here's your first one.`;
  }

  /** Is a Dodo feature from the routines menu on for this person? */
  private featureOn(guildId: string, userId: string, key: string): boolean {
    switch (key) {
      case "checkins": {
        const u = this.store.lifeUser(guildId, userId);
        return Boolean(u && u.digest !== "off" && [...this.store.lifeStates(guildId, userId).values()].some((s) => s.on));
      }
      case "screen":
        return this.screen.isOn(guildId, userId);
      case "games":
        return this.games.isTracked(guildId, userId);
      case "printout":
        return Boolean(this.printAuto(guildId)[userId]);
      case "birthdays":
        return this.store.lifeStates(guildId, userId).get("birthday-reminders")?.on ?? false;
      case "quizit":
      case "quote":
        return this.dailySubs(guildId)[userId]?.[key] !== undefined;
      case "fitbit":
        return this.store.getState(`fit-on:${guildId}:${userId}`) === "1";
      case "library":
        return this.saves.isOn(guildId, userId);
      case "forms":
        return Object.values(this.formSubs(guildId)[userId] ?? {}).some((s) => s.on);
      default:
        return false;
    }
  }

  /** Switch a Dodo feature on or off from the routines menu. Returns a line, and the setup card for the DM. */
  private async setFeature(guild: Guild, member: GuildMember, key: string, on: boolean): Promise<FeatureDM> {
    const off = (title: string, line: string): FeatureDM => ({ text: `**${title}.** ${line}`, card: offCard(title, line) });
    const card = (text: string): FeatureDM => ({ text, card: this.featureSetupCard(guild, member.id, key) ?? undefined });
    switch (key) {
      case "library":
        if (!on) {
          this.saves.setOn(guild.id, member.id, false);
          return off("🔖 Instagram saves are off the menu", "Your library is kept. `/saves` opens it any time.");
        }
        return { text: "🔖 **Your Instagram saves library is ready.** I sent you a DM to bring your saves over.", card: this.saves.setupCard(guild.id, member.id) };
      case "checkins": {
        if (!on) {
          if (this.store.lifeUser(guild.id, member.id)) this.store.setLifeDigest(guild.id, member.id, "off");
          return off("🌅 Check-ins are off", "Your habits and history are kept. Tap 🌅 in the menu to bring them back.");
        }
        const u = this.store.lifeUser(guild.id, member.id);
        const hasHabits = [...this.store.lifeStates(guild.id, member.id).values()].some((s) => s.on);
        if (!u || !hasHabits) this.startLife(guild, member, "small");
        if (this.store.lifeUser(guild.id, member.id)?.digest !== "today" || !this.namedChannel(guild.id, "today")) this.store.setLifeDigest(guild.id, member.id, "dm");
        return card("🌅 **Check-ins are on.** I sent you a DM to set them up.");
      }
      case "screen":
        this.screen.setTracking(guild.id, member.id, on);
        return on ? card("📱 **Screen time is on.** I sent you a DM to set it up.") : off("📱 Screen time is off", "What you sent is kept. `/screentime forget` deletes it.");
      case "games": {
        this.games.setTracking(guild.id, member.id, on);
        if (on) this.resumeGames(guild, member.id);
        return on ? card("🎮 **Game time is on.** I sent you a DM to set it up.") : off("🎮 Game time is off", "What's saved is kept. `/games forget` deletes it.");
      }
      case "printout":
        this.setPrintAuto(guild.id, member.id, on ? "evening" : null);
        return on ? card("🖨️ **Daily printout is on.** I sent you a DM to set it up.") : off("🖨️ Daily printout is off", "`/printout` still makes one any time.");
      case "birthdays": {
        if (!this.store.lifeUser(guild.id, member.id)) this.store.setLifeUser(guild.id, member.id, member.displayName, this.today());
        this.store.setSystemOn(guild.id, member.id, "birthday-reminders", on);
        if (!on) return off("🎂 Birthday reminders are off", "The birthdays you saved are kept.");
        return { text: "🎂 **Birthday reminders are on.** I sent you a DM to add people.", card: this.birthdaySetup(guild.id, member.id) };
      }
      case "quizit":
      case "quote": {
        const subs = this.dailySubs(guild.id);
        const mine = { ...(subs[member.id] ?? {}) };
        if (on) mine[key] = mine[key] ?? (key === "quote" ? this.config.morningHour : 12);
        if (on && key === "quizit") void this.refreshVocab(guild).catch((e) => log("vocab definitions error", e));
        else delete mine[key];
        subs[member.id] = mine;
        this.store.setState(`daily:${guild.id}`, JSON.stringify(subs));
        const label = key === "quizit" ? "🧩 Quizit" : "💬 Quote of the day";
        return on ? card(`${label} is on. I sent you a DM to set it up.`) : off(`${label} is off`, "Tap it in the menu again any time.");
      }
      case "forms": {
        const all = this.formSubs(guild.id);
        const mine = all[member.id] ?? {};
        for (const f of FORMS) mine[f.id] = on ? { ...(mine[f.id] ?? defaultSub(f)), on: true } : { ...(mine[f.id] ?? defaultSub(f)), on: false };
        all[member.id] = mine;
        this.saveFormSubs(guild.id, all);
        if (!on) return off("📝 Form reminders are off", "I won't send form links anymore. Tap 📝 in the menu to bring them back.");
        return { text: "📝 **Form reminders are on.** I sent you a DM with the details.", card: this.formsSetup(guild, member.id) };
      }
      case "fitbit":
        if (!this.config.fitbit) return { text: "⌚ Fitbit sync isn't set up on this server yet." };
        this.store.setState(`fit-on:${guild.id}:${member.id}`, on ? "1" : "");
        if (!on) return off("⌚ Fitbit sync is off", "Nothing more is read from your watch. What was logged is kept.");
        return card("⌚ **Fitbit sync is on.** I sent you a DM to connect it.");
      default:
        return { text: "I don't know that one." };
    }
  }

  private async onLifeButton(i: ButtonInteraction): Promise<void> {
    const [, action, a, b, c] = i.customId.split(":");
    if (action === "start") {
      if (!i.guild) return;
      const member = await i.guild.members.fetch(i.user.id);
      await i.reply({ content: this.startLife(i.guild, member, a === "all" ? "all" : a === "small" ? "small" : "basic"), ephemeral: true });
      const clock = localClock(this.config.timezone);
      await this.postDigest(i.guild, i.user.id, clock.hour >= this.config.eveningHour - 3 ? "evening" : "morning", clock.date);
      return;
    }
    if (i.user.id !== a) return void i.reply({ content: "That check-in is someone else's. Tap your own 🙂", ephemeral: true });
    if (action?.startsWith("g")) return this.onGuideButton(i);
    if (action === "add" || action === "no") return this.onSuggestButton(i, action, b);
    const raw = this.store.getState(`digest:${i.message.id}`);
    const rec = raw ? (JSON.parse(raw) as DigestRecord) : null;
    const guildId = rec?.guild ?? i.guildId;
    if (!guildId) return void i.reply({ content: "That check-in has expired.", ephemeral: true });

    if (action === "b") return void i.reply({ embeds: [this.boardEmbed(guildId, i.user.id)], ephemeral: true });
    if (action === "h") {
      this.store.setState(`guide-guild:${i.user.id}`, guildId);
      const ids = rec ? [...rec.habits, ...rec.due, ...rec.setup] : [];
      const full = ids.map((id) => playbook(system(id)!)).join("\n\n");
      const tail = "\n\n**Tap one below and I'll walk you through it, step by step.**";
      const text = full.length + tail.length <= 1990 ? full + tail : `${ids.map((id) => systemLine(system(id)!)).join("\n")}${tail}`;
      const rows: ActionRowBuilder<ButtonBuilder>[] = [];
      for (let k = 0; k < Math.min(ids.length, 25); k += 5) {
        rows.push(
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            ids.slice(k, k + 5).map((id) => {
              const s = system(id)!;
              return new ButtonBuilder().setCustomId(`life:g:${i.user.id}:${id}`).setLabel(s.name.slice(0, 80)).setEmoji(s.emoji).setStyle(ButtonStyle.Secondary);
            }),
          ),
        );
      }
      return void i.reply({ content: ids.length ? text : "Nothing in this check-in.", components: rows, ephemeral: true });
    }
    if (!rec || (action !== "d" && action !== "s")) return void i.reply({ content: "That check-in has expired.", ephemeral: true });
    const day = c ?? rec.day;
    const already = this.store.lifeLogs(guildId, i.user.id, day).find((l) => l.day === day && l.system_id === b);
    if (action === "d" && already?.result === "done") this.store.unlogSystem(guildId, i.user.id, b!, day);
    else this.store.logSystem(guildId, i.user.id, b!, day, action === "d" ? "done" : "skip");
    await i.update(this.digestView(rec));
  }

  /** ➕ Add / Not now on a suggested new system. */
  private async onSuggestButton(i: ButtonInteraction, action: "add" | "no", systemId: string | undefined): Promise<void> {
    const raw = this.store.getState(`digest:${i.message.id}`);
    const rec = raw ? (JSON.parse(raw) as DigestRecord) : null;
    const guildId = rec?.guild ?? i.guildId;
    if (!rec || !guildId) return void i.reply({ content: "That check-in has expired.", ephemeral: true });
    this.store.setState(`life-suggest:${guildId}:${i.user.id}`, this.today());
    delete rec.suggest;
    this.store.setState(`digest:${i.message.id}`, JSON.stringify(rec));
    if (action === "no") return void i.update(this.digestView(rec));
    const s = systemId ? system(systemId) : undefined;
    if (!s) return void i.update(this.digestView(rec));
    this.store.setSystemOn(guildId, i.user.id, s.id, true);
    this.store.setState(`guide-guild:${i.user.id}`, guildId);
    await i.reply({ ...renderWalkthrough(s, i.user.id, 0, null, { note: `➕ **${s.name}** added. Let's get it set up.`, vars: this.guideVars(guildId, i.user.id) }), ephemeral: true });
    await i.message.edit({ ...this.digestView(rec), allowedMentions: { parse: [] } }).catch(() => {});
  }

  // ───────────────────────── setup walkthroughs ─────────────────────────

  private guideProgress(guildId: string, userId: string, systemId: string): { step: number; choice: string | null } {
    const raw = this.store.getState(`guide:${guildId}:${userId}:${systemId}`);
    return raw ? (JSON.parse(raw) as { step: number; choice: string | null }) : { step: 0, choice: null };
  }

  private saveGuideProgress(guildId: string, userId: string, systemId: string, step: number, choice: string | null): void {
    this.store.setState(`guide:${guildId}:${userId}:${systemId}`, JSON.stringify({ step, choice }));
  }

  /** What the person already typed into walkthrough forms, shown back on later screens. */
  private guideVars(guildId: string, userId: string): Record<string, string> {
    const vars: Record<string, string> = {};
    const read = (k: string) => JSON.parse(this.store.getState(`${k}:${guildId}:${userId}`) ?? "null") as unknown;
    const bills = read("bills") as { name: string; day: number | null }[] | null;
    if (bills?.length) vars.bills = billChecklist(bills);
    const inner = read("inner") as string[] | null;
    if (inner?.length) vars.inner = `Your people: ${inner.join(", ")}`;
    const dates = read("dates") as string[] | null;
    if (dates?.length) vars.dates = dates.map((d) => `• ${d}`).join("\n");
    return vars;
  }

  /** Guide buttons: open (g), go to a step (gn), pick at a fork (gc), open a form (ga), finish later (gl), done (gd). */
  private async onGuideButton(i: ButtonInteraction): Promise<void> {
    const [, action, uid, sid, x, y] = i.customId.split(":") as [string, string, string, string, string?, string?];
    const s = system(sid);
    // In a DM there's no server on the tap, so use the check-in's server (or the one this walkthrough started in).
    const fromDigest = JSON.parse(this.store.getState(`digest:${i.message.id}`) ?? "null") as DigestRecord | null;
    const guildId = i.guildId ?? fromDigest?.guild ?? this.store.getState(`guide-guild:${uid}`);
    if (!s || !guildId) return void i.reply({ content: "That walkthrough has expired. Try `/checkin life guide`.", ephemeral: true });
    const vars = () => this.guideVars(guildId, uid);
    const choiceOf = (v: string | undefined) => (v && v !== "-" ? v : null);

    if (action === "g") {
      this.store.setState(`guide-guild:${uid}`, guildId);
      const saved = this.guideProgress(guildId, uid, sid);
      const note = saved.step > 0 ? "▶️ Picking up where you left off." : undefined;
      return void i.reply({ ...renderWalkthrough(s, uid, saved.step, saved.choice, { note, vars: vars() }), ephemeral: true });
    }
    if (action === "gn" || action === "gc") {
      const step = action === "gc" ? Number(x) + 1 : Math.max(0, Number(x));
      const choice = choiceOf(y);
      this.saveGuideProgress(guildId, uid, sid, step, choice);
      return void i.update(renderWalkthrough(s, uid, step, choice, { vars: vars() }));
    }
    if (action === "ga") {
      const st = guidePath(guideFor(s), choiceOf(y))[Number(x)];
      if (!st?.ask) return void i.reply({ content: "That form has moved. Tap Back and try again.", ephemeral: true });
      return void i.showModal(askModal(st.ask, `life:m:${uid}:${sid}:${x}:${y ?? "-"}`));
    }
    if (action === "gl") {
      this.saveGuideProgress(guildId, uid, sid, Number(x), choiceOf(y));
      return void i.update({
        content: `⏸️ Saved. Next time you tap **Set up ${s.name}** (or use \`/checkin life guide\`), I'll pick up at step ${Number(x) + 1}.`,
        components: [],
      });
    }
    if (action === "gd") {
      // One-time setups (and first rounds) are done now. Habits are ready: from here on they're a simple tap.
      const oneTime = startsWithSetup(s);
      if (oneTime) this.store.logSystem(guildId, uid, sid, this.today(), "done");
      this.store.setState(`setup:${guildId}:${uid}:${sid}`, this.today());
      this.store.setState(`guide:${guildId}:${uid}:${sid}`, JSON.stringify({ step: 0, choice: null }));
      const msg = oneTime
        ? x === "had"
          ? `✅ Great, **${s.name}** is already done. Checked off.`
          : `🎉 **${s.name}** is set up. Nice work. I checked it off for you.`
        : `🎉 **${s.name}** is ready. From now on it's one tap on your check-in when you've done it.`;
      await i.update({ content: msg, components: [] });
      await this.refreshDigests(guildId, uid);
    }
  }

  /** A walkthrough form was sent: save what they typed, then move to the next screen. */
  private async onGuideModal(i: ModalSubmitInteraction): Promise<void> {
    const [, , uid, sid, x, y] = i.customId.split(":") as [string, string, string, string, string, string];
    const s = system(sid);
    const guildId = i.guildId ?? this.store.getState(`guide-guild:${uid}`);
    const choice = y && y !== "-" ? y : null;
    const st = s ? guidePath(guideFor(s), choice)[Number(x)] : undefined;
    if (!s || !guildId || !st?.ask || i.user.id !== uid) return void i.reply({ content: "That form has expired. Try `/checkin life guide`.", ephemeral: true });
    const get = (id: string) => {
      try {
        return i.fields.getTextInputValue(id) ?? "";
      } catch {
        return "";
      }
    };
    const note = this.saveGuideAnswer(st.ask, guildId, uid, get, s, i.channelId);
    const next = Math.min(Number(x) + 1, guidePath(guideFor(s), choice).length - 1);
    // A form that didn't work stays on the same screen so they can try again.
    const step = note.startsWith("⚠️") ? Number(x) : next;
    this.saveGuideProgress(guildId, uid, sid, step, choice);
    const view = renderWalkthrough(s, uid, step, choice, { note, vars: this.guideVars(guildId, uid) });
    if (i.isFromMessage()) await i.update(view);
    else await i.reply({ ...view, ephemeral: true });
  }

  /** A one-tap time from a walkthrough's time menu: saved like the form, then on to the next screen. */
  private async onGuideTimePick(i: StringSelectMenuInteraction): Promise<void> {
    const [, , uid, sid, x, y] = i.customId.split(":") as [string, string, string, string, string, string];
    const s = system(sid);
    const fromDigest = JSON.parse(this.store.getState(`digest:${i.message.id}`) ?? "null") as DigestRecord | null;
    const guildId = i.guildId ?? fromDigest?.guild ?? this.store.getState(`guide-guild:${uid}`);
    const choice = y && y !== "-" ? y : null;
    const st = s ? guidePath(guideFor(s), choice)[Number(x)] : undefined;
    if (!s || !guildId || !st?.ask || i.user.id !== uid) return void i.reply({ content: "That walkthrough has expired. Try `/checkin life guide`.", ephemeral: true });
    // "01:00" → "1:00am", so a bedtime of 1 AM isn't read as 1 PM.
    const [h, m] = (i.values[0] ?? "").split(":").map(Number) as [number, number];
    const picked = `${h % 12 || 12}:${String(m || 0).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
    const note = this.saveGuideAnswer(st.ask, guildId, uid, (id) => (id === "time" ? picked : id === "days" ? "weekdays" : ""), s, i.channelId);
    const step = note.startsWith("⚠️") ? Number(x) : Math.min(Number(x) + 1, guidePath(guideFor(s), choice).length - 1);
    this.saveGuideProgress(guildId, uid, sid, step, choice);
    await i.update(renderWalkthrough(s, uid, step, choice, { note, vars: this.guideVars(guildId, uid) }));
  }

  private saveGuideAnswer(ask: Ask, guildId: string, uid: string, get: (id: string) => string, s: NonNullable<ReturnType<typeof system>>, fromChannel: string | null): string {
    const tz = this.config.timezone;
    const now = Date.now();
    const today = this.today();
    const channel = this.namedChannel(guildId, "reminders", "today") ?? fromChannel ?? "";
    // One reminder per walkthrough form; filling it in again replaces it.
    const remind = (text: string, dueAt: number, repeat: "daily" | "weekdays" | "monthly") => {
      const key = `guide-rem:${guildId}:${uid}:${ask}${ask === "remind-daily" ? `:${s.id}` : ""}`;
      const old = Number(this.store.getState(key));
      if (old) this.store.finishReminder(old);
      const id = this.store.addReminder({ guild_id: guildId, user_id: uid, channel_id: channel, text, due_at: dueAt, repeat, source_message_id: null });
      this.store.setState(key, String(id));
    };

    switch (ask) {
      case "birthdays": {
        const { ok, bad } = parseBirthdayLines(get("text"));
        for (const b of ok) this.store.setBirthday(guildId, b.name, b.month, b.day, uid, null);
        if (!ok.length) return `⚠️ I couldn't read those. Try one per line, like \`Mom - March 3\` or \`Sam - 7/14\`.`;
        const saved = ok.map((b) => `${b.name} (${birthdayLabel(b)})`).join(", ");
        return `🎂 Saved ${ok.length}: ${saved}.${bad.length ? `\nCouldn't read: ${bad.join(", ")}. Try \`Name - Month Day\`.` : ""}`.slice(0, 900);
      }
      case "bills": {
        const bills = parseBills(get("text"));
        if (!bills.length) return "⚠️ Type at least one bill, like `Rent - 1st`.";
        this.store.setState(`bills:${guildId}:${uid}`, JSON.stringify(bills));
        return `🧾 Got ${bills.length} bill${bills.length === 1 ? "" : "s"}. Here's your checklist.`;
      }
      case "focus-time": {
        const t = parseTime(get("time"));
        if (!t) return "⚠️ I couldn't read that time. Try `9am` or `13:30`.";
        const every = /every|daily|all|7/i.test(get("days"));
        remind(`🛡️ Focus time. Phone face down, Focus on, and start your most important task.`, nextDaily(tz, today, now, t.hour, t.minute, !every), every ? "daily" : "weekdays");
        return `🛡️ Done. I'll ping you at ${timeLabel(t)} ${every ? "every day" : "on weekdays"} to start focus time.`;
      }
      case "bedtime": {
        const t = parseTime(get("time"), true);
        if (!t) return "⚠️ I couldn't read that time. Try `11pm` or `22:30`.";
        const mins = t.hour * 60 + t.minute - 30;
        const at = (mins + 1440) % 1440;
        remind(`🔒 Bed in 30 minutes. Phone on the charger outside the bedroom.`, nextDaily(tz, today, now, Math.floor(at / 60), at % 60), "daily");
        return `🔒 Done. I'll ping you every night 30 minutes before ${timeLabel(t)}.`;
      }
      case "life-dinner": {
        const day = Number(get("day").replace(/\D/g, ""));
        if (!(day >= 1 && day <= 28)) return "⚠️ Pick a day from 1 to 28 (so it exists every month).";
        const t = parseTime(get("time"), true);
        const when = t ? ` at ${timeLabel(t)}` : "";
        remind(`🍝 Life Dinner tonight${when}. The three questions: what's going well, what's hard, what do we want next month?`, nextMonthly(tz, today, now, day, this.config.morningHour, 0), "monthly");
        return `🍝 Done. On day ${day} of each month I'll remind you that morning.`;
      }
      case "inner-circle": {
        const names = listLines(get("text"), 15);
        if (!names.length) return "⚠️ Type at least one name.";
        this.store.setState(`inner:${guildId}:${uid}`, JSON.stringify(names));
        return `🫶 Saved your ${names.length} people.`;
      }
      case "remind-daily": {
        const t = parseTime(get("time"));
        if (!t) return "⚠️ I couldn't read that time. Try `12:30pm` or `9am`.";
        remind(`${s.emoji} ${s.name}: ${s.what}`, nextDaily(tz, today, now, t.hour, t.minute), "daily");
        return `⏰ Done. I'll ping you at ${timeLabel(t)} every day.`;
      }
      case "packing-extras": {
        const list = this.packingExtras(guildId, uid);
        const add = listLines(get("text"), 20).filter((x) => !list.some((y) => y.toLowerCase() === x.toLowerCase()));
        this.store.setState(`packing:${guildId}:${uid}`, JSON.stringify([...list, ...add].slice(-40)));
        return add.length ? `🧳 Added ${add.length} to your packing list.` : "🧳 Those are already on your list.";
      }
      case "date-ideas": {
        const prev = JSON.parse(this.store.getState(`dates:${guildId}:${uid}`) ?? "[]") as string[];
        const add = listLines(get("text"), 30).filter((d) => !prev.some((p) => p.toLowerCase() === d.toLowerCase()));
        if (!add.length && !prev.length) return "⚠️ Type at least one idea.";
        this.store.setState(`dates:${guildId}:${uid}`, JSON.stringify([...prev, ...add].slice(-40)));
        return `🍷 Added ${add.length} idea${add.length === 1 ? "" : "s"}.`;
      }
    }
    return "";
  }

  private boardEmbed(guildId: string, userId: string) {
    const u = this.store.lifeUser(guildId, userId);
    const today = this.today();
    const doneDays = new Map<string, Set<string>>();
    for (const l of this.store.lifeLogs(guildId, userId, addDays(today, -400))) {
      if (l.result === "done") doneDays.set(l.system_id, (doneDays.get(l.system_id) ?? new Set()).add(l.day));
    }
    const name = u?.user_name ?? "Your";
    return renderBoard(name, this.store.lifeStates(guildId, userId), doneDays, today, u?.start_day ?? today);
  }

  private async runLifeCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const sub = i.options.getSubcommand();
    if (sub === "start") {
      await i.deferReply({ ephemeral: true }); // answer Discord within its 3-second window first
      const member = await guild.members.fetch(i.user.id);
      const w = i.options.getString("which");
      const which = w === "basic" ? "basic" : w === "small" ? "small" : "all";
      await i.editReply(this.startLife(guild, member, which));
      const clock = localClock(this.config.timezone);
      await this.postDigest(guild, i.user.id, clock.hour >= this.config.eveningHour - 3 ? "evening" : "morning", clock.date);
      return;
    }
    const user = this.store.lifeUser(guild.id, i.user.id);
    if (sub === "guide") {
      const s = findSystem(i.options.getString("name", true));
      if (!s) return void i.reply({ content: "I don't know that one. Try a number from 1 to 52.", ephemeral: true });
      this.store.setState(`guide-guild:${i.user.id}`, guild.id);
      const saved = this.guideProgress(guild.id, i.user.id, s.id);
      return void i.reply({ ...renderWalkthrough(s, i.user.id, saved.step, saved.choice, { vars: this.guideVars(guild.id, i.user.id) }), ephemeral: true });
    }
    if (sub === "system") {
      const s = findSystem(i.options.getString("name", true));
      if (!s) return void i.reply({ content: "I don't know that one. Try a number from 1 to 52.", ephemeral: true });
      const on = this.store.lifeStates(guild.id, i.user.id).get(s.id)?.on;
      return void i.reply({ content: `${playbook(s)}\n\n${on ? "🟢 On for you." : "⚪ Off for you. Turn it on with `/checkin life on`."}`, ephemeral: true });
    }
    if (!user) return void i.reply({ content: "Start your systems first: `/checkin life start` (or tap Start in #today).", ephemeral: true });
    if (sub === "board") return void i.reply({ embeds: [this.boardEmbed(guild.id, i.user.id)], ephemeral: true });
    if (sub === "on" || sub === "off") {
      const s = findSystem(i.options.getString("name", true));
      if (!s) return void i.reply({ content: "I don't know that one. Try a number from 1 to 52.", ephemeral: true });
      this.store.setSystemOn(guild.id, i.user.id, s.id, sub === "on");
      return void i.reply({ content: `${s.emoji} ${s.name} is ${sub === "on" ? "on" : "off"}.`, ephemeral: true });
    }
    if (sub === "checkins") {
      const where = i.options.getString("where", true) as "today" | "dm" | "off";
      this.store.setLifeDigest(guild.id, i.user.id, where);
      const text = { today: "Check-ins will go in #today.", dm: "Check-ins will come by DM.", off: "Check-ins paused. Your systems and history are kept." }[where];
      return void i.reply({ content: text, ephemeral: true });
    }
  }

  private async onAutocomplete(i: AutocompleteInteraction): Promise<void> {
    const q = String(i.options.getFocused()).toLowerCase();
    const hits = SYSTEMS.filter((s) => !q || s.name.toLowerCase().includes(q) || String(s.n) === q).slice(0, 25);
    await i.respond(hits.map((s) => ({ name: `${s.n}. ${s.name}`, value: s.id }))).catch(() => {});
  }

  /** Scorecards and upcoming birthdays for the Sunday review. */
  private lifeReviewText(guild: Guild, allowed: Set<string>): string {
    const today = this.today();
    const lines: string[] = [];
    for (const u of this.store.lifeUsers(guild.id)) {
      lines.push(...scorecard(u.user_name, this.store.lifeStates(guild.id, u.user_id), this.store.lifeLogs(guild.id, u.user_id, addDays(today, -120)), today));
    }
    const soon = upcomingBirthdays(this.store.birthdays(guild.id), today, 30);
    if (soon.length) {
      lines.push("", "**🎂 Birthdays in the next 30 days**");
      for (const { b, inDays } of soon) {
        const ideas = this.giftIdeasFor(guild.id, b.key, allowed).length;
        lines.push(`${b.name}: ${birthdayLabel(b)} (${inDays === 0 ? "today" : `in ${inDays} days`})${ideas ? ` · ${ideas} gift idea${ideas === 1 ? "" : "s"} saved` : " · no gift ideas yet"}`);
      }
    }
    return lines.length ? `🧭 **Life systems**\n${lines.join("\n")}`.slice(0, 1990) : "";
  }

  private giftIdeasFor(guildId: string, personKey: string, allowed: Set<string>) {
    const key = personKey.toLowerCase();
    return this.store
      .entriesIn(guildId, "gifts", 400)
      .filter((e) => allowed.has(e.channel_id) && e.group_key && (e.group_key.toLowerCase().includes(key) || key.includes(e.group_key.toLowerCase())));
  }

  /**
   * Birthday reminders by DM to whoever saved the birthday, on the days they picked (out of the box: the day
   * before and the day itself). Gift ideas they saved come along. If their DMs are closed, the reminders channel.
   */
  private async birthdayCheck(guild: Guild, today: string): Promise<void> {
    const all = this.store.birthdays(guild.id);
    for (const { b, inDays } of upcomingBirthdays(all, today, 14)) {
      const owner = b.added_by;
      if (this.store.lifeUser(guild.id, owner) && !this.store.lifeStates(guild.id, owner).get("birthday-reminders")?.on) continue;
      if (!this.birthdayLeads(guild.id, owner).includes(inDays)) continue;
      const key = `bday:${guild.id}:${b.key}:${today}`;
      if (this.store.getState(key)) continue;
      this.store.setState(key, "1");
      const member = await guild.members.fetch(owner).catch(() => null);
      const allowed = member ? this.viewableBy(guild, member) : new Set<string>();
      const ideas = inDays > 0 ? this.giftIdeasFor(guild.id, b.key, allowed).slice(0, 6) : [];
      const embed = new EmbedBuilder()
        .setColor(0xf47fff)
        .setDescription(birthdayReminder(b.name, birthdayLabel(b), inDays))
        .setFooter({ text: `Reminders: ${leadsLabel(this.birthdayLeads(guild.id, owner))}` });
      if (ideas.length) embed.addFields({ name: "🎁 Gift ideas you saved", value: ideas.map((e) => `• [${e.title}](${jumpLink(guild.id, e.channel_id, e.message_id)})`).join("\n").slice(0, 1024) });
      else if (inDays > 1) embed.addFields({ name: "🎁 Gift ideas", value: `None saved for ${b.name} yet. Post one anywhere ("gift idea for ${b.name}: …") and I'll file it.` });
      const sent = member ? await member.send({ embeds: [embed] }).catch(() => null) : null;
      if (sent) continue;
      const target = this.namedChannel(guild.id, "reminders", "today");
      const ch = target ? this.client.channels.cache.get(target) : null;
      if (ch?.isSendable()) await ch.send({ content: `<@${owner}>`, embeds: [embed.setFields([])], allowedMentions: { users: [owner] } }).catch(() => {});
    }
  }

  private birthdayLeads(guildId: string, userId: string): number[] {
    return parseLeads(this.store.getState(`bday-leads:${guildId}:${userId}`));
  }

  /** The people you added, soonest first. */
  private myBirthdays(guildId: string, userId: string): PersonRow[] {
    const today = this.today();
    const mine = this.store.birthdays(guildId).filter((b) => b.added_by === userId);
    return upcomingBirthdays(mine, today, 366)
      .filter((x, k, arr) => arr.findIndex((y) => y.b.key === x.b.key) === k)
      .map(({ b, inDays }) => ({ key: b.key, name: b.name, month: b.month, day: b.day, inDays }));
  }

  private birthdaySetup(guildId: string, userId: string, note?: string): Card {
    return birthdayCard(guildId, this.myBirthdays(guildId, userId), this.birthdayLeads(guildId, userId), note);
  }

  // ───────────────────────── setup cards + daily DMs (quizit, quote) ─────────────────────────

  /** Who gets a daily Quizit or quote, and at what hour: { userId: { quizit: 12, quote: 8 } }. */
  private dailySubs(guildId: string): Record<string, Record<string, number>> {
    const raw = this.store.getState(`daily:${guildId}`);
    try {
      return raw ? (JSON.parse(raw) as Record<string, Record<string, number>>) : {};
    } catch {
      return {};
    }
  }

  private featureSetupCard(guild: Guild, userId: string, key: string): Card | null {
    if (key === "forms") return this.formsSetup(guild, userId);
    if (key === "library") return this.saves.setupCard(guild.id, userId);
    const tz = this.config.timezone;
    const at = (h: number) => discordTime(localTime(tz, this.today(), h, 0), "t");
    const hour = this.dailySubs(guild.id)[userId]?.[key];
    return featureCard(key, guild.id, {
      morning: at(this.config.morningHour),
      evening: at(this.config.eveningHour),
      presenceOn: this.presenceOn,
      printWhen: this.printAuto(guild.id)[userId],
      dailyAt: hour !== undefined ? at(hour) : undefined,
      ownWords: key === "quizit" ? this.savedWords(guild, userId).length : undefined,
      quotes: key === "quote" ? this.savedQuotes(guild, userId).length : undefined,
      ...(key === "fitbit" ? this.fitbitInfo(guild.id, userId) : {}),
      ...(key === "printout" ? { printWhere: this.printWhere(guild.id, userId), printChannel: `#${this.printChannelName(guild, userId)}`, printEdition: this.paper.edition(guild.id, userId) } : {}),
    });
  }

  private memberIn(guild: Guild, userId: string): GuildMember | null {
    return guild.members.cache.get(userId) ?? null;
  }

  /** Stored channels and threads that match, which this member can open (archived threads are looked up once). */
  private channelsFor(guild: Guild, userId: string, match: (c: StoredChannel) => boolean): string[] {
    const m = this.memberIn(guild, userId);
    if (!m) return [];
    const out: string[] = [];
    for (const c of this.store.channels(guild.id)) {
      if (c.mode === "off" || !match(c)) continue;
      const ch = guild.channels.cache.get(c.id);
      if (ch) {
        if (ch.permissionsFor(m)?.has(PermissionFlagsBits.ViewChannel)) out.push(c.id);
      } else if (!this.fetchedThreads.has(c.id)) {
        // An archived thread isn't in the cache. Fetch it once in the background; it counts from then on.
        this.fetchedThreads.add(c.id);
        void guild.channels.fetch(c.id).catch(() => null);
      }
    }
    return out;
  }
  private fetchedThreads = new Set<string>();
  private fitbit: FitbitClient | null;

  /**
   * The words you can be quizzed on: every post in #vocab-words (or any vocab channel), plus learning saves
   * written like "laconic: using few words". A bare word gets its definition from one batched AI call, kept.
   */
  private savedWords(guild: Guild, userId: string): Word[] {
    const ids = this.channelsFor(guild, userId, (c) => isVocabChannel(c.name));
    const posts = this.store.messagesInChannels(ids, 1000);
    const defs = this.vocabDefs(guild.id);
    const out = new Map<string, Word>();
    for (const p of posts) {
      const { words, bare } = vocabFromPost(p.content);
      for (const w of words) out.set(w.word.toLowerCase(), w);
      for (const b of bare) if (defs[b] && !out.has(b)) out.set(b, { word: b, definition: defs[b]!.definition, example: defs[b]!.example, mine: true });
    }
    const m = this.memberIn(guild, userId);
    if (m) {
      const can = this.viewableBy(guild, m);
      const learning = this.store.entriesIn(guild.id, "learning", 400).filter((e) => can.has(e.channel_id));
      for (const w of wordsFromSaved(learning.flatMap((e) => [e.title, e.summary]))) if (!out.has(w.word.toLowerCase())) out.set(w.word.toLowerCase(), w);
    }
    return [...out.values()];
  }

  private vocabDefs(guildId: string): Record<string, { definition: string; example?: string }> {
    try {
      return JSON.parse(this.store.getState(`qz-defs:${guildId}`) ?? "{}") as Record<string, { definition: string; example?: string }>;
    } catch {
      return {};
    }
  }

  /** Define the bare words in vocab channels that don't have a definition yet: up to 40 per call, once a day. */
  private async refreshVocab(guild: Guild): Promise<void> {
    const dayKey = `qz-defs-day:${guild.id}`;
    if (this.store.getState(dayKey) === this.today()) return;
    this.store.setState(dayKey, this.today());
    const ids = this.store.channels(guild.id).filter((c) => c.mode !== "off" && isVocabChannel(c.name)).map((c) => c.id);
    const defs = this.vocabDefs(guild.id);
    const need = [...new Set(this.store.messagesInChannels(ids, 1000).flatMap((p) => vocabFromPost(p.content).bare))].filter((w) => !defs[w]).slice(0, 40);
    if (!need.length) return;
    const raw = await this.brain.generate({
      tier: "fast",
      background: true,
      system: "Define each word or phrase the way a good learner's dictionary would: plain, short (under 15 words), without using the word itself. Add one short natural example sentence that uses it.",
      input: need.join("\n"),
      json: {
        type: "object",
        properties: { words: { type: "array", items: { type: "object", properties: { word: { type: "string" }, definition: { type: "string" }, example: { type: "string" } }, required: ["word", "definition", "example"] } } },
        required: ["words"],
      },
    });
    const got = parseJson<{ words: { word: string; definition: string; example: string }[] }>(raw).words;
    for (const w of got) {
      const k = w.word.trim().toLowerCase();
      if (need.includes(k) && w.definition && !w.definition.toLowerCase().includes(k)) defs[k] = { definition: w.definition.trim(), example: w.example?.trim() || undefined };
    }
    this.store.setState(`qz-defs:${guild.id}`, JSON.stringify(defs));
    log(`Defined ${got.length} vocab words in ${guild.name}`);
  }

  /** Quotes and advice you can see: posts in your quotes channel and its threads, and any "Quote:" or "Advice:" thread. */
  private savedQuotes(guild: Guild, userId: string) {
    const ids = this.channelsFor(guild, userId, (c) => isQuoteChannel(c.name, c.collection));
    const names = new Map(this.store.channels(guild.id).map((c) => [c.id, c.name]));
    return this.store
      .messagesInChannels(ids, 800)
      .map((msg) => {
        // A thread named "Quote: …" or "Advice: …" holds it in its posts; the thread name is kept as the source.
        const source = names.get(msg.channel_id) ?? "";
        return { id: msg.id, text: msg.content.trim(), source, link: jumpLink(guild.id, msg.channel_id, msg.id) };
      })
      .filter((q) => cleanQuote(q.text).length >= 12 && cleanQuote(q.text).length <= 900 && !/^https?:\/\/\S+$/.test(q.text));
  }

  private recentList(key: string): string[] {
    try {
      return JSON.parse(this.store.getState(key) ?? "[]") as string[];
    } catch {
      return [];
    }
  }

  private pushRecent(key: string, id: string): void {
    this.store.setState(key, JSON.stringify([id, ...this.recentList(key).filter((x) => x !== id)].slice(0, 30)));
  }

  /** Today's quiz (a new one if today's isn't made yet). */
  private quizFor(guild: Guild, userId: string, fresh = false): QuizState {
    const key = `qz-cur:${guild.id}:${userId}`;
    const day = this.today();
    const saved = this.store.getState(key);
    const cur = saved ? (JSON.parse(saved) as QuizState) : null;
    if (cur && cur.day === day && !fresh) return cur;
    const recentKey = `qz-recent:${guild.id}:${userId}`;
    const w = pickWord(this.savedWords(guild, userId), this.recentList(recentKey), seedOf(`${userId}:${day}:${Date.now() % 997}`));
    const q: QuizState = { word: w.word, definition: w.definition, example: w.example, mine: w.mine, day, tries: 0, hinted: false, done: "" };
    this.store.setState(key, JSON.stringify(q));
    this.pushRecent(recentKey, w.word.toLowerCase().replace(/[^a-z]/g, ""));
    return q;
  }

  private async quoteFor(guild: Guild, userId: string) {
    const recentKey = `qt-recent:${guild.id}:${userId}`;
    const recent = this.recentList(recentKey);
    const seed = seedOf(`${userId}:${this.today()}:${Date.now() % 997}`);
    const mine = pickQuote(this.savedQuotes(guild, userId), recent, seed);
    if (mine) {
      this.pushRecent(recentKey, mine.id);
      const take = await this.quoteTake(mine.text);
      this.store.setState(`qt-today:${guild.id}:${userId}`, JSON.stringify({ day: this.today(), text: mine.text, today: take.today }));
      return quoteCard(guild.id, mine.text, take, mine.link);
    }
    const bank = pickQuote(QUOTE_BANK, recent, seed)!;
    this.pushRecent(recentKey, bank.id);
    this.store.setState(`qt-today:${guild.id}:${userId}`, JSON.stringify({ day: this.today(), text: bank.text, today: bank.take.today }));
    return quoteCard(guild.id, bank.text, bank.take);
  }

  /** What a quote means, one way to use it today, and a question. One small AI call; a plain take if that fails. */
  private async quoteTake(text: string): Promise<QuoteTake> {
    try {
      const raw = await this.brain.generate({
        tier: "fast",
        background: true,
        system:
          "You help someone actually use a quote they saved. Plain, warm, concrete. No clichés, no em dashes. meaning: one sentence on what it really says. today: one specific thing to do or notice today (under 30 words). question: one honest question to think about (under 18 words).",
        input: `Quote: ${cleanQuote(text).slice(0, 600)}`,
        json: { type: "object", properties: { meaning: { type: "string" }, today: { type: "string" }, question: { type: "string" } }, required: ["meaning", "today", "question"] },
      });
      const t = parseJson<QuoteTake>(raw);
      return t.meaning && t.today && t.question ? t : PLAIN_TAKE;
    } catch {
      return PLAIN_TAKE;
    }
  }

  /** Today's quote, Quizit, birthdays and watch stats for the printout. No AI calls: printing stays cheap. */
  private printExtras(guild: Guild, userId: string, day: string): PrintExtras {
    const q = this.quizFor(guild, userId);
    const sent = this.store.getState(`qt-today:${guild.id}:${userId}`);
    let quote: PrintExtras["quote"];
    const today = sent ? (JSON.parse(sent) as { day: string; text: string; today: string }) : null;
    if (today?.day === this.today()) quote = { text: cleanQuote(today.text), today: today.today };
    else {
      const mine = pickQuote(this.savedQuotes(guild, userId), [], seedOf(`${userId}:${day}`));
      const bank = QUOTE_BANK[seedOf(day) % QUOTE_BANK.length]!;
      quote = mine ? { text: cleanQuote(mine.text) } : { text: bank.text, today: bank.take.today };
    }
    const soon = upcomingBirthdays(this.store.birthdays(guild.id).filter((b) => b.added_by === userId), this.today(), 14).map(({ b, inDays }) => `${b.name} · ${birthdayLabel(b)} (${inDaysLabel(inDays)})`);
    const fit = this.fitDay(guild.id, userId, day);
    return { word: { word: q.word, definition: q.definition }, quote, birthdays: soon, fit: fit ? fitLine(fit) || undefined : undefined };
  }

  /** Runs every minute: sends each person's Quizit and quote at the hour they picked, once a day. */
  private async dailyTick(): Promise<void> {
    const clock = localClock(this.config.timezone);
    for (const guild of this.client.guilds.cache.values()) {
      const subs = this.dailySubs(guild.id);
      if (Object.values(subs).some((p) => p.quizit !== undefined)) await this.refreshVocab(guild).catch((e) => log("vocab definitions error", e));
      if (this.config.fitbit && clock.minute === 7) {
        for (const c of this.store.statesLike(`fit-on:${guild.id}:`)) {
          if (c.value !== "1") continue;
          const uid = c.key.split(":")[2]!;
          await this.fitbitSync(guild, uid).catch((e) => (isSignedOut(e) ? this.fitbitSignedOut(guild, uid) : log("fitbit sync error", e)));
        }
      }
      await this.formTick(guild, { date: clock.date, weekday: clock.weekday, hour: clock.hour }).catch((e) => log("form reminders error", e));
      for (const [uid, picks] of Object.entries(subs)) {
        for (const [key, hour] of Object.entries(picks)) {
          if (hour !== clock.hour) continue;
          const sentKey = `daily-sent:${guild.id}:${uid}:${key}`;
          if (this.store.getState(sentKey) === clock.date) continue;
          this.store.setState(sentKey, clock.date);
          const member = await guild.members.fetch(uid).catch(() => null);
          if (!member) continue;
          const msg = key === "quizit" ? quizCard(guild.id, this.quizFor(guild, uid)) : await this.quoteFor(guild, uid);
          await member.send(msg).catch((e) => log(`daily ${key} DM failed`, e));
        }
      }
    }
  }

  // ───────────────────────── printout delivery ─────────────────────────

  private printWhere(guildId: string, userId: string): "dm" | "channel" | "both" {
    const v = this.store.getState(`print-where:${guildId}:${userId}`);
    return v === "channel" || v === "both" ? v : "dm";
  }

  /** "daily-printout", or "daily-printout-sam" when someone else already has the plain one. */
  private printChannelName(guild: Guild, userId: string): string {
    const saved = this.store.getState(`print-chan:${guild.id}:${userId}`);
    const known = saved ? guild.channels.cache.get(saved) : null;
    if (known) return known.name;
    const taken = this.store.statesLike(`print-chan:${guild.id}:`).some((r) => r.key !== `print-chan:${guild.id}:${userId}` && guild.channels.cache.get(r.value)?.name === "daily-printout");
    const who = (guild.members.cache.get(userId)?.displayName ?? "me").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "me";
    return taken ? `daily-printout-${who}` : "daily-printout";
  }

  /** Your own printout channel: only you and Dodo can see it. Made the first time it's needed, next to #today. */
  private async printChannel(guild: Guild, userId: string): Promise<TextChannel | null> {
    const key = `print-chan:${guild.id}:${userId}`;
    const saved = this.store.getState(key);
    const known = saved ? guild.channels.cache.get(saved) : undefined;
    if (known?.type === ChannelType.GuildText) return known;
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) return null;
    const name = this.printChannelName(guild, userId);
    const near = this.namedChannel(guild.id, "today", "weekly-recap");
    const parent = near ? (guild.channels.cache.get(near) as TextChannel | undefined)?.parentId : null;
    const ch = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: parent ?? undefined,
      topic: "🖨️ Your Dodo Daily printout lands here. Only you can see this channel.",
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
        { id: userId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] },
      ],
      reason: "Dodo: daily printout",
    });
    this.store.upsertChannel(ch.id, guild.id, ch.name, "off");
    this.store.setChannelMode(ch.id, "off");
    this.store.setState(key, ch.id);
    log(`Made #${ch.name} for printouts in ${guild.name}`);
    return ch;
  }

  /** Send a printout where its person picked: DMs, their channel, or both. Falls back to DMs. */
  private async deliverPrintout(
    guild: Guild,
    member: GuildMember,
    file: AttachmentBuilder,
    pages: number,
    extra: { note?: string; components?: ReturnType<typeof issueControls> } = {},
  ): Promise<{ destination: string; status: "sent" | "failed"; messageId: string | null }[]> {
    const where = this.printWhere(guild.id, member.id);
    const note = extra.note ?? printNote(pages);
    const results: { destination: string; status: "sent" | "failed"; messageId: string | null }[] = [];
    let posted = false;
    if (where !== "dm") {
      const ch = await this.printChannel(guild, member.id).catch(() => null);
      const m = ch ? await ch.send({ content: note, files: [file], components: extra.components ?? [] }).catch(() => null) : null;
      posted = Boolean(m);
      results.push({ destination: "channel", status: m ? "sent" : "failed", messageId: m?.id ?? null });
    }
    if (where !== "channel" || !posted) {
      const m = await member.send({ content: `${note}\n-# Change where it goes with the buttons on your printout card, or \`/printout schedule every_day: stop\`.`, files: [file], components: extra.components ?? [] }).catch(() => null);
      results.push({ destination: "dm", status: m ? "sent" : "failed", messageId: m?.id ?? null });
    }
    return results;
  }

  /** What one reader's paper may read right now: live permission checks, plus archived vocab/quote threads. */
  private async paperChannels(guild: Guild, userId: string) {
    const list = sourceChannels(guild, userId, this.store);
    const all = await withArchivedThreads(guild, list, this.paper.threadParents(guild.id, userId, list));
    // Archived threads Dodo never stored: read a bounded batch so old saved words and quotes count too.
    // Stored as "nothing to file" so this never triggers filing or AI calls.
    let budget = 5;
    for (const t of all.filter((c) => c.archived && c.recipientCanView && c.botCanRead)) {
      if (budget <= 0) break;
      if (this.store.lastBackfilled(t.id) || this.store.messagesInChannels([t.id], 1).length) continue;
      budget--;
      const ch = await this.client.channels.fetch(t.id).catch(() => null);
      if (!ch?.isTextBased() || !("messages" in ch)) continue;
      const msgs = await ch.messages.fetch({ limit: 100 }).catch(() => null);
      for (const m of msgs?.values() ?? []) {
        if (!isHumanMessage(m, this.client.user?.id ?? null) || !m.content) continue;
        this.store.saveMessage({ id: m.id, guild_id: guild.id, channel_id: t.id, author_id: m.author.id, author_name: m.member?.displayName ?? m.author.username, content: m.content, attachments: "[]", created_at: m.createdTimestamp, reply_to: null, filed: 2 });
      }
      const newest = msgs?.first();
      if (newest) this.store.setLastBackfilled(t.id, newest.id);
    }
    return all;
  }

  /** Render a Dodo Daily PDF in the same one-at-a-time queue as other printouts. */
  private paperFile(issue: Issue): Promise<AttachmentBuilder> {
    const job = this.printChain.then(async () => new AttachmentBuilder((await this.paper.pdf(issue)).pdf, { name: `dodo-daily-${issue.planDate}.pdf` }));
    this.printChain = job.catch(() => {});
    return job;
  }

  /** Plan (or reuse) today's paper, send it where the reader picked, and advance the ledger once. */
  private async deliverPaper(guild: Guild, member: GuildMember, trigger: IssueTrigger): Promise<void> {
    const issue = await this.paper.issue(guild.id, member.id, trigger, await this.paperChannels(guild, member.id));
    // Saturday evening and Sunday morning both plan Sunday: whichever ran first delivered it.
    if (this.paper.paper.issue(issue.issueId)?.delivered_at) return;
    const file = await this.paperFile(issue);
    const results = await this.deliverPrintout(guild, member, file, 4, { note: paperNote(issue), components: issueControls(issue) });
    this.paper.delivered(guild.id, member.id, issue, results);
  }

  // ───────────────────────── form reminders ─────────────────────────

  private formSubs(guildId: string): FormSubs {
    try {
      return JSON.parse(this.store.getState(`form-subs:${guildId}`) ?? "{}") as FormSubs;
    } catch {
      return {};
    }
  }

  private saveFormSubs(guildId: string, subs: FormSubs): void {
    this.store.setState(`form-subs:${guildId}`, JSON.stringify(subs));
  }

  /** Each form's link: one you set, or the first Google Form link in a channel or thread named after it. */
  private formLinksFor(guild: Guild): Record<string, string> {
    let set: Record<string, string> = {};
    try {
      set = JSON.parse(this.store.getState(`form-links:${guild.id}`) ?? "{}") as Record<string, string>;
    } catch {
      /* none */
    }
    const out: Record<string, string> = {};
    const chans = this.store.channels(guild.id);
    for (const f of FORMS) {
      if (set[f.id]) {
        out[f.id] = set[f.id]!;
        continue;
      }
      const ids = chans.filter((c) => f.finder.test(c.name)).map((c) => c.id);
      const msgs = this.store.messagesInChannels(ids, 200).reverse(); // oldest first: the thread's first post
      const link = msgs.flatMap((m) => formLinks(m.content))[0];
      if (link) out[f.id] = link;
    }
    return out;
  }

  private formsSetup(guild: Guild, userId: string, note?: string): Card {
    const m = guild.members.cache.get(userId);
    const admin = Boolean(m?.permissions.has(PermissionFlagsBits.ManageGuild));
    return formsCard(guild.id, this.formSubs(guild.id)[userId] ?? {}, this.formLinksFor(guild), admin, note);
  }

  /** Every minute: send the form links that are due, and the ones snoozed with "Later today". */
  private async formTick(guild: Guild, clock: { date: string; weekday: number; hour: number }): Promise<void> {
    const subs = this.formSubs(guild.id);
    const links = this.formLinksFor(guild);
    for (const [uid, mine] of Object.entries(subs)) {
      for (const [fid, s] of Object.entries(mine)) {
        const f = formDef(fid);
        const url = links[fid];
        if (!f || !url || !s.on) continue;
        const sentKey = `form-sent:${guild.id}:${uid}:${fid}`;
        const snoozeKey = `form-snooze:${guild.id}:${uid}:${fid}`;
        const snooze = Number(this.store.getState(snoozeKey) ?? 0);
        const due = isDue(f, s, clock) && this.store.getState(sentKey) !== clock.date;
        const back = snooze > 0 && Date.now() >= snooze;
        if (!due && !back) continue;
        if (due) this.store.setState(sentKey, clock.date);
        if (back) this.store.setState(snoozeKey, "0");
        const member = await guild.members.fetch(uid).catch(() => null);
        if (member) await member.send(reminderCard(guild.id, f, url, seedOf(clock.date))).catch((e) => log("form reminder DM failed", e));
      }
    }
  }

  // ───────────────────────── Fitbit (Google Health API; off unless configured) ─────────────────────────

  private fitbitInfo(guildId: string, userId: string) {
    if (!this.config.fitbit) return {};
    const connected = Boolean(this.store.getState(`fit-tok:${guildId}:${userId}`));
    let state = this.store.getState(`fit-state:${guildId}:${userId}`);
    if (!state) {
      state = Math.random().toString(36).slice(2, 12);
      this.store.setState(`fit-state:${guildId}:${userId}`, state);
    }
    const last = this.store.getState(`fit-last:${guildId}:${userId}`);
    return { fitbitConnected: connected, fitbitUrl: authUrl(this.config.fitbit, state), fitbitLast: last ? `${discordTime(Number(last), "R")}` : undefined };
  }

  /** Google dropped the sign-in (revoked or expired): forget it and, once, DM a fresh sign-in card. */
  private async fitbitSignedOut(guild: Guild, userId: string, dm = true): Promise<void> {
    this.store.setState(`fit-tok:${guild.id}:${userId}`, "");
    this.store.setState(`fit-state:${guild.id}:${userId}`, "");
    log(`fitbit: Google signed out ${userId}`);
    if (!dm) return;
    const card = this.featureSetupCard(guild, userId, "fitbit");
    const member = await guild.members.fetch(userId).catch(() => null);
    if (card && member) await member.send({ content: "⌚ Google signed me out of your Fitbit, so I've paused syncing. Sign in again below and it picks up where it left off.", embeds: card.embeds, components: card.components }).catch((e) => log("fitbit signed-out DM failed", e));
  }

  private fitDay(guildId: string, userId: string, day: string): FitDay | null {
    const raw = this.store.getState(`fit-day:${guildId}:${userId}:${day}`);
    return raw ? (JSON.parse(raw) as FitDay) : null;
  }

  /** Read today from the watch, keep it, and fill in today's weight and sleep check-ins if they're still empty. */
  private async fitbitSync(guild: Guild, userId: string, force = false): Promise<FitDay | null> {
    if (!this.config.fitbit || !this.fitbit) return null;
    const raw = this.store.getState(`fit-tok:${guild.id}:${userId}`);
    if (!raw) return null;
    const hourKey = `fit-hour:${guild.id}:${userId}`;
    const clock = localClock(this.config.timezone);
    const stamp = `${clock.date}:${clock.hour}`;
    if (!force && this.store.getState(hourKey) === stamp) return this.fitDay(guild.id, userId, clock.date);
    this.store.setState(hourKey, stamp);
    const tok = await refreshTokens(this.config.fitbit, JSON.parse(raw) as FitTokens);
    this.store.setState(`fit-tok:${guild.id}:${userId}`, JSON.stringify(tok));
    const day = this.today();
    const d = await this.fitbit.day(tok, day, addDays(day, -1), addDays(day, 1));
    this.store.setState(`fit-day:${guild.id}:${userId}:${day}`, JSON.stringify(d));
    this.store.setState(`fit-last:${guild.id}:${userId}`, String(Date.now()));
    for (const kind of ["weight", "sleep"] as const) {
      const text = checkinText(kind, d);
      if (text) await this.routines.autoLog(guild, userId, kind, text).catch((e) => log(`fitbit ${kind} log failed`, e));
    }
    return d;
  }

  private async onSetupInteraction(i: ButtonInteraction | StringSelectMenuInteraction | UserSelectMenuInteraction | ModalSubmitInteraction): Promise<void> {
    const parts = i.customId.split(":");
    const kind = parts[1]!;
    // "su:<kind>:<action>:<guild>…" for cards with several buttons, "su:<kind>:<guild>…" for the rest.
    const guildId = ["bd", "qz", "qt", "ci", "gm", "pr", "fb", "fm"].includes(kind) ? parts[3]! : parts[2]!;
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return void i.reply({ content: "I can't find that server anymore.", ephemeral: true });
    const uid = i.user.id;
    const member = await guild.members.fetch(uid).catch(() => null);
    if (!member) return void i.reply({ content: "You're not in that server anymore.", ephemeral: true });
    const redraw = async (card: Card) => {
      if (i.isMessageComponent() || (i.isModalSubmit() && i.isFromMessage())) return void (await i.update({ content: card.content ?? null, embeds: card.embeds, components: card.components }));
      return void (await i.reply({ ...card, ephemeral: Boolean(i.guildId) }));
    };

    // ── birthdays ──
    if (kind === "bd") {
      const action = parts[2];
      if (action === "add" && i.isButton()) {
        const field = (id: string, label: string, ph: string, max: number) =>
          new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(ph).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(max));
        return void (await i.showModal(
          new ModalBuilder().setCustomId(`su:bdadd:${guildId}`).setTitle("Add a birthday").addComponents(field("name", "Who?", "Mom", 60), field("date", "Their birthday", "March 3  or  3/3", 30)),
        ));
      }
      if (action === "when") return void (await i.reply({ content: "⏰ **When should I remind you?** Pick as many as you like.", components: [leadsMenu(guildId, this.birthdayLeads(guildId, uid))], ephemeral: Boolean(i.guildId) }));
      if (action === "rm") {
        const people = this.myBirthdays(guildId, uid);
        if (!people.length) return void (await i.reply({ content: "Nobody to remove yet.", ephemeral: true }));
        return void (await i.reply({ content: "🗑️ **Remove who?**", components: [removeMenu(guildId, people)], ephemeral: Boolean(i.guildId) }));
      }
      if (action === "done" && i.isButton()) {
        const n = this.myBirthdays(guildId, uid).length;
        const card = this.birthdaySetup(guildId, uid, n ? `✅ **All set.** ${n} ${n === 1 ? "person" : "people"}. I'll take it from here.` : undefined);
        return void (await i.update({ embeds: card.embeds, components: n ? [] : card.components }));
      }
    }
    if (kind === "bdadd" && i.isModalSubmit()) {
      const name = i.fields.getTextInputValue("name").trim().slice(0, 60);
      const when = parseBirthday(i.fields.getTextInputValue("date"));
      if (!name || !when) return void (await i.reply({ content: "I couldn't read that date. Try **March 3** or **3/3**, then tap ➕ again.", ephemeral: true }));
      this.store.setBirthday(guildId, name, when.month, when.day, uid, null);
      return redraw(this.birthdaySetup(guildId, uid, `✅ Added **${name}** · ${birthdayLabel(when)}. Add another, or tap **Done**.`));
    }
    if (kind === "bdlead" && i.isStringSelectMenu()) {
      const leads = parseLeads(JSON.stringify(i.values.map(Number)));
      this.store.setState(`bday-leads:${guildId}:${uid}`, JSON.stringify(leads));
      return void (await i.update({ content: `✅ I'll remind you **${leadsLabel(leads)}**. Your birthday card above shows it next time it's opened.`, components: [] }));
    }
    if (kind === "bdrm" && i.isStringSelectMenu()) {
      const gone = this.myBirthdays(guildId, uid).filter((p) => i.values.includes(p.key));
      for (const p of gone) this.store.deleteBirthday(guildId, p.key);
      return void (await i.update({ content: `🗑️ Removed ${gone.map((p) => `**${p.name}**`).join(", ") || "nobody"}.`, components: [] }));
    }

    // ── turning a feature off from its card ──
    if (kind === "off" && i.isButton()) {
      const key = parts[3]!;
      const item = this.routines.menuItems(guildId).find((it) => it.key === `f:${key}`);
      if (!item) return void (await i.reply({ content: "That's gone.", ephemeral: true }));
      await i.update({ components: [] });
      await this.routines.setItem(guild, member, item, false, "button");
      return;
    }

    // ── daily time (quizit / quote) ──
    if (kind === "time" && i.isButton()) {
      const key = parts[3]!;
      return void (await i.reply({ content: "⏰ **What time works?**", components: [hourMenu(guildId, key, this.dailySubs(guildId)[uid]?.[key] ?? 12)], ephemeral: Boolean(i.guildId) }));
    }
    if (kind === "hour" && i.isStringSelectMenu()) {
      const key = parts[3]!;
      const h = Number(i.values[0]);
      if (!DAILY_HOURS.includes(h)) return void (await i.reply({ content: "Pick one from the list.", ephemeral: true }));
      const subs = this.dailySubs(guildId);
      subs[uid] = { ...(subs[uid] ?? {}), [key]: h };
      this.store.setState(`daily:${guildId}`, JSON.stringify(subs));
      return void (await i.update({ content: `✅ Every day at **${hourLabel(h)}** from now on.`, components: [] }));
    }

    // ── quizit ──
    if (kind === "qz") {
      const action = parts[2];
      if (action === "now") return void (await i.reply({ ...quizCard(guildId, this.quizFor(guild, uid)), ephemeral: Boolean(i.guildId) }));
      const q = this.quizFor(guild, uid);
      const save = (next: QuizState) => this.store.setState(`qz-cur:${guildId}:${uid}`, JSON.stringify(next));
      if (q.done) return redraw(quizCard(guildId, q, "That one's done. A new word comes tomorrow."));
      if (action === "hint") {
        const next = { ...q, hinted: true };
        save(next);
        return redraw(quizCard(guildId, next));
      }
      if (action === "show") {
        const next: QuizState = { ...q, done: "shown" };
        save(next);
        return redraw(quizCard(guildId, next, "No worries. I'll bring this one back another day."));
      }
      if (action === "ans" && i.isButton()) {
        return void (await i.showModal(
          new ModalBuilder()
            .setCustomId(`su:qzans:${guildId}`)
            .setTitle("What's the word?")
            .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("guess").setLabel(q.definition.slice(0, 45)).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40))),
        ));
      }
    }
    if (kind === "qzans" && i.isModalSubmit()) {
      const q = this.quizFor(guild, uid);
      const { q: next, note } = answerQuiz(q, i.fields.getTextInputValue("guess"));
      this.store.setState(`qz-cur:${guildId}:${uid}`, JSON.stringify(next));
      if (next.done === "shown") this.store.setState(`qz-recent:${guildId}:${uid}`, JSON.stringify(this.recentList(`qz-recent:${guildId}:${uid}`).filter((w) => w !== q.word.toLowerCase())));
      return redraw(quizCard(guildId, next, note));
    }

    // ── form reminders ──
    if (kind === "fm") {
      const action = parts[2];
      const fid = parts[4] ?? "";
      const f = formDef(fid);
      const all = this.formSubs(guildId);
      const mine = all[uid] ?? {};
      const save = () => {
        all[uid] = mine;
        this.saveFormSubs(guildId, all);
      };
      if ((action === "done" || action === "skip" || action === "later") && f && !i.isMessageComponent()) return;
      if ((action === "done" || action === "skip") && f && i.isMessageComponent()) {
        this.store.setState(`form-snooze:${guildId}:${uid}:${fid}`, "0");
        const line = action === "done" ? `✅ **Done.** Thank you! 💛 See you ${f.every === "weekly" ? "next week" : "next month"}.` : `👍 Skipped. I'll check in ${f.every === "weekly" ? "next week" : "next month"}.`;
        return void (await i.update({ embeds: [new EmbedBuilder().setColor(0x2ecc71).setTitle(`${f.emoji} ${f.name}`).setDescription(line)], components: [] }));
      }
      if (action === "later" && f && i.isMessageComponent()) {
        this.store.setState(`form-snooze:${guildId}:${uid}:${fid}`, String(Date.now() + 3 * 3_600_000));
        return void (await i.update({ embeds: [new EmbedBuilder().setColor(0x99aab5).setTitle(`${f.emoji} ${f.name}`).setDescription(`⏰ No problem. I'll send it again ${discordTime(Date.now() + 3 * 3_600_000, "R")}.`)], components: [] }));
      }
      if (action === "toggle" && f) {
        mine[fid] = { ...(mine[fid] ?? defaultSub(f)), on: !(mine[fid]?.on ?? false) };
        save();
        return redraw(this.formsSetup(guild, uid, `${f.emoji} ${f.name}: **${mine[fid]!.on ? `on, ${formWhen(f, mine[fid]!)}` : "off"}**.`));
      }
      if (action === "when" && f) return void (await i.reply({ content: `⏰ **${f.name}**: pick a day and a time.`, components: whenMenus(guildId, f, mine[fid] ?? defaultSub(f)), ephemeral: Boolean(i.guildId) }));
      if (action === "link" && i.isButton()) {
        const links = this.formLinksFor(guild);
        const field = (id: string, label: string) => {
          const input = new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder("https://forms.gle/…").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(400);
          const now = links[id.slice(2)];
          if (now) input.setValue(now.slice(0, 400));
          return new ActionRowBuilder<TextInputBuilder>().addComponents(input);
        };
        return void (await i.showModal(new ModalBuilder().setCustomId(`su:fmlink:${guildId}`).setTitle("Form links").addComponents(...FORMS.map((x) => field(`f:${x.id}`, `${x.name} link`.slice(0, 45))))));
      }
      if (action === "invite") {
        if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) return void (await i.reply({ content: "Only server admins can invite people.", ephemeral: true }));
        return void (await i.reply({ content: "💌 **Who should get the forms?** I'll DM each person once to ask. Nobody gets reminders unless they say yes.", components: [inviteMenu(guildId)], ephemeral: Boolean(i.guildId) }));
      }
    }
    if ((kind === "fmday" || kind === "fmhour") && i.isStringSelectMenu()) {
      const f = formDef(parts[3] ?? "");
      if (!f) return void (await i.reply({ content: "That form is gone.", ephemeral: true }));
      const all = this.formSubs(guildId);
      const mine = all[uid] ?? {};
      const s: FormSub = { ...(mine[f.id] ?? defaultSub(f)) };
      if (kind === "fmday") s.day = Number(i.values[0]);
      else s.hour = Number(i.values[0]);
      mine[f.id] = s;
      all[uid] = mine;
      this.saveFormSubs(guildId, all);
      return void (await i.update({ content: `✅ **${f.name}**: ${formWhen(f, s)}.`, components: whenMenus(guildId, f, s) }));
    }
    if (kind === "fmlink" && i.isModalSubmit()) {
      const set: Record<string, string> = {};
      for (const f of FORMS) {
        const v = i.fields.getTextInputValue(`f:${f.id}`).trim();
        const link = formLinks(v)[0];
        if (link) set[f.id] = link;
      }
      this.store.setState(`form-links:${guildId}`, JSON.stringify(set));
      return redraw(this.formsSetup(guild, uid, "🔗 Links saved."));
    }
    if (kind === "fminv" && i.isUserSelectMenu()) {
      if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) return void (await i.reply({ content: "Only server admins can invite people.", ephemeral: true }));
      await i.deferUpdate();
      const sent: string[] = [];
      const skipped: string[] = [];
      for (const id of i.values) {
        const who = await guild.members.fetch(id).catch(() => null);
        if (!who || who.user.bot) continue;
        const key = `form-invited:${guildId}:${id}`;
        if (this.store.getState(key) || (id !== uid && this.featureOn(guildId, id, "forms"))) {
          skipped.push(who.displayName);
          continue;
        }
        if (id === uid) {
          // You: just turn it on.
          const item = this.routines.menuItems(guildId).find((it) => it.key === "f:forms");
          if (item) await this.routines.setItem(guild, who, item, true, "button");
          sent.push(`${who.displayName} (you, turned on)`);
          continue;
        }
        const ok = await who.send(inviteCard(guildId, member.displayName, guild.name)).catch(() => null);
        if (ok) {
          this.store.setState(key, String(Date.now()));
          sent.push(who.displayName);
        } else skipped.push(`${who.displayName} (DMs closed)`);
      }
      return void (await i.editReply({ content: [sent.length ? `💌 Asked: ${sent.join(", ")}.` : "", skipped.length ? `Skipped (already asked or on): ${skipped.join(", ")}.` : ""].filter(Boolean).join("\n") || "Nobody to ask.", components: [] }));
    }
    if ((kind === "fmyes" || kind === "fmno") && i.isButton()) {
      if (kind === "fmno") {
        this.store.setState(`form-invited:${guildId}:${uid}`, "declined");
        return void (await i.update({ embeds: [new EmbedBuilder().setColor(0x99aab5).setDescription("No problem at all 💛 I won't ask again. If you change your mind, tap 📝 in the server's welcome channel.")], components: [] }));
      }
      await i.update({ embeds: [new EmbedBuilder().setColor(0x2ecc71).setDescription("Yay! 🎉 You're all set. Here are your settings:")], components: [] });
      const item = this.routines.menuItems(guildId).find((it) => it.key === "f:forms");
      if (item) await this.routines.setItem(guild, member, item, true, "button");
      return;
    }
    if (kind === "pr" && parts[2] === "where") {
      const w = parts[4];
      if (w !== "dm" && w !== "channel" && w !== "both") return void (await i.reply({ content: "Pick one of the buttons.", ephemeral: true }));
      this.store.setState(`print-where:${guildId}:${uid}`, w);
      let note = "";
      if (w !== "dm") {
        const ch = await this.printChannel(guild, uid).catch(() => null);
        note = ch ? ` Your channel: <#${ch.id}>.` : " I couldn't make the channel (I need Manage Channels), so it'll stay in DMs for now.";
      }
      const card = this.featureSetupCard(guild, uid, "printout");
      if (card) {
        await redraw(card);
        if (note) await i.followUp({ content: `✅ Printouts go to **${w === "dm" ? "your DMs" : w === "channel" ? "your channel" : "both"}**.${note}`, ephemeral: Boolean(i.guildId) }).catch(() => {});
      }
      return;
    }

    // ── fitbit ──
    if (kind === "fb") {
      if (!this.config.fitbit || !this.fitbit) return void (await i.reply({ content: "Fitbit sync isn't set up on this server.", ephemeral: true }));
      if (parts[2] === "paste" && i.isButton()) {
        return void (await i.showModal(
          new ModalBuilder()
            .setCustomId(`su:fbm:${guildId}`)
            .setTitle("Connect your Fitbit")
            .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("url").setLabel("Paste the http://localhost/… address").setPlaceholder("http://localhost/?state=…&code=…").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(2000))),
        ));
      }
      if (parts[2] === "sync") {
        await i.deferReply({ ephemeral: Boolean(i.guildId) });
        let why = "";
        const d = await this.fitbitSync(guild, uid, true).catch(async (e) => {
          if (isSignedOut(e)) {
            await this.fitbitSignedOut(guild, uid, false);
            why = "Google signed me out of your Fitbit. Tap **Reconnect** and sign in again.";
          } else why = `I couldn't reach Google Health: ${(e as Error).message.slice(0, 200)}`;
          return null;
        });
        return void (await i.editReply(d ? `🔄 Synced: ${fitLine(d) || "nothing new from your watch yet today"}.` : why || "I couldn't reach Google Health. Try **Reconnect**."));
      }
    }
    if (kind === "fbm" && i.isModalSubmit()) {
      if (!this.config.fitbit) return void (await i.reply({ content: "Fitbit sync isn't set up on this server.", ephemeral: true }));
      const got = codeFrom(i.fields.getTextInputValue("url"));
      const expect = this.store.getState(`fit-state:${guildId}:${uid}`);
      if (!got) return void (await i.reply({ content: "That doesn't look like the right address. It should start with `http://localhost/` and have `code=` in it.", ephemeral: true }));
      if (got.state && expect && got.state !== expect) return void (await i.reply({ content: "That link is from an older sign-in. Open the newest sign-in link and try again.", ephemeral: true }));
      await i.deferUpdate();
      try {
        const tok = await exchangeCode(this.config.fitbit, got.code);
        this.store.setState(`fit-tok:${guildId}:${uid}`, JSON.stringify(tok));
        this.store.setState(`fit-on:${guildId}:${uid}`, "1");
        await this.fitbitSync(guild, uid, true).catch(() => null);
      } catch (e) {
        return void (await i.followUp({ content: `I couldn't connect: ${(e as Error).message.slice(0, 300)}`, ephemeral: true }));
      }
      const card = this.featureSetupCard(guild, uid, "fitbit");
      if (card) await i.editReply({ embeds: card.embeds, components: card.components });
      return;
    }

    // ── quote ──
    if (kind === "qt" && parts[2] === "now") {
      if (i.isMessageComponent()) await i.deferReply({ ephemeral: Boolean(i.guildId) });
      const card = await this.quoteFor(guild, uid);
      return void (await i.editReply(card));
    }

    // ── the other setup cards' buttons ──
    if (kind === "ci") {
      if (parts[2] === "board") return void (await i.reply({ embeds: [this.boardEmbed(guildId, uid)], ephemeral: Boolean(i.guildId) }));
      if (parts[2] === "now") {
        await i.reply({ content: "📬 Here's one.", ephemeral: Boolean(i.guildId) });
        const clock = localClock(this.config.timezone);
        await this.postDigest(guild, uid, clock.hour >= this.config.eveningHour - 3 ? "evening" : "morning", clock.date);
        return;
      }
    }
    if (kind === "gm") {
      if (parts[2] === "week") {
        const since = Date.now() - 7 * 86_400_000;
        const sessions = this.games.sessions(guildId, uid, since, Date.now());
        const text = sessions.length ? gameSummary(sessions, this.config.timezone, "Your week") : "🎮 Nothing yet this week. Play something with Discord open and I'll notice.";
        return void (await i.reply({ content: text.slice(0, 1990), ephemeral: Boolean(i.guildId) }));
      }
      if (parts[2] === "limit") {
        this.games.setLimit(guildId, uid, 120);
        return void (await i.reply({ content: "⏱️ I'll DM you once you've played one game for 2 hours. `/guide` can change it.", ephemeral: Boolean(i.guildId) }));
      }
    }
    if (kind === "pr") {
      if (parts[2] === "edition" && (parts[4] === "daily" || parts[4] === "classic")) {
        this.paper.setEdition(guildId, uid, parts[4]);
        const card = this.featureSetupCard(guild, uid, "printout");
        if (card) return redraw(card);
      }
      if (parts[2] === "now" && this.paper.edition(guildId, uid) === "daily") {
        await i.deferReply({ ephemeral: Boolean(i.guildId) });
        const issue = await this.paper.issue(guildId, uid, { kind: "manual", eveningHour: this.config.eveningHour }, await this.paperChannels(guild, uid), { preview: true });
        return void (await i.editReply({ content: `${paperNote(issue)}\n-# A sample: it doesn't count as delivered.`, files: [await this.paperFile(issue)] }));
      }
      if (parts[2] === "now") {
        await i.deferReply({ ephemeral: Boolean(i.guildId) });
        const { file, pages } = await this.printout(guild, uid, this.today(), false);
        return void (await i.editReply({ content: printNote(pages), files: [file] }));
      }
      if (parts[2] === "morning" || parts[2] === "evening") {
        this.setPrintAuto(guildId, uid, parts[2]);
        const card = this.featureSetupCard(guild, uid, "printout");
        if (card) return redraw(card);
      }
    }
    return void (await i.reply({ content: "That button is out of date. Tap it in the menu again.", ephemeral: true }));
  }

  // ───────────────────────── gardener ─────────────────────────

  /** Plan a tidy-up. Channel names the rules can't place get one AI guess (names only, never messages). */
  private async makePlan(guild: Guild): Promise<{ plan: GardenPlan; members: Member[]; names: Map<string, string> }> {
    const { channels, categories, members, guesses } = await this.readForPlan(guild);
    const plan = planGarden(channels, categories, members, { quietDays: this.config.quietDays, guesses });
    return { plan, members, names: new Map(channels.map((c) => [c.id, c.name])) };
  }

  /** The live server plus AI guesses for channel names the rules can't place. */
  private async readForPlan(guild: Guild) {
    const modes = new Map(this.store.channels(guild.id).map((c) => [c.id, c.mode]));
    const { channels, categories, members } = await readServer(guild, modes);
    const catName = new Map(categories.map((c) => [c.id, c.name]));
    const guesses = new Map<string, string>();
    const unknown = [];
    for (const ch of channels) {
      if (ch.kind !== "text" && ch.kind !== "forum") continue;
      const cached = this.store.getState(`guess:${ch.id}`);
      if (cached) {
        if (cached !== "?") guesses.set(ch.id, cached);
        continue;
      }
      const parent = ch.parentId ? (catName.get(ch.parentId) ?? null) : null;
      if (collectionForChannel(ch.name) || (parent && collectionForChannel(parent)) || isInboxLike(ch.name)) continue;
      if (ch.mode === "save" || ch.mode === "off" || ch.privateTo) continue; // private names stay private
      unknown.push({ id: ch.id, name: ch.name, category: parent });
    }
    if (unknown.length && this.brain.remaining("fast") > this.config.dailyReserve) {
      try {
        const got = await guessCollections(this.brain, unknown);
        for (const u of unknown) {
          this.store.setState(`guess:${u.id}`, got.get(u.id) ?? "?");
          const g = got.get(u.id);
          if (g) guesses.set(u.id, g);
        }
      } catch (err) {
        log("couldn't guess channel areas:", (err as Error).message);
      }
    }
    return { channels, categories, members, guesses };
  }

  private async gardenPreview(guild: Guild, pick: Pick = allPick()): Promise<{ content: string; components: ActionRowBuilder<MessageActionRowComponentBuilder>[] }> {
    const { plan: whole, members, names } = await this.makePlan(guild);
    if (planIsEmpty(whole)) return { content: renderGarden(whole, members, names), components: [] };
    const plan = filterGarden(whole, pick, members);
    const only = describePick(pick, GARDEN_PARTS);
    const empty = planIsEmpty(plan);
    const content = [
      empty ? "🌱 **Nothing to change with what's picked.** Pick more below." : renderGarden(plan, members, names),
      only ? `\n🎯 ${only}` : "\n🎯 Want only part of this? Pick what to change and which areas below.",
    ].join("\n");
    const [p, a] = encodePick(pick);
    const buttons = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`garden:apply:${p}:${a}`).setLabel(only ? "Do just this" : "Do it").setEmoji("✨").setStyle(ButtonStyle.Primary).setDisabled(empty),
      new ButtonBuilder().setCustomId("garden:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    );
    return { content: content.slice(0, 1990), components: [...this.pickMenus("g", "me", pick, GARDEN_PARTS), buttons] };
  }

  /** The two menus under a preview: which kinds of change, and which areas. */
  private pickMenus(flow: "g" | "o", want: string, pick: Pick, offered: Part[]): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
    const [p, a] = encodePick(pick);
    const parts = new StringSelectMenuBuilder()
      .setCustomId(`pk:${flow}:${want}:parts:${p}:${a}`)
      .setPlaceholder("What to change")
      .setMinValues(1)
      .setMaxValues(offered.length)
      .addOptions(offered.map((x) => ({ label: PART_INFO[x].label, value: x, emoji: PART_INFO[x].emoji, description: PART_INFO[x].description, default: pick.parts.has(x) })));
    const areas = new StringSelectMenuBuilder()
      .setCustomId(`pk:${flow}:${want}:areas:${p}:${a}`)
      .setPlaceholder("Which areas")
      .setMinValues(1)
      .setMaxValues(PICK_AREAS.length)
      .addOptions(
        PICK_AREAS.map((k) => {
          const ar = AREAS.find((x) => x.key === k);
          return ar
            ? { label: ar.label, value: k, emoji: ar.emoji, description: ar.blurb.slice(0, 100), default: pick.areas.has(k) }
            : { label: "Private categories", value: k, emoji: "🔒", description: "Each person's own 🔒 category", default: pick.areas.has(k) };
        }),
      );
    return [new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(parts), new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(areas)];
  }

  /** Someone changed what to apply: redraw the preview with only that. */
  private async onPickMenu(i: StringSelectMenuInteraction): Promise<void> {
    if (!i.guild) return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
      return void i.reply({ content: "Only someone who can manage channels can do that.", ephemeral: true });
    }
    const [, flow, want, field, p, a] = i.customId.split(":");
    const pick = decodePick(p, a);
    if (field === "parts") {
      // Parts this flow doesn't offer stay on, so switching flows never loses them.
      const offered = flow === "o" ? OPTIMIZE_PARTS : GARDEN_PARTS;
      pick.parts = new Set([...pick.parts].filter((x) => !offered.includes(x)).concat(i.values as Part[]));
    } else {
      pick.areas = new Set(i.values as PickArea[]);
    }
    await i.deferUpdate();
    const view = flow === "o" ? await this.optimizePreview(i.guild, i.user.id, want === "everyone" ? "everyone" : "me", pick) : await this.gardenPreview(i.guild, pick);
    await i.editReply(view);
  }

  private async onGardenButton(i: ButtonInteraction, action: string, pick: Pick): Promise<void> {
    if (!i.guild) return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
      return void i.reply({ content: "Only someone who can manage channels can do that.", ephemeral: true });
    }
    if (action === "cancel") return void i.update({ content: "No changes made.", components: [] });
    if (action === "show") {
      await i.deferReply({ ephemeral: true });
      await i.editReply(await this.gardenPreview(i.guild));
      return;
    }
    if (action === "undo") {
      await i.deferReply();
      await i.editReply(await this.undoLayout(i.guild));
      return;
    }
    if (action !== "apply" && action !== "keep") return;
    if (this.reorganizing.has(i.guild.id)) return void i.reply({ content: "I'm already reorganizing this server. Give me a minute.", ephemeral: true });
    this.reorganizing.add(i.guild.id);
    let summary: string;
    try {
      await i.update({ content: "🔨 Organizing… this takes a minute.", components: [] });
      summary = await this.organize(i.guild, pick);
    } finally {
      this.reorganizing.delete(i.guild.id);
    }
    await i.editReply({ content: summary.split("\n")[0]! });
    const undo = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("garden:undo").setLabel("Undo").setEmoji("↩️").setStyle(ButtonStyle.Secondary),
    );
    const here = i.channel?.isSendable() ? i.channel : null;
    await here?.send({ content: summary, components: [undo], allowedMentions: { parse: [] } });
    // First tidy-up: invite everyone to start their life systems.
    const today = this.namedChannel(i.guild.id, "today");
    const todayCh = today ? this.client.channels.cache.get(today) : null;
    if (todayCh?.isSendable() && !this.store.getState(`life:card:${i.guild.id}`)) {
      this.store.setState(`life:card:${i.guild.id}`, "1");
      await todayCh.send(startCard());
    }
  }

  /** Apply the current plan, remembering the old layout first so it can be undone. */
  private async organize(guild: Guild, pick: Pick): Promise<string> {
    const { plan: whole, members } = await this.makePlan(guild);
    const plan = filterGarden(whole, pick, members);
    const archive = true; // the pick already left out archiving if it wasn't wanted
    if (planIsEmpty(plan)) return "🌿 Nothing to change. The server is already in good shape.";
    await guild.channels.fetch();
    const snap: Snapshot = takeSnapshot(guild);
    const snapId = this.store.saveSnapshot(guild.id, JSON.stringify(snap));
    let result: ApplyResult;
    try {
      result = await applyGarden(guild, plan, members, { archive }, snap);
      this.recordLayout(guild, plan, archive, result);
      if (this.guideChannel(guild)) await this.refreshGuide(guild, snap).catch((e) => log("guide error", e));
    } finally {
      this.store.updateSnapshot(snapId, JSON.stringify(snap));
    }
    const parts = [
      result.moved && `moved ${result.moved}`,
      result.archived && `archived ${result.archived}`,
      result.created.length && `added ${result.created.length}`,
      plan.renames.length && `renamed ${plan.renames.length}`,
    ].filter(Boolean);
    const lines = [`✨ ${describePick(pick, GARDEN_PARTS) ? "Did just what you picked" : "Organized by life area"}: ${parts.join(", ") || "small tidy-ups"}. Who can see what didn't change.`];
    lines.push(...this.errorLines(result.errors));
    return lines.join("\n").slice(0, 1990);
  }

  private errorLines(errors: string[]): string[] {
    if (!errors.length) return [];
    return [
      `⚠️ ${errors.length} step${errors.length === 1 ? "" : "s"} didn't work (the bot may need the Manage Channels, Manage Roles and Pin Messages permissions):`,
      ...errors.slice(0, 5).map((e) => `• ${e}`),
    ];
  }

  /** Remember where everything went, so filing prefers the right channel. */
  private recordLayout(guild: Guild, plan: GardenPlan, archive: boolean, result: ApplyResult): void {
    const archived = new Map(plan.archives.map((a) => [a.channelId, a.section]));
    const areaFor = (section: string, coll: string | null) => (section.startsWith("private:") ? areaOfCollection(coll) : section.startsWith("extra:") ? null : section);
    for (const p of plan.placements) {
      const section = archived.has(p.channelId) ? (archive ? "archive" : archived.get(p.channelId)!) : p.section;
      this.store.setChannelPlace(p.channelId, areaFor(section, p.collection), p.ownerId);
      if (p.collection) this.store.setChannelCollection(p.channelId, p.collection);
    }
    for (const r of plan.renames) this.store.upsertChannel(r.channelId, guild.id, r.to, defaultModeFor(r.to));
    for (const c of result.created) {
      this.store.upsertChannel(c.id, guild.id, c.name, c.mode);
      this.store.setChannelMode(c.id, c.mode);
      this.store.setChannelCollection(c.id, c.collection);
      this.store.setChannelPlace(c.id, areaFor(c.section, c.collection), c.section.startsWith("private:") ? c.section.slice(8) : null);
    }
  }

  private async undoLayout(guild: Guild): Promise<string> {
    const snap = this.store.latestSnapshot(guild.id);
    if (!snap) return "Nothing to undo.";
    const used = this.store.messageCountsSince(guild.id, 0);
    const errors = await undoGarden(guild, JSON.parse(snap.data) as Snapshot, (id) => !used.get(id));
    this.store.deleteSnapshot(snap.id);
    await guild.channels.fetch();
    for (const c of this.store.channels(guild.id)) {
      const live = guild.channels.cache.get(c.id);
      if (live) this.store.upsertChannel(c.id, guild.id, live.name, c.mode);
      this.store.setChannelPlace(c.id, areaOfCollection(c.collection), null);
    }
    const when = new Date(snap.at).toISOString().slice(0, 10);
    return `↩️ Put the server back the way it was on ${when}.${errors.length ? `\n⚠️ Some steps didn't work:\n${errors.slice(0, 5).map((e) => `• ${e}`).join("\n")}` : ""}`;
  }

  // ───────────────────────── optimizer ─────────────────────────

  /** Plan a redesign around the channels someone uses most (or everyone, or everyone when they've barely posted). */
  private async makeOptimizePlan(guild: Guild, userId: string, want: "me" | "everyone"): Promise<{ plan: OptimizePlan; members: Member[]; names: Map<string, string> }> {
    const { channels, categories, members, guesses } = await this.readForPlan(guild);
    const since = Date.now() - WINDOW_DAYS * DAY;
    const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
    let basis: "you" | "everyone" = want === "me" ? "you" : "everyone";
    let counts = basis === "you" ? this.store.authorMessageCountsSince(guild.id, userId, since) : new Map<string, number>();
    if (basis === "everyone" || sum(counts) < 20) {
      basis = "everyone";
      counts = this.store.messageCountsSince(guild.id, since);
    }
    const topics = new Map<string, string | null>();
    for (const c of channels) {
      const live = guild.channels.cache.get(c.id);
      topics.set(c.id, live && "topic" in live ? ((live.topic as string | null) ?? null) : null);
    }
    const plan = planOptimize({ channels, categories, members, topics, counts, basis, garden: { quietDays: this.config.quietDays, guesses } });
    return { plan, members, names: new Map(channels.map((c) => [c.id, c.name])) };
  }

  private async optimizePreview(
    guild: Guild,
    userId: string,
    want: "me" | "everyone",
    pick: Pick = allPick(),
  ): Promise<{ content: string; components: ActionRowBuilder<MessageActionRowComponentBuilder>[] }> {
    const { plan: whole, members, names } = await this.makeOptimizePlan(guild, userId, want);
    const plan = filterOptimize(whole, pick, members);
    const only = describePick(pick, OPTIMIZE_PARTS);
    const [p, a] = encodePick(pick);
    const row = new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`opt:apply:${want}:${p}:${a}`)
        .setLabel(only ? "Do just this" : "Redesign it")
        .setEmoji("🚀")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(optimizeIsEmpty(plan)),
      new ButtonBuilder().setCustomId("opt:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    );
    const extra = only ? `🎯 ${only}` : "🎯 Want only part of this? Pick what to change and which areas below.";
    return { content: renderOptimize(plan, members, names, extra), components: [...this.pickMenus("o", want, pick, OPTIMIZE_PARTS), row] };
  }

  private async onOptimizeButton(i: ButtonInteraction, action: string, want: "me" | "everyone", pick: Pick): Promise<void> {
    if (!i.guild) return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
      return void i.reply({ content: "Only someone who can manage channels can do that.", ephemeral: true });
    }
    if (action === "cancel") return void i.update({ content: "No changes made.", components: [] });
    if (action !== "apply" && action !== "keep") return;
    if (this.reorganizing.has(i.guild.id)) return void i.reply({ content: "I'm already reorganizing this server. Give me a minute.", ephemeral: true });
    this.reorganizing.add(i.guild.id);
    let summary: string;
    try {
      await i.update({ content: "🔨 Redesigning the server… this takes a minute or two.", components: [] });
      summary = await this.optimize(i.guild, i.user.id, want, pick);
    } finally {
      this.reorganizing.delete(i.guild.id);
    }
    await i.editReply({ content: summary.split("\n")[0]! });
    const undo = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("garden:undo").setLabel("Undo").setEmoji("↩️").setStyle(ButtonStyle.Secondary),
    );
    const here = i.channel?.isSendable() ? i.channel : null;
    await here?.send({ content: summary, components: [undo], allowedMentions: { parse: [] } });
  }

  /** Carry out the redesign: the gardener's moves, then topics, intros for new channels, and the server guide. */
  private async optimize(guild: Guild, userId: string, want: "me" | "everyone", pick: Pick): Promise<string> {
    const { plan: whole, members } = await this.makeOptimizePlan(guild, userId, want);
    const plan = filterOptimize(whole, pick, members);
    const archive = true; // the pick already left out archiving if it wasn't wanted
    await guild.channels.fetch();
    const snap: Snapshot = takeSnapshot(guild);
    const snapId = this.store.saveSnapshot(guild.id, JSON.stringify(snap));
    let result: ApplyResult;
    let topics = 0;
    try {
      result = await applyGarden(guild, plan.garden, members, { archive, rank: channelRank(plan) }, snap);
      this.recordLayout(guild, plan.garden, archive, result);
      this.store.updateSnapshot(snapId, JSON.stringify(snap));

      for (const t of plan.topics) {
        const ch = guild.channels.cache.get(t.channelId);
        if (!ch || !("setTopic" in ch)) continue;
        try {
          await (ch as unknown as { setTopic(topic: string, reason?: string): Promise<unknown> }).setTopic(t.topic, "Dodo optimizer");
          topics++;
        } catch (err) {
          result.errors.push(`topic for #${t.name}: ${(err as Error).message}`);
        }
      }
      for (const c of result.created) {
        if (c.name === GUIDE_CHANNEL) continue;
        const ch = guild.channels.cache.get(c.id);
        const topic = plan.garden.creates.find((x) => x.name === c.name)?.topic ?? "";
        if (!ch?.isSendable()) continue;
        try {
          const msg = await ch.send({ content: channelIntro(c.name, c.collection, topic), allowedMentions: { parse: [] } });
          snap.posts!.push({ channelId: ch.id, messageId: msg.id });
          await msg.pin("Dodo optimizer").catch(() => undefined);
        } catch (err) {
          result.errors.push(`intro in #${c.name}: ${(err as Error).message}`);
        }
      }
      if (plan.guide) await this.refreshGuide(guild, snap).catch((err) => result.errors.push(`server guide: ${(err as Error).message}`));
    } finally {
      this.store.updateSnapshot(snapId, JSON.stringify(snap));
    }

    const parts = [
      result.moved && `moved ${result.moved}`,
      result.archived && `archived ${result.archived}`,
      result.created.length && `added ${result.created.length}`,
      plan.garden.renames.length && `renamed ${plan.garden.renames.length}`,
      topics && `wrote ${topics} topic${topics === 1 ? "" : "s"}`,
    ].filter(Boolean);
    const top = plan.ranking.filter((r) => !r.section.startsWith("private:")).slice(0, 3);
    const guide = this.guideChannel(guild);
    const lines = [
      `🚀 Redesigned around what you use: ${parts.join(", ") || "small tidy-ups"}. Who can see what didn't change.`,
      top.length ? `Busiest areas are now at the top. ${guide ? `The map is pinned in <#${guide.id}>.` : ""}` : "",
      ...this.errorLines(result.errors),
    ].filter(Boolean);
    return lines.join("\n").slice(0, 1990);
  }

  // ───────────────────────── feature kits (/build) ─────────────────────────

  private async makeKitPlan(guild: Guild, userId: string, key: string) {
    const k = kitOf(key);
    if (!k) return null;
    await guild.channels.fetch();
    const modes = new Map(this.store.channels(guild.id).map((c) => [c.id, c.mode]));
    const { channels, categories, members } = await readServer(guild, modes);
    // The person building their own journal counts even if they're the only one here.
    const all = members.some((m) => m.id === userId) ? members : [...members, { id: userId, name: guild.members.cache.get(userId)?.displayName ?? "me" }];
    return { plan: planKit(k, channels, categories.map((c) => c.name), all, userId), members: all };
  }

  private async kitPreview(guild: Guild, userId: string, key: string): Promise<{ content: string; components: ActionRowBuilder<ButtonBuilder>[] }> {
    const made = await this.makeKitPlan(guild, userId, key);
    if (!made) return { content: "I don't know that one. Pick from the list in `/server build`.", components: [] };
    const { plan, members } = made;
    if (!plan.garden.creates.length) return { content: renderKit(plan, members), components: [] };
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`kit:apply:${key}`).setLabel("Build it").setEmoji("🧱").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("kit:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    );
    return { content: renderKit(plan, members), components: [row] };
  }

  private async onKitButton(i: ButtonInteraction, action: string, key: string): Promise<void> {
    if (!i.guild) return;
    if (!i.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
      return void i.reply({ content: "Only someone who can manage channels can do that.", ephemeral: true });
    }
    if (action === "cancel") return void i.update({ content: "No changes made.", components: [] });
    if (action !== "apply") return;
    if (this.reorganizing.has(i.guild.id)) return void i.reply({ content: "I'm already changing this server. Give me a minute.", ephemeral: true });
    this.reorganizing.add(i.guild.id);
    let summary: string;
    try {
      await i.update({ content: "🧱 Building…", components: [] });
      summary = await this.buildKit(i.guild, i.user.id, key);
    } finally {
      this.reorganizing.delete(i.guild.id);
    }
    await i.editReply({ content: summary.split("\n")[0]! });
    const undo = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("garden:undo").setLabel("Undo").setEmoji("↩️").setStyle(ButtonStyle.Secondary),
    );
    const here = i.channel?.isSendable() ? i.channel : null;
    await here?.send({ content: summary, components: [undo], allowedMentions: { parse: [] } });
  }

  /** Make one kit's channels (and category), with intros, remembering the old layout so it can be undone. */
  private async buildKit(guild: Guild, userId: string, key: string): Promise<string> {
    const made = await this.makeKitPlan(guild, userId, key);
    if (!made || !made.plan.garden.creates.length) return "✅ Nothing to build. You already have all of it.";
    const { plan, members } = made;
    const snap: Snapshot = takeSnapshot(guild);
    const snapId = this.store.saveSnapshot(guild.id, JSON.stringify(snap));
    let result: ApplyResult;
    try {
      result = await applyGarden(guild, plan.garden, members, { archive: false }, snap);
      this.recordLayout(guild, plan.garden, false, result);
      for (const c of result.created) {
        const ch = guild.channels.cache.get(c.id);
        if (!ch?.isSendable()) continue;
        if (c.name === GUIDE_CHANNEL) continue;
        const topic = plan.garden.creates.find((x) => x.name === c.name)?.topic ?? "";
        try {
          const msg = await ch.send({ content: channelIntro(c.name, c.collection, topic), allowedMentions: { parse: [] } });
          snap.posts!.push({ channelId: ch.id, messageId: msg.id });
          await msg.pin("Dodo kit").catch(() => undefined);
        } catch (err) {
          result.errors.push(`intro in #${c.name}: ${(err as Error).message}`);
        }
      }
      if (this.guideChannel(guild)) await this.refreshGuide(guild, snap).catch((err) => result.errors.push(`server guide: ${(err as Error).message}`));
    } finally {
      this.store.updateSnapshot(snapId, JSON.stringify(snap));
    }
    const links = result.created.map((c) => `<#${c.id}>`).join(", ");
    return [`${plan.kit.emoji} Built **${plan.kit.label}**: ${links || "nothing new"}. Nothing else changed.`, ...this.errorLines(result.errors)].join("\n").slice(0, 1990);
  }

  private guideChannel(guild: Guild) {
    return guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === GUIDE_CHANNEL) ?? null;
  }

  /** Write (or update) the pinned server map in #server-guide. Public sections only. */
  private async refreshGuide(guild: Guild, snap?: Snapshot): Promise<void> {
    const guideCh = this.guideChannel(guild);
    if (!guideCh || guideCh.type !== ChannelType.GuildText) return;
    const everyone = guild.roles.everyone;
    const isPublic = (c: GuildBasedChannel) => c.permissionsFor(everyone)?.has(PermissionFlagsBits.ViewChannel) !== false;
    const cats = [...guild.channels.cache.filter((c) => c.type === ChannelType.GuildCategory).values()].sort((a, b) => a.position - b.position);
    const sections: GuideSection[] = [];
    for (const cat of cats) {
      if (!isPublic(cat)) continue;
      if (cat.name === ARCHIVE) {
        sections.push({ name: cat.name, blurb: null, channels: [], archive: true });
        continue;
      }
      const kids = [...guild.channels.cache.filter((c) => c.parentId === cat.id && c.id !== guideCh.id && isPublic(c)).values()]
        .filter((c) => c.type === ChannelType.GuildText || c.type === ChannelType.GuildAnnouncement || c.type === ChannelType.GuildForum)
        .sort((a, b) => ("position" in a ? a.position : 0) - ("position" in b ? b.position : 0));
      sections.push({ name: cat.name, blurb: sectionBlurb(cat.name), channels: kids.map((c) => ({ id: c.id, topic: "topic" in c ? ((c.topic as string | null) ?? null) : null })) });
    }
    const content = renderGuide(sections);
    const key = `guide:${guild.id}`;
    const known = this.store.getState(key);
    if (known) {
      const old = await guideCh.messages.fetch(known).catch(() => null);
      if (old) {
        await old.edit({ content, allowedMentions: { parse: [] } });
        return;
      }
    }
    const msg = await guideCh.send({ content, allowedMentions: { parse: [] } });
    this.store.setState(key, msg.id);
    snap?.posts?.push({ channelId: guideCh.id, messageId: msg.id });
    await msg.pin("Dodo server guide").catch(() => undefined);
  }

  /** On the 1st of each month: if the gardener has ideas, say so (the preview is one tap away). */
  private async gardenNudge(guild: Guild): Promise<void> {
    const { plan } = await this.makePlan(guild);
    if (planIsEmpty(plan)) return;
    const target = this.namedChannel(guild.id, "today", "ask");
    const ch = target ? this.client.channels.cache.get(target) : null;
    if (!ch?.isSendable()) return;
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("garden:show").setLabel("Show me").setEmoji("🌱").setStyle(ButtonStyle.Secondary),
    );
    await ch.send({ content: `🌱 **Monthly tidy-up.** I have ideas: ${planSummary(plan)}. Nothing changes until someone approves.`, components: [row] });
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

  /** A channel's name; threads and forum posts include their parent ("gifts › Mom"). */
  private channelName(id: string): string {
    const ch = this.client.channels.cache.get(id);
    if (!ch || !("name" in ch) || !ch.name) return "unknown";
    return ch.isThread() && ch.parent ? `${ch.parent.name} › ${ch.name}` : ch.name;
  }

  /** Where a collection lives. Prefers the author's own channel, then a shared one, and skips archived channels. */
  private homeChannel(guildId: string, coll: string, authorId?: string): string | null {
    const homes = this.store.channels(guildId).filter((c) => c.collection === coll && c.mode === "full");
    const pick = (list: typeof homes) =>
      list.find((c) => authorId && c.owner_id === authorId) ?? list.find((c) => !c.owner_id) ?? list[0];
    return (pick(homes.filter((c) => c.area !== "archive")) ?? pick(homes))?.id ?? null;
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

  // ───────────────────────── game time ─────────────────────────

  private onPresence(guildId: string, userId: string, activities: Parameters<typeof playingFrom>[0]): void {
    if (!this.games.isTracked(guildId, userId)) return;
    this.games.observe(guildId, userId, playingFrom(activities));
  }

  /** What tracked people are playing right now, after a restart or a new opt-in. */
  private resumeGames(guild: Guild, onlyUser?: string): void {
    if (!this.presenceOn) return;
    for (const p of this.games.players(guild.id)) {
      if (onlyUser && p.user_id !== onlyUser) continue;
      this.games.observe(guild.id, p.user_id, playingFrom(guild.presences.cache.get(p.user_id)?.activities ?? []));
    }
  }

  /** Every minute: confirm open sessions, send play-limit DMs, and the weekly summary on review day. */
  private async gameTick(): Promise<void> {
    if (!this.presenceOn) return;
    const now = Date.now();
    for (const guild of this.client.guilds.cache.values()) {
      this.resumeGames(guild);
      for (const o of this.games.openSessions()) {
        if (o.guild_id !== guild.id || o.warned) continue;
        const limit = this.games.player(guild.id, o.user_id)?.limit_min ?? 0;
        if (!limit || now - o.started_at < limit * 60_000) continue;
        this.games.markWarned(o);
        const member = guild.members.cache.get(o.user_id);
        await member?.send(`🎮 You've been playing **${o.game}** for ${duration(now - o.started_at)} (since ${whenLabel(o.started_at, this.config.timezone)}). Maybe a stretch and some water? 💧`).catch(() => {});
      }
      // The weekly game summary is part of the Sunday recap in #weekly-recap (weeklyRecap).
    }
  }

  /** Someone's recent game time, for answers only they will see. */
  private gameContext(guildId: string, userId: string): string {
    if (!this.games.isTracked(guildId, userId)) return "";
    const now = Date.now();
    const recent = this.games.sessions(guildId, userId, now - 30 * DAY, now);
    const playing = this.games.openSessions(guildId, userId).map((o) => `- Playing ${o.game} right now, since ${whenLabel(o.started_at, this.config.timezone)}`);
    if (!recent.length && !playing.length) return "";
    return [gameSummary(this.games.sessions(guildId, userId, now - 7 * DAY, now), this.config.timezone, "last 7 days"), "Sessions, last 30 days:", sessionLines(recent, this.config.timezone), ...playing]
      .filter(Boolean)
      .join("\n");
  }

  private async runGamesCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const sub = i.options.getSubcommand();
    const paused = this.presenceOn ? "" : "\n⚠️ It can't see games yet: the server owner needs to turn on **Presence Intent** (Discord Developer Portal → your app → Bot → Privileged Gateway Intents), then restart Dodo.";
    if (sub === "on") {
      this.games.setTracking(guild.id, i.user.id, true);
      this.resumeGames(guild, i.user.id);
      return void i.reply({
        content: `🎮 Game time is on. I'll note when Discord shows you playing and when you stop. \`/games week\` shows your hours; a summary comes by DM on review day. Only you see it.\nMake sure **Settings → Activity Privacy → Share your detected activities** is on in Discord.${paused}`,
        ephemeral: true,
      });
    }
    if (sub === "off") {
      this.games.setTracking(guild.id, i.user.id, false);
      return void i.reply({ content: "Game time is off. What's saved is kept; `/games forget` deletes it.", ephemeral: true });
    }
    if (sub === "forget") {
      this.games.forget(guild.id, i.user.id);
      return void i.reply({ content: "🧹 Deleted all your saved game time.", ephemeral: true });
    }
    if (sub === "limit") {
      const minutes = i.options.getInteger("minutes", true);
      this.games.setLimit(guild.id, i.user.id, minutes);
      return void i.reply({ content: minutes ? `⏱️ I'll DM you once you've played one game for ${duration(minutes * 60_000)}.${paused}` : "No more play-time DMs.", ephemeral: true });
    }
    const days = i.options.getInteger("days") ?? 7;
    const now = Date.now();
    const done = this.games.sessions(guild.id, i.user.id, now - days * DAY, now);
    const open = this.games.openSessions(guild.id, i.user.id).map((o) => ({ id: 0, guild_id: o.guild_id, user_id: o.user_id, game: o.game, started_at: o.started_at, ended_at: now }));
    const text = gameSummary([...done, ...open], this.config.timezone, days === 7 ? "last 7 days" : `last ${days} days`);
    const tracked = this.games.isTracked(guild.id, i.user.id);
    await i.reply({
      content: text
        ? `${text}${open.length ? `\n_Playing ${open.map((o) => o.game).join(", ")} right now._` : ""}`
        : tracked
          ? `No game time in the last ${days} days yet.${paused}`
          : "Game time is off for you. Turn it on with `/games on`.",
      ephemeral: true,
    });
  }

  // ───────────────────────── screen time ─────────────────────────

  private screenDeviceButtons(): ActionRowBuilder<ButtonBuilder>[] {
    return [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("st:dev:iphone").setLabel("iPhone").setEmoji("🍎").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("st:dev:android").setLabel("Android").setEmoji("🤖").setStyle(ButtonStyle.Primary),
      ),
    ];
  }

  private screenStep(device: Device, n: number) {
    const steps = screenGuide(device, this.config.eveningHour);
    const k = Math.min(Math.max(Number.isFinite(n) ? n : 0, 0), steps.length - 1);
    const step = steps[k]!;
    const row = new ActionRowBuilder<ButtonBuilder>();
    if (k > 0) row.addComponents(new ButtonBuilder().setCustomId(`st:step:${device}:${k - 1}`).setLabel("Back").setStyle(ButtonStyle.Secondary));
    row.addComponents(
      k < steps.length - 1
        ? new ButtonBuilder().setCustomId(`st:step:${device}:${k + 1}`).setLabel("Next").setStyle(ButtonStyle.Primary)
        : new ButtonBuilder().setCustomId("st:done").setLabel("Got it").setEmoji("✅").setStyle(ButtonStyle.Success),
    );
    return { content: `📱 **Step ${k + 1} of ${steps.length}: ${step.title}**\n\n${step.body}`, components: [row] };
  }

  private async onScreenButton(i: ButtonInteraction): Promise<void> {
    const [, action, a, b] = i.customId.split(":");
    const guild = i.guild ?? this.client.guilds.cache.find((g) => g.members.cache.has(i.user.id));
    if (action === "guide") return void i.reply({ content: "📱 Which phone do you have? I'll show you exactly where to tap.", components: this.screenDeviceButtons(), ephemeral: true });
    const device: Device = a === "android" ? "android" : "iphone";
    if (action === "dev") {
      if (guild) this.screen.setDevice(guild.id, i.user.id, device);
      return void i.update(this.screenStep(device, 0));
    }
    if (action === "step") return void i.update(this.screenStep(device, Number(b)));
    return void i.update({ content: `🎉 You're all set. Send me a screenshot any time (a DM works best); I'll remind you at ${this.config.eveningHour}:00.`, components: [] });
  }

  /** Read a Screen Time / Digital Wellbeing screenshot and log it. `fallbackDay` is the day of the reminder it answers. */
  private async takeScreenshot(m: Message, guild: Guild, fallbackDay?: string): Promise<void> {
    const raw = [...m.attachments.values()].map((a) => ({ name: a.name, url: a.url, type: a.contentType }));
    const parts = await imageParts(imageAttachments(JSON.stringify(raw)));
    if (!parts.length) return;
    const tz = this.config.timezone;
    const clock = localClock(tz);
    const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: tz }).format(new Date());
    const guideRow = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("st:guide").setLabel("Show me how").setEmoji("📱").setStyle(ButtonStyle.Secondary));
    const say = (content: string, withGuide = false) => m.reply({ content, components: withGuide ? [guideRow] : [], allowedMentions: { repliedUser: false, parse: [] } }).catch(() => null);
    let reading;
    try {
      reading = await readScreenshot(this.brain, parts, clock.date, weekday);
    } catch (err) {
      log("screen time read failed:", err);
      return void (await say(err instanceof QuotaError ? "😮‍💨 I'm out of free AI reads for today. Send the screenshot again tomorrow and I'll log it for the right day." : "I couldn't read that one. Try sending it again?"));
    }
    if (!reading.ok) return void (await say("🤔 That doesn't look like a Screen Time (iPhone) or Digital Wellbeing (Android) screen. Tap below and I'll show you which screen to grab.", true));
    if (reading.period !== "day") return void (await say("That's the **week** view. Tap **Day** at the top of the Screen Time screen, then send a new screenshot.", true));
    const day = dayFor(reading, clock.date, clock.hour, fallbackDay);
    this.screen.save(guild.id, m.author.id, day, reading);
    // Posted in a shared channel that the AI reads: also chart it there like any other number.
    const row = m.guild ? this.store.message(m.id) : null;
    if (row && this.store.channelMode(m.channelId) === "full") this.store.saveMetrics(row, [{ name: "screen time", value: Math.round((reading.totalMinutes / 60) * 10) / 10, unit: "hours" }]);
    const goal = this.screen.user(guild.id, m.author.id)?.goal_min ?? 0;
    await m.react("📱").catch(() => {});
    await say(`${readingLine(day, reading, goal)}\n_Saved. \`/screentime week\` shows your chart; it's on your \`/timeline\` and printout too._`);
  }

  /** The evening nudge, by DM, for everyone tracking screen time who hasn't sent today's yet. */
  private async screenPrompts(guild: Guild, day: string): Promise<void> {
    for (const u of this.screen.users(guild.id)) {
      if (this.screen.day(guild.id, u.user_id, day)) continue;
      const member = guild.members.cache.get(u.user_id);
      const path = u.device === "android" ? "Settings → Digital Wellbeing → Dashboard" : "Settings → Screen Time → See All App & Website Activity → Day";
      const sent = await member
        ?.send({
          content: `📱 **Screen time check.** Reply to this with a screenshot of today's numbers.\n_${path}_`,
          components: [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("st:guide").setLabel("Show me how").setEmoji("📱").setStyle(ButtonStyle.Secondary))],
        })
        .catch(() => null);
      if (sent) this.store.setState(`stprompt:${sent.id}`, day);
    }
  }

  // ───────── /macro: a day's food, read from your own posts ─────────

  private async runMacroCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const asked = i.options.getString("day");
    const day = resolveMacroDay(asked, this.today());
    if (!day) {
      return void i.reply({ content: "Give me a day like `12.19`, `12/19/2026`, `today` or `yesterday`. A date without a year means the most recent one: this year's, unless it hasn't happened yet.", ephemeral: true });
    }
    const share = i.options.getBoolean("share") ?? false;
    await i.deferReply({ ephemeral: !share });
    let read: MacroDay | null;
    try {
      read = await this.macroDay(guild, i.user.id, day, false);
    } catch (e) {
      console.error("macro:", e);
      return void i.editReply(`I couldn't read your food for ${dayTitle(day)} just now (the AI may be out of quota for today). Try again in a bit.`);
    }
    if (!read) {
      return void i.editReply(
        `🍽️ No food posts found for **${dayTitle(day)}**.\nPost them in any channel I read, starting with the date, like:\n> 12.19 food 10am 2 slices bacon, 1 delmonico 0.75lb steak, 950cal 80g protein\nNumbers are optional: photos of the package work too, and I'll estimate the rest.`,
      );
    }
    const usual = usualOf(day, dayTotalsOf(read), this.macros.totals(guild.id, i.user.id, macroAddDays(day, -28), macroAddDays(day, -1)));
    await i.editReply(macroText(read, usual, this.latestWeight(guild.id, i.user.id, day)));
    // Fill in the days before, quietly, so "vs your usual" has something to compare with next time.
    void this.warmMacros(guild, i.user.id, day);
  }

  private latestWeight(guildId: string, userId: string, day: string): { lb: number; day: string } | null {
    const logs = new CheckinStore(this.store.db).logs(guildId, userId, "weight", macroAddDays(day, -14)).filter((l) => l.day <= day && l.value);
    const last = logs.sort((a, b) => (a.day < b.day ? -1 : 1)).pop();
    return last && last.value ? { lb: last.value, day: last.day } : null;
  }

  /** One day's food: kept if your posts haven't changed, otherwise read again. Null if you posted no food that day. */
  private async macroDay(guild: Guild, userId: string, day: string, background: boolean): Promise<MacroDay | null> {
    const start = Date.parse(`${day}T00:00:00Z`);
    const msgs = this.macros.messages(guild.id, userId, start - 2 * 86_400_000, start + 6 * 86_400_000);
    const posts = foodPostsFor(msgs, day, this.config.timezone, (m) => imageAttachments(m.attachments).length);
    if (posts.length === 0) return null;
    const sig = postsSig(posts);
    const kept = this.macros.get(guild.id, userId, day, sig);
    if (kept) return kept;
    const photos = new Map<string, AiPart[]>();
    for (const p of posts.filter((x) => x.photos > 0)) {
      // Discord photo links expire, so ask for the message again to get fresh ones; fall back to the saved links.
      let atts = imageAttachments(msgs.find((m) => m.id === p.id)?.attachments ?? "[]");
      try {
        const ch = guild.channels.cache.get(p.channelId);
        if (ch && ch.isTextBased()) {
          const fresh = await ch.messages.fetch(p.id);
          atts = imageAttachments(JSON.stringify([...fresh.attachments.values()].map((a) => ({ name: a.name, url: a.url, type: a.contentType }))));
        }
      } catch {
        // deleted or no access: use what was saved
      }
      photos.set(p.id, await imageParts(atts));
    }
    const read = await readFood(this.brain, posts, photos, day, background);
    this.macros.save(guild.id, userId, read, sig);
    return read;
  }

  private async warmMacros(guild: Guild, userId: string, day: string): Promise<void> {
    const key = `${guild.id}:${userId}`;
    if (this.macroWarming.has(key)) return;
    this.macroWarming.add(key);
    try {
      let read = 0;
      for (let k = 1; k <= 21 && read < 6; k++) {
        if (this.brain.remaining("fast") <= this.config.dailyReserve) break;
        const d = macroAddDays(day, -k);
        if (this.macros.has(guild.id, userId, d)) continue;
        if (await this.macroDay(guild, userId, d, true).catch(() => null)) read++;
      }
    } finally {
      this.macroWarming.delete(key);
    }
  }

  private async runScreenCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const sub = i.options.getSubcommand();
    if (sub === "on") {
      this.screen.setTracking(guild.id, i.user.id, true);
      return void i.reply({
        content: `📱 **Screen time is on.** Phones don't let apps read it directly, so once a day you send me a screenshot and I do the rest: total, top apps, a chart, and it shows up on your \`/timeline\`.\nEvery evening at ${this.config.eveningHour}:00 I'll DM you a reminder. Only you see your numbers.\n\n**Which phone do you have?** I'll walk you through it.`,
        components: this.screenDeviceButtons(),
        ephemeral: true,
      });
    }
    if (sub === "guide") return void i.reply({ content: "📱 Which phone do you have? I'll show you exactly where to tap.", components: this.screenDeviceButtons(), ephemeral: true });
    if (sub === "off") {
      this.screen.setTracking(guild.id, i.user.id, false);
      return void i.reply({ content: "Screen time reminders are off. What's saved is kept; `/screentime forget` deletes it.", ephemeral: true });
    }
    if (sub === "forget") {
      this.screen.forget(guild.id, i.user.id);
      return void i.reply({ content: "🧹 Deleted all your saved screen time.", ephemeral: true });
    }
    if (sub === "goal") {
      const minutes = i.options.getInteger("hours", true) * 60 + (i.options.getInteger("minutes") ?? 0);
      this.screen.setGoal(guild.id, i.user.id, minutes);
      return void i.reply({ content: minutes ? `🎯 Goal set: ${duration(minutes * 60_000)} a day. It shows as a line on your chart.` : "Goal cleared.", ephemeral: true });
    }
    const days = i.options.getInteger("days") ?? 7;
    const today = this.today();
    const from = addDays(today, -(days - 1));
    const logged = this.screen.days(guild.id, i.user.id, from, today);
    if (!logged.length) {
      return void i.reply({
        content: this.screen.isOn(guild.id, i.user.id)
          ? `No screen time logged in the last ${days} days yet. DM me a screenshot of your Screen Time screen.`
          : "Screen time is off for you. Start with `/screentime on`; it walks you through it.",
        components: this.screenDeviceButtons(),
        ephemeral: true,
      });
    }
    const goal = this.screen.user(guild.id, i.user.id)?.goal_min ?? 0;
    const previous = this.screen.days(guild.id, i.user.id, addDays(from, -days), addDays(from, -1));
    const text = screenSummary(logged, this.screen.apps(guild.id, i.user.id, from, today), days === 7 ? "last 7 days" : `last ${days} days`, previous, goal);
    const byDay = new Map(logged.map((d) => [d.day, d.total_min]));
    const span = Math.min(days, 31);
    const bars = Array.from({ length: span }, (_, k) => addDays(today, k - span + 1)).map((d) => ({ label: span <= 10 ? dayLabel(d).split(",")[0]! : d.slice(8), value: byDay.get(d) ?? 0 }));
    const png = barChartPng(bars, `Screen time, last ${span} days`, { goal: goal || undefined });
    await i.reply({ content: text.slice(0, 1990), files: [new AttachmentBuilder(png, { name: "screen-time.png" })], ephemeral: true });
  }

  // ───────────────────────── timeline + printout ─────────────────────────

  private async calendarEvents(guildId: string, userId: string, from: number, to: number) {
    const id = this.calendar ? this.store.calendarFor(guildId, userId) : null;
    if (!id || !this.calendar) return [];
    try {
      return await this.calendar.events(id, from, to);
    } catch (err) {
      log("calendar read failed:", (err as Error).message);
      return [];
    }
  }

  /** One person's day as a message, with a button for the printable page. */
  private async timelineView(guild: Guild, userId: string, day: string) {
    const { data, bounds } = await this.dayData(guild, userId, day);
    const events = buildTimeline(data, bounds);
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`print:make:${day}`).setLabel("Printable page").setEmoji("🖨️").setStyle(ButtonStyle.Secondary),
    );
    return { content: timelineText(day, events, dayTotals(data, events), this.config.timezone), components: [row] };
  }

  /** Who gets a printout by DM every day, and when. */
  private printAuto(guildId: string): Record<string, string> {
    return JSON.parse(this.store.getState(`print-auto:${guildId}`) ?? "{}") as Record<string, string>;
  }

  private setPrintAuto(guildId: string, userId: string, every: "evening" | "morning" | null): void {
    const map = this.printAuto(guildId);
    if (every) map[userId] = every;
    else delete map[userId];
    this.store.setState(`print-auto:${guildId}`, JSON.stringify(map));
  }

  /** Everything one person did on one day, from what Dodo already keeps. No AI. */
  private async dayData(guild: Guild, userId: string, day: string, withCalendar = true): Promise<{ data: DayData; bounds: { from: number; to: number } }> {
    const bounds = dayBounds(day, this.config.timezone);
    const now = Date.now();
    const games = this.games.sessions(guild.id, userId, bounds.from, bounds.to).map((g) => ({ game: g.game, started_at: g.started_at, ended_at: g.ended_at }));
    if (now >= bounds.from && now < bounds.to) {
      for (const o of this.games.openSessions(guild.id, userId)) games.push({ game: o.game, started_at: o.started_at, ended_at: now });
    }
    const logs = this.store.lifeLogsOn(guild.id, userId, day);
    const habits = logs.flatMap((l) => {
      const s = system(l.system_id);
      return s ? [{ name: s.name, emoji: s.emoji, at: l.at, result: l.result }] : [];
    });
    // Habits on that day's check-ins that weren't ticked or skipped.
    const listed = new Set<string>();
    for (const slot of ["morning", "evening"]) {
      const at = this.store.getState(`digest-for:${guild.id}:${userId}:${day}:${slot}`);
      const rec = at ? (JSON.parse(this.store.getState(`digest:${at.split(":")[1]}`) ?? "null") as DigestRecord | null) : null;
      for (const id of [...(rec?.habits ?? []), ...(rec?.due ?? [])]) listed.add(id);
    }
    const handled = new Set(logs.map((l) => l.system_id));
    const openHabits = [...listed].filter((id) => !handled.has(id)).flatMap((id) => {
      const s = system(id);
      return s ? [{ name: s.name, emoji: s.emoji }] : [];
    });
    const saves = this.store.entriesByAuthor(guild.id, userId, bounds.from, bounds.to).map((e) => ({
      title: e.title,
      collection: collection(e.collection)?.label ?? e.collection,
      emoji: collection(e.collection)?.emoji ?? "",
      at: e.created_at,
    }));
    const reminders = this.store.remindersFor(guild.id, userId, bounds.from, bounds.to).map((r) => ({ text: r.text, due_at: r.due_at, done: r.status === "done" }));
    const calendar = withCalendar ? await this.calendarEvents(guild.id, userId, bounds.from, bounds.to) : [];
    const sd = this.screen.day(guild.id, userId, day);
    const screen = sd ? { total_min: sd.total_min, pickups: sd.pickups, apps: this.screen.apps(guild.id, userId, day, day).map((a) => ({ app: a.app, minutes: a.minutes })) } : null;
    return { data: { day, games, habits, openHabits, saves, reminders, calendar, screen }, bounds };
  }

  private async weekTotals(guild: Guild, userId: string, lastDay: string): Promise<{ day: string; totals: DayTotals }[]> {
    const out = [];
    for (let k = 6; k >= 0; k--) {
      const day = addDays(lastDay, -k);
      const { data, bounds } = await this.dayData(guild, userId, day, false);
      out.push({ day, totals: dayTotals(data, buildTimeline(data, bounds)) });
    }
    return out;
  }

  /** Wikipedia's daily feed, fetched once a day and kept. */
  private async worldFeed(day: string): Promise<WorldFeed> {
    const key = `world:${day}`;
    const cached = this.store.getState(key);
    if (cached) return JSON.parse(cached) as WorldFeed;
    const feed = await fetchWorld(day);
    if (feed.news.length || feed.onThisDay.length) this.store.setState(key, JSON.stringify(feed));
    return feed;
  }

  /** One printout at a time: drawing pages is the heaviest thing Dodo does on a small server. */
  private printChain: Promise<unknown> = Promise.resolve();

  private printout(guild: Guild, userId: string, day: string, morning: boolean): Promise<{ file: AttachmentBuilder; pages: number }> {
    const job = this.printChain.then(() => this.makePrintout(guild, userId, day, morning));
    this.printChain = job.catch(() => {});
    return job;
  }

  private async makePrintout(guild: Guild, userId: string, day: string, morning: boolean): Promise<{ file: AttachmentBuilder; pages: number }> {
    const tz = this.config.timezone;
    const next = addDays(day, 1);
    const { data, bounds } = await this.dayData(guild, userId, day);
    const events = buildTimeline(data, bounds);
    const nb = dayBounds(next, tz);
    const coming: { at: number | null; text: string }[] = [
      ...upcomingBirthdays(this.store.birthdays(guild.id), next, 0).map(({ b }) => ({ at: null, text: `${b.name}'s birthday` })),
      ...(await this.calendarEvents(guild.id, userId, nb.from, nb.to)).map((c) => ({ at: c.allDay ? null : c.start, text: c.summary || "Busy" })),
      ...this.store.remindersFor(guild.id, userId, nb.from, nb.to).filter((r) => r.status === "pending").map((r) => ({ at: r.due_at, text: r.text })),
    ].sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
    const u = this.store.lifeUser(guild.id, userId);
    const habits: string[] = [];
    if (u) {
      const states = this.store.lifeStates(guild.id, userId);
      for (const slot of ["morning", "evening"] as const) habits.push(...digestFor(slot, states, next, u.start_day, 0).habits.map((h) => h.name));
    }
    const sunday = weekdayOf(this.today()) === 0 || weekdayOf(day) === 0;
    const rawWords = [...data.games.map((g) => g.game), ...(data.screen?.apps.map((a) => a.app) ?? []), ...data.habits.map((h) => h.name), ...data.saves.map((s) => s.title)];
    const input: PrintInput = {
      name: guild.members.cache.get(userId)?.displayName ?? "you",
      day,
      edition: sunday ? "sunday" : morning ? "morning" : "evening",
      timeZone: tz,
      events,
      totals: dayTotals(data, events),
      topApps: data.screen?.apps ?? [],
      coming,
      comingLabel: next === this.today() ? "Today" : "Tomorrow",
      habits,
      world: await this.worldFeed(this.today()),
      puzzles: dailyPuzzles(`${day}:${userId}`, `${addDays(day, -1)}:${userId}`, weekdayOf(day), rawWords),
      ...(sunday ? { week: await this.weekTotals(guild, userId, day), bonus: makeSudoku(`bonus:${day}:${userId}`, "tricky") } : {}),
      extras: this.printExtras(guild, userId, day),
    };
    const { pdf, pages } = await printPdf(input);
    return { file: new AttachmentBuilder(pdf, { name: `dodo-daily-${day}.pdf` }), pages };
  }

  private async onPrintButton(i: ButtonInteraction, day: string): Promise<void> {
    const guild = i.guild ?? this.client.guilds.cache.find((g) => g.members.cache.has(i.user.id));
    if (!guild || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return void i.reply({ content: "That button has expired. Try `/printout`.", ephemeral: true });
    await i.deferReply({ ephemeral: true });
    const { file, pages } = await this.printout(guild, i.user.id, day, false);
    await i.editReply({ content: printNote(pages), files: [file] });
  }

  /** Daily printouts by DM for people who asked for them with /printout every_day. */
  private async autoPrintouts(guild: Guild, slot: Slot, today: string): Promise<void> {
    const map = JSON.parse(this.store.getState(`print-auto:${guild.id}`) ?? "{}") as Record<string, string>;
    for (const [userId, when] of Object.entries(map)) {
      if (when !== slot) continue;
      const member = guild.members.cache.get(userId);
      if (!member) continue;
      if (this.paper.edition(guild.id, userId) === "daily") {
        await this.deliverPaper(guild, member, { kind: slot === "morning" ? "morning" : "evening" }).catch((e) => log("paper error", e));
        continue;
      }
      const day = slot === "morning" ? addDays(today, -1) : today;
      const { file, pages } = await this.printout(guild, userId, day, slot === "morning");
      await this.deliverPrintout(guild, member, file, pages);
    }
  }

  /** Everyone who has something for the weekly recap: habits, check-ins, screen time or game time. */
  private recapPeople(guild: Guild): string[] {
    return [
      ...new Set([
        ...this.store.lifeUsers(guild.id).map((u) => u.user_id),
        ...this.screen.users(guild.id).map((u) => u.user_id),
        ...this.games.players(guild.id).map((p) => p.user_id),
        ...this.routines.users(guild.id),
      ]),
    ].filter((id) => guild.members.cache.has(id));
  }

  /**
   * Where recaps go: the channel picked with `/recap channel`, a #weekly-recap that exists, or a new #weekly-recap
   * next to #weekly-review (or #today). A new one is hidden from everyone except the people it's for.
   */
  private async recapChannel(guild: Guild, people: string[]): Promise<TextChannel | null> {
    const key = `recap-chan:${guild.id}`;
    const saved = this.store.getState(key);
    const known = saved ? guild.channels.cache.get(saved) : undefined;
    if (known?.type === ChannelType.GuildText) return known;
    const byName = guild.channels.cache.find((c): c is TextChannel => c.type === ChannelType.GuildText && c.name === RECAP_CHANNEL);
    if (byName) {
      this.store.setState(key, byName.id);
      return byName;
    }
    const me = guild.members.me;
    if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) return null;
    const near = this.namedChannel(guild.id, "weekly-review", "today");
    const parent = near ? (guild.channels.cache.get(near) as TextChannel | undefined)?.parentId : null;
    const ch = await guild.channels.create({
      name: RECAP_CHANNEL,
      type: ChannelType.GuildText,
      parent: parent ?? undefined,
      topic: "📆 Every Sunday: your week in numbers. Weight and other trends, habits, screen time, games, what went well and what slipped.",
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks] },
        ...people.map((id) => ({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory] })),
      ],
      reason: "Dodo: weekly recap",
    });
    // Dodo posts here but doesn't read it back into search: it's numbers about people.
    this.store.upsertChannel(ch.id, guild.id, ch.name, "off");
    this.store.setChannelMode(ch.id, "off");
    this.store.setState(key, ch.id);
    log(`Made #${ch.name} for weekly recaps in ${guild.name}`);
    return ch;
  }

  /** Make sure someone who gets a recap can open the channel (only on a channel Dodo made, so yours stay as you set them). */
  private async letIntoRecap(ch: TextChannel, userId: string): Promise<void> {
    if (ch.name !== RECAP_CHANNEL || ch.permissionsFor(userId)?.has(PermissionFlagsBits.ViewChannel)) return;
    await ch.permissionOverwrites.edit(userId, { ViewChannel: true, ReadMessageHistory: true }, { reason: "Dodo: weekly recap" }).catch(() => {});
  }

  /**
   * One person's recap post. Screen time, game time and check-ins kept in DMs are only shown when they're the only
   * person who can see the channel, or they said yes with `/recap share`.
   */
  private async recapFor(guild: Guild, userId: string, ch: TextChannel): Promise<{ content: string; files: AttachmentBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } | null> {
    const member = guild.members.cache.get(userId);
    if (!member) return null;
    const today = this.today();
    const { from, prevFrom, prevTo } = recapWindow(today);
    const others = this.humans(guild).filter((m) => m.id !== userId && ch.permissionsFor(m)?.has(PermissionFlagsBits.ViewChannel)).length;
    const shared = this.store.getState(`recap-share:${guild.id}:${userId}`);
    const full = others === 0 || shared === "1";
    const { weeks, hidden } = this.routines.recapWeeks(guild.id, userId, today, full);
    const lines = weeks.map(checkinLine);

    const habits = this.store.lifeUser(guild.id, userId)
      ? scorecard("Habits", this.store.lifeStates(guild.id, userId), this.store.lifeLogs(guild.id, userId, addDays(today, -30)), today).map((l) => l.replace(/^\*\*Habits\*\*: /, ""))
      : [];

    let screen = "";
    let games = "";
    const good: string[] = [];
    const slipped: string[] = [];
    const left: string[] = [];
    if (this.screen.user(guild.id, userId)) {
      const days = this.screen.days(guild.id, userId, from, today);
      const prev = this.screen.days(guild.id, userId, prevFrom, prevTo);
      const goal = this.screen.user(guild.id, userId)?.goal_min ?? 0;
      if (full) {
        screen = screenSummary(days, this.screen.apps(guild.id, userId, from, today), "this week", prev, goal);
        const c = screenCallouts(days, prev, goal);
        if (c.good) good.push(c.good);
        if (c.slipped) slipped.push(c.slipped);
      } else if (days.length) left.push("screen time");
    }
    if (this.games.isTracked(guild.id, userId)) {
      const now = Date.now();
      const sessions = this.games.sessions(guild.id, userId, now - 7 * DAY, now);
      if (full) games = gameSummary(sessions, this.config.timezone, "this week");
      else if (sessions.length) left.push("game time");
    }
    if (hidden) left.push(`${hidden} check-in${hidden === 1 ? "" : "s"} you keep in DMs`);

    const footer = left.length
      ? `Others can see this channel, so I left out your ${left.join(", ")}. \`/recap share on\` adds them here.`
      : "`/checkin history` charts any check-in. `/recap now` shows this any day.";
    const content = composeRecap({ name: member.displayName, from, today, checkins: lines, habits, screen, games, extraGood: good, extraSlipped: slipped, footer });
    if (!content) return null;

    // A line chart for each number check-in with at least two points this week (weight first), up to three.
    const files: AttachmentBuilder[] = [];
    for (const w of weeks.filter((x) => x.tr.kind === "number" || x.tr.kind === "scale").slice(0, 3)) {
      const pts = perDay(w.week).filter((l) => l.value !== null);
      if (pts.length < 2) continue;
      const unit = pts[pts.length - 1]!.unit || w.tr.unit;
      const png = chartPng([{ label: `${w.tr.name}${unit && unit !== "/10" ? ` (${unit})` : ""}`, points: pts.map((l) => ({ at: l.taken_at ?? l.logged_at, value: l.value! })) }], `${w.tr.name}, this week`, this.config.timezone);
      files.push(new AttachmentBuilder(png, { name: `${w.tr.id}-week.png` }));
    }
    if (full && screen) {
      const week = await this.weekTotals(guild, userId, today);
      const goal = this.screen.user(guild.id, userId)?.goal_min ?? 0;
      const bars = week.map((d) => ({ label: dayLabel(d.day).split(",")[0]!, value: d.totals.screenMin ?? 0, extra: (games && d.totals.gameMin) || undefined }));
      if (bars.some((b) => b.value || b.extra)) files.push(new AttachmentBuilder(barChartPng(bars, "Screen time this week", { goal: goal || undefined, legend: ["screen time", "games"] }), { name: "screen-week.png" }));
    }
    return { content, files, components: [] };
  }

  /** Sunday: everyone's week, one post each, in #weekly-recap. No AI, no streaks. */
  private async weeklyRecap(guild: Guild): Promise<void> {
    const people = this.recapPeople(guild);
    if (!people.length) return;
    const ch = await this.recapChannel(guild, people);
    if (!ch) return void log(`No #${RECAP_CHANNEL} in ${guild.name} (I need Manage Channels to make it)`);
    for (const userId of people) {
      await this.letIntoRecap(ch, userId);
      const post = await this.recapFor(guild, userId, ch).catch((e: unknown) => (log("recap error", e), null));
      if (post) await ch.send({ ...post, content: `<@${userId}>\n${post.content}`.slice(0, 2000), allowedMentions: { users: [userId] } }).catch((e) => log("recap send error", e));
    }
  }

  private async runRecapCommand(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild!;
    const sub = i.options.getSubcommand();
    if (sub === "channel") {
      const member = i.member as GuildMember;
      if (!member.permissions.has(PermissionFlagsBits.ManageChannels)) return void i.reply({ content: "Only people who can manage channels can move the recap.", ephemeral: true });
      const ch = i.options.getChannel("channel", true);
      this.store.setState(`recap-chan:${guild.id}`, ch.id);
      return void i.reply({ content: `📆 Weekly recaps will go in <#${ch.id}> every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][this.config.reviewDay]} at ${this.config.reviewHour}:00.`, ephemeral: true });
    }
    if (sub === "share") {
      const on = i.options.getString("include", true) === "on";
      this.store.setState(`recap-share:${guild.id}:${i.user.id}`, on ? "1" : "");
      return void i.reply({ content: on ? "📆 Your recap will include screen time, game time and check-ins you keep in DMs, even when others can see the channel." : "📆 Screen time, game time and DM-only check-ins stay out of your recap when others can see the channel.", ephemeral: true });
    }
    // now: post this week's recap for you, in the recap channel, right away.
    await i.deferReply({ ephemeral: true });
    const ch = await this.recapChannel(guild, [i.user.id]);
    if (!ch) return void i.editReply(`I couldn't find or make #${RECAP_CHANNEL} (I need Manage Channels).`);
    await this.letIntoRecap(ch, i.user.id);
    const post = await this.recapFor(guild, i.user.id, ch);
    if (!post) return void i.editReply("Nothing to recap yet. Turn on a check-in or a habit (`/guide`), log for a few days, and try again.");
    await ch.send({ ...post, content: `<@${i.user.id}>\n${post.content}`.slice(0, 2000), allowedMentions: { users: [i.user.id] } });
    return void i.editReply(`📆 Posted your recap in <#${ch.id}>.`);
  }

  // ───────────────────────── welcome, tour, help ─────────────────────────

  /** Text channel name → id, for linking channels in the guide. */
  private channelIds(guildId: string): ChannelIds {
    const ids: ChannelIds = new Map();
    const guild = this.client.guilds.cache.get(guildId);
    for (const c of guild?.channels.cache.values() ?? []) {
      if (c.type === ChannelType.GuildText && !ids.has(c.name)) ids.set(c.name, c.id);
    }
    return ids;
  }

  /**
   * Make (once) and refresh #welcome-to-dodo: the intro, the FAQ and the Start the guide button, edited in place so it stays current.
   * On startup it's created only the first time; if someone deletes it, it stays deleted until `/server welcome`.
   */
  private async ensureWelcome(guild: Guild, create: boolean): Promise<string | null> {
    const key = `welcome:${guild.id}`;
    const saved = JSON.parse(this.store.getState(key) ?? "null") as { channelId: string; ids: string[] } | null;
    let ch =
      (saved ? guild.channels.cache.get(saved.channelId) : undefined) ??
      guild.channels.cache.find((c) => c.name === WELCOME_CHANNEL && c.type === ChannelType.GuildText);
    if (!ch || ch.type !== ChannelType.GuildText) {
      if (!create && this.store.getState(`welcome-made:${guild.id}`)) return null;
      const me = guild.members.me;
      if (!me?.permissions.has(PermissionFlagsBits.ManageChannels)) return null;
      ch = await guild.channels.create({
        name: WELCOME_CHANNEL,
        type: ChannelType.GuildText,
        topic: "How Dodo works: where to post, how to ask, and the FAQ. Tap Start the guide to set yourself up.",
        position: 0,
        permissionOverwrites: [
          {
            id: guild.roles.everyone.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
            deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.AddReactions],
          },
          {
            id: me.id,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AddReactions, PermissionFlagsBits.EmbedLinks],
          },
        ],
        reason: "Dodo's welcome guide",
      });
      this.store.setState(`welcome-made:${guild.id}`, "1");
      this.store.upsertChannel(ch.id, guild.id, ch.name, "off");
      this.store.setChannelMode(ch.id, "off");
      log(`Made #${WELCOME_CHANNEL} in ${guild.name}`);
    }
    const posts = welcomePosts({ ids: this.channelIds(guild.id), morningHour: this.config.morningHour, eveningHour: this.config.eveningHour });
    const old = saved?.channelId === ch.id ? saved.ids : [];
    const ids: string[] = [];
    let resent = false;
    for (const [n, content] of posts.entries()) {
      const components = n === 0 ? [welcomeButtons(guild.id)] : [];
      const existing = old[n] ? await ch.messages.fetch(old[n]!).catch(() => null) : null;
      if (existing) {
        if (existing.content !== content || n === 0) await existing.edit({ content, components, allowedMentions: { parse: [] } });
        ids.push(existing.id);
      } else {
        // A missing post in the middle means the order broke: start the guide over.
        for (const id of old.slice(n)) await ch.messages.delete(id).catch(() => {});
        old.length = n;
        const sent = await ch.send({ content, components, allowedMentions: { parse: [] } });
        ids.push(sent.id);
        resent = true;
      }
    }
    for (const id of old.slice(posts.length)) await ch.messages.delete(id).catch(() => {});
    this.store.setState(key, JSON.stringify({ channelId: ch.id, ids }));
    // The pick-your-routines menu sits under the welcome posts; if those were sent again, it moves back below them.
    const first = this.routines.pickerFirstId(guild.id);
    const below = !first || !ids.length || BigInt(first) > BigInt(ids[ids.length - 1]!);
    const problems = await this.routines.ensurePicker(guild, ch.id, resent || !below).catch((e) => [String((e as Error).message)]);
    for (const p of problems) log(`routines menu in ${guild.name}: ${p}`);
    return ch.id;
  }

  /** New people get a DM with the guide button, so they get set up with a hand to hold. */
  private async greetMember(mem: GuildMember): Promise<void> {
    if (mem.user.bot) return;
    const welcome = this.channelIds(mem.guild.id).get(WELCOME_CHANNEL);
    await mem
      .send({
        content: `🦤 Hi ${mem.displayName}! I'm Dodo, the memory of **${mem.guild.name}**. Post anything there and I'll file it, summarize links, remind you, and answer questions about it later.${welcome ? `\nThe guide lives in <#${welcome}>.` : ""}\nWant me to walk you through it? I'll set things up with you as we go.`,
        components: [welcomeButtons(mem.guild.id)],
      })
      .catch(() => {}); // DMs closed: the welcome channel still has the button
  }

  /** The FAQ button, and tour buttons on older messages (they open the guide now). */
  private async onTourButton(i: ButtonInteraction): Promise<void> {
    const [, step, , guildId] = i.customId.split(":");
    const guild = this.client.guilds.cache.get(guildId ?? "");
    if (!guild) return void i.reply({ content: "I can't find that server anymore.", ephemeral: true });
    if (step === "faq") {
      const items = faq(this.channelIds(guild.id));
      return void i.reply({ content: `${items.map((it) => `**${it.q}**\n${it.a}`).join("\n\n")}`.slice(0, 1990), ephemeral: true });
    }
    return this.openGuide(i, guild);
  }

  // ───────────────────────── /guide ─────────────────────────

  private guideProgressFor(guildId: string, userId: string): GuideProgress {
    const raw = JSON.parse(this.store.getState(`dodo-guide:${guildId}:${userId}`) ?? "null") as GuideProgress | null;
    return raw && isChapter(raw.at) ? { at: raw.at, done: (raw.done ?? []).filter(isChapter) } : { at: "hello", done: [] };
  }

  private saveGuideProgressFor(guildId: string, userId: string, p: GuideProgress): void {
    this.store.setState(`dodo-guide:${guildId}:${userId}`, JSON.stringify(p));
  }

  /** Everything the guide needs to know about one person, read fresh on every tap. */
  private guideContext(guild: Guild, member: GuildMember, inServer: boolean): GuideContext {
    const life = this.store.lifeUser(guild.id, member.id);
    const states = this.store.lifeStates(guild.id, member.id);
    const setUp = this.setUpIds(guild.id, member.id);
    const onIds = SYSTEMS.filter((s) => states.get(s.id)?.on).map((s) => s.id);
    const next = life ? SYSTEMS.find((s) => states.get(s.id)?.on && needsSetup(s, states.get(s.id), setUp)) : undefined;
    const auto = this.printAuto(guild.id)[member.id];
    const ids = this.channelIds(guild.id);
    return {
      guildId: guild.id,
      ids,
      admin: member.permissions.has(PermissionFlagsBits.ManageChannels),
      inServer,
      presenceOn: this.presenceOn,
      calendarReady: Boolean(this.calendar),
      robotEmail: this.calendar?.robotEmail ?? null,
      morningHour: this.config.morningHour,
      eveningHour: this.config.eveningHour,
      lifeOn: Boolean(life),
      habitsOn: onIds.length,
      checkinsWhere: life?.digest ?? null,
      nextSetup: next ? { id: next.id, name: next.name, emoji: next.emoji } : null,
      birthdays: this.store.birthdays(guild.id).filter((b) => b.added_by === member.id).length,
      gamesOn: this.games.isTracked(guild.id, member.id),
      gameLimitMin: this.games.player(guild.id, member.id)?.limit_min ?? 0,
      screenOn: this.screen.isOn(guild.id, member.id),
      screenGoalMin: this.screen.user(guild.id, member.id)?.goal_min ?? 0,
      calendarOn: Boolean(this.calendar && this.store.calendarFor(guild.id, member.id)),
      printAuto: auto === "morning" || auto === "evening" ? auto : null,
      paperEdition: this.paper.edition(guild.id, member.id),
      welcomeMade: ids.has(WELCOME_CHANNEL),
      recapShare: this.store.getState(`recap-share:${guild.id}:${member.id}`) === "1",
      recapDay: this.config.reviewDay,
      recapHour: this.config.reviewHour,
    };
  }

  /** /guide (and /tour): open at the start, at a chosen step, or offer to pick up where they left off. */
  private async openGuide(i: ChatInputCommandInteraction | ButtonInteraction, guild: Guild, start?: ChapterId): Promise<void> {
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    if (!member) return void i.reply({ content: "You'll need to be in the server for this.", ephemeral: true });
    const ctx = this.guideContext(guild, member, Boolean(i.guild));
    let p = this.guideProgressFor(guild.id, member.id);
    const at = start && chaptersFor(ctx).includes(start) ? start : "hello";
    if (start) {
      p = { ...p, at };
      this.saveGuideProgressFor(guild.id, member.id, p);
    }
    await i.reply({ ...guideView(at, ctx, p), ephemeral: true });
  }

  /** Every button, dropdown and form in the guide. */
  private async onGuideInteraction(i: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction): Promise<void> {
    const { action, guildId, a, b } = parseGid(i.customId);
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return void i.reply({ content: "I can't find that server anymore.", ephemeral: true });
    const member = await guild.members.fetch(i.user.id).catch(() => null);
    if (!member) return void i.reply({ content: "You'll need to be in the server for this.", ephemeral: true });
    const inServer = Boolean(i.guild);
    const ctx = () => this.guideContext(guild, member, inServer);
    let p = this.guideProgressFor(guild.id, member.id);
    const save = () => this.saveGuideProgressFor(guild.id, member.id, p);
    // Every guide button and form lives on the guide message itself, so redraw it in place.
    const show = async (c: ChapterId, note = "") => {
      p = { ...p, at: c };
      save();
      const view = guideView(c, ctx(), p, note);
      if (i.isMessageComponent() || (i.isModalSubmit() && i.isFromMessage())) return void (await i.update(view));
      await i.reply({ ...view, ephemeral: true });
    };
    const done = (c: ChapterId) => {
      p = markDone(p, c);
      save();
    };

    // From the welcome channel or the welcome DM: a fresh guide message, opened at the start.
    if (action === "start" && i.isButton()) return this.openGuide(i, guild);
    if (action === "go" && isChapter(a)) return void (await show(a));
    if (action === "next" && isChapter(a)) {
      if (!SETUP_CHAPTERS.has(a)) done(a); // skipping a setup step doesn't count as doing it
      return void (await show(neighbour(a, ctx(), 1)));
    }
    if (action === "menu") {
      if (i.isButton()) return void (await i.update(guideMenu(ctx(), p)));
      return;
    }
    if (action === "goalpick" && i.isStringSelectMenu()) {
      const min = Math.max(0, Math.min(16 * 60, Number(i.values[0]) || 0));
      this.screen.setGoal(guild.id, member.id, min);
      return void (await show("screen", min ? `🎯 Goal set: ${duration(min * 60_000)} a day. It shows as a line on your chart.` : "Goal cleared."));
    }
    if (action === "pick" && i.isStringSelectMenu()) {
      const c = i.values[0];
      return void (await show(isChapter(c) ? c : p.at));
    }
    if (action === "later") {
      save();
      const where = CHAPTER_TITLE[p.at === "done" ? "hello" : p.at];
      if (i.isButton()) return void (await i.update({ content: `⏸️ **Saved your place** (${where}). Type \`/guide\` any time and tap **Pick up** to carry on.`, components: [] }));
      return;
    }
    if (action === "scr" && i.isButton()) {
      const device: Device = a === "android" ? "android" : "iphone";
      return void (await i.update(screenStepView(device, Number(b), ctx())));
    }
    if (action === "modal" && i.isButton()) {
      if (a === "birthdays") return void (await i.showModal(askModal("birthdays", gid("form", guild.id, "birthdays"))));
      if (isGuideForm(a)) return void (await i.showModal(guideModal(a, guild.id)));
      return;
    }
    if (action === "form" && i.isModalSubmit()) return this.onGuideForm(i, guild, member, a ?? "", show, done);
    if (action === "check" && a === "save") {
      const recent = this.store.recentByAuthor(guild.id, member.id, Date.now() - 30 * 60_000).filter((m) => this.channelName(m.channel_id) !== WELCOME_CHANNEL);
      if (!recent.length) {
        return void (await show("save", `👀 I don't see a new message from you yet. Post something in ${this.channelIds(guild.id).get("inbox") ? `<#${this.channelIds(guild.id).get("inbox")}>` : "#inbox"}, then tap **I posted it** again. (If you posted in a channel set to 🚫 off, I can't see it.)`));
      }
      done("save");
      const entry = recent.map((m) => this.store.entry(m.id)).find(Boolean);
      const note = entry
        ? `🎉 **Got it!** I filed _${entry.title}_ under **${collection(entry.collection)?.label ?? entry.collection}** ${emojiFor(entry.collection)}. That's all saving takes.`
        : `🎉 **I see it!** It's in line to be filed; look for my emoji reaction on it in a minute. That's all saving takes.`;
      return void (await show("save", note));
    }
    if (action === "do") return this.onGuideAction(i as ButtonInteraction, guild, member, a ?? "", b ?? "", show, done);
  }

  /** The buttons that turn things on. Each one reuses the same code as its slash command. */
  private async onGuideAction(
    i: ButtonInteraction,
    guild: Guild,
    member: GuildMember,
    what: string,
    arg: string,
    show: (c: ChapterId, note?: string) => Promise<void>,
    done: (c: ChapterId) => void,
  ): Promise<void> {
    const uid = member.id;
    switch (what) {
      case "recap": {
        if (arg === "share" || arg === "private") {
          this.store.setState(`recap-share:${guild.id}:${uid}`, arg === "share" ? "1" : "");
          return show("recap", arg === "share" ? "📢 Your recap will include screen time, game time and DM-only check-ins." : "🔒 Screen time, game time and DM-only check-ins stay out when others can see the channel.");
        }
        await i.deferUpdate();
        const ch = await this.recapChannel(guild, [uid]);
        let note: string;
        if (!ch) note = `⚠️ I couldn't find or make #${RECAP_CHANNEL} (I need Manage Channels).`;
        else {
          await this.letIntoRecap(ch, uid);
          const post = await this.recapFor(guild, uid, ch);
          if (post) await ch.send({ ...post, content: `<@${uid}>\n${post.content}`.slice(0, 2000), allowedMentions: { users: [uid] } });
          note = post ? `📆 **Posted** in <#${ch.id}>. Take a look.` : "Nothing to recap yet. Turn on a check-in or habit, log for a few days, then try again.";
        }
        done("recap");
        const p = { ...this.guideProgressFor(guild.id, uid), at: "recap" as ChapterId };
        this.saveGuideProgressFor(guild.id, uid, p);
        return void (await i.editReply(guideView("recap", this.guideContext(guild, member, Boolean(i.guild)), markDone(p, "recap"), note)));
      }
      case "life": {
        const which = arg === "all" ? "all" : arg === "basic" ? "basic" : "small";
        const note = this.startLife(guild, member, which).replace(" Here's your first one.", " Your first check-in is posted.");
        done("checkins");
        await show("checkins", note);
        const clock = localClock(this.config.timezone);
        await this.postDigest(guild, uid, clock.hour >= this.config.eveningHour - 3 ? "evening" : "morning", clock.date).catch((e) => log("first check-in failed:", e));
        return;
      }
      case "where": {
        const where = arg === "dm" ? "dm" : arg === "off" ? "off" : "today";
        this.store.setLifeDigest(guild.id, uid, where);
        return show("checkins", { today: "📌 Check-ins will go in #today.", dm: "✉️ Check-ins will come by DM.", off: "⏸️ Check-ins paused. Your habits and history are kept." }[where]);
      }
      case "habit": {
        const s = system(arg);
        if (!s) return show("checkins");
        this.store.setState(`guide-guild:${uid}`, guild.id);
        const saved = this.guideProgress(guild.id, uid, s.id);
        // A separate message, so the guide stays where it is underneath.
        return void (await i.reply({
          ...renderWalkthrough(s, uid, saved.step, saved.choice, { note: "When you're done, scroll back up to the guide.", vars: this.guideVars(guild.id, uid) }),
          ephemeral: true,
        }));
      }
      case "games": {
        if (arg === "off") {
          this.games.setTracking(guild.id, uid, false);
          return show("games", "Game time is off. What's saved is kept; `/games forget` deletes it.");
        }
        this.games.setTracking(guild.id, uid, true);
        this.resumeGames(guild, uid);
        done("games");
        return show("games", "🎮 **Game time is on.** `/games week` shows it any time.");
      }
      case "glimit": {
        const min = Math.max(0, Math.min(720, Number(arg) || 0));
        this.games.setLimit(guild.id, uid, min);
        return show("games", min ? `⏱️ I'll DM you once you've played one game for ${duration(min * 60_000)}.` : "No play-time DMs.");
      }
      case "screen": {
        if (arg === "off") {
          this.screen.setTracking(guild.id, uid, false);
          return show("screen", "Screen time reminders are off. What's saved is kept; `/screentime forget` deletes it.");
        }
        const device: Device = arg === "android" ? "android" : "iphone";
        this.screen.setTracking(guild.id, uid, true);
        this.screen.setDevice(guild.id, uid, device);
        done("screen");
        const p = this.guideProgressFor(guild.id, uid);
        this.saveGuideProgressFor(guild.id, uid, { ...p, at: "screen" });
        return void (await i.update(screenStepView(device, 0, this.guideContext(guild, member, Boolean(i.guild)))));
      }
      case "cal": {
        this.store.setCalendar(guild.id, uid, "", null);
        return show("calendar", "Disconnected. I won't read or add to your calendar.");
      }
      case "timeline": {
        await i.deferReply({ ephemeral: true });
        await i.editReply(await this.timelineView(guild, uid, this.today()));
        return;
      }
      case "edition": {
        this.paper.setEdition(guild.id, uid, arg === "daily" ? "daily" : "classic");
        return show("day", arg === "daily" ? "🦤 Your printout is now **Dodo Daily** (four pages). Tap **Make a printout now** to see a sample." : "🖨️ Back to the classic one-sheet printout.");
      }
      case "printnow": {
        await i.deferReply({ ephemeral: true });
        if (this.paper.edition(guild.id, uid) === "daily") {
          const issue = await this.paper.issue(guild.id, uid, { kind: "manual", eveningHour: this.config.eveningHour }, await this.paperChannels(guild, uid), { preview: true });
          await i.editReply({ content: `${paperNote(issue)}\n-# A sample: it doesn't count as delivered.`, files: [await this.paperFile(issue)] });
          return;
        }
        const { file, pages } = await this.printout(guild, uid, this.today(), false);
        await i.editReply({ content: printNote(pages), files: [file] });
        return;
      }
      case "print": {
        const every = arg === "morning" ? "morning" : arg === "evening" ? "evening" : null;
        this.setPrintAuto(guild.id, uid, every);
        if (every) done("day");
        return show("day", every ? `📬 I'll DM you a fresh printout every ${every} at ${every === "evening" ? this.config.eveningHour : this.config.morningHour}:00.` : "🖨️ No daily printout. `/printout` makes one any time.");
      }
      case "welcome":
      case "tidy":
      case "optimize": {
        if (!i.guild || !member.permissions.has(PermissionFlagsBits.ManageChannels)) return void (await i.reply({ content: "Only someone who can manage channels can do that, from inside the server.", ephemeral: true }));
        await i.deferReply({ ephemeral: true });
        if (what === "welcome") {
          const id = await this.ensureWelcome(guild, true);
          done("server");
          await i.editReply(id ? `👋 Done: <#${id}> has the guide button and the FAQ. I keep it up to date.` : "I couldn't make the channel. Give my role **Manage Channels** in Server Settings → Roles.");
        } else if (what === "tidy") {
          await i.editReply(await this.gardenPreview(guild));
        } else {
          await i.editReply(await this.optimizePreview(guild, uid, "me"));
        }
        return;
      }
    }
  }

  /** What people type into guide forms. */
  private async onGuideForm(
    i: ModalSubmitInteraction,
    guild: Guild,
    member: GuildMember,
    form: string,
    show: (c: ChapterId, note?: string) => Promise<void>,
    done: (c: ChapterId) => void,
  ): Promise<void> {
    const get = (id: string) => {
      try {
        return i.fields.getTextInputValue(id)?.trim() ?? "";
      } catch {
        return "";
      }
    };
    const uid = member.id;
    switch (form) {
      case "ask": {
        const q = get("q");
        if (!q) return show("ask");
        await i.deferReply({ ephemeral: true });
        try {
          const result = await this.answerFor(guild, member, q, null);
          const extra = result.privateLinks.length ? `\n\n🔒 More matches:\n${result.privateLinks.map((l) => `<${l}>`).join("\n")}` : "";
          await i.editReply(`🔎 **${q.slice(0, 200)}**\n\n${result.text}${extra}\n\n_That's it: ask like this any time in #ask, by DM, or by @mentioning me. Scroll up to carry on with the guide._`.slice(0, 1990));
        } catch (err) {
          await i.editReply(this.friendlyError(err));
        }
        const p = markDone(this.guideProgressFor(guild.id, uid), "ask");
        this.saveGuideProgressFor(guild.id, uid, p);
        return;
      }
      case "remind": {
        const what = get("what").slice(0, 150);
        const at = parseRemindWhen(get("when"), this.config.timezone);
        if (!what || !at) return show("remind", "🤔 I couldn't read that time. Try **6pm**, **tomorrow 9am** or **in 2 hours**. (In a normal message I understand more, like \"Sunday 5pm\" or \"every Monday\".)");
        const channel = this.namedChannel(guild.id, "reminders", "today") ?? i.channelId ?? "";
        this.store.addReminder({ guild_id: guild.id, user_id: uid, channel_id: channel, text: what, due_at: at, repeat: null, source_message_id: null });
        done("remind");
        return show("remind", `⏰ **Set:** _${what}_, ${discordTime(at)} (${discordTime(at, "R")}). I'll ping you${channel ? ` in <#${channel}>` : ""} with Done and snooze buttons.`);
      }
      case "birthdays": {
        const { ok, bad } = parseBirthdayLines(get("text"));
        for (const x of ok) this.store.setBirthday(guild.id, x.name, x.month, x.day, uid, null);
        if (ok.length) done("birthdays");
        const saved = ok.length ? `🎂 Saved ${ok.map((x) => `**${x.name}** (${birthdayLabel(x)})`).join(", ")}.` : "";
        const missed = bad.length ? ` I couldn't read: ${bad.slice(0, 5).map((l) => `"${l}"`).join(", ")}. Try "Mom - March 3".` : "";
        return show("birthdays", `${saved}${missed}`.trim() || "Nothing to save.");
      }
      case "goal": {
        const min = parseDuration(get("goal"));
        if (min === null || min > 16 * 60) return show("screen", "🤔 I couldn't read that. Try **3h**, **2h 30m** or **90m**.");
        this.screen.setGoal(guild.id, uid, min);
        return show("screen", min ? `🎯 Goal set: ${duration(min * 60_000)} a day. It shows as a line on your chart.` : "Goal cleared.");
      }
      case "cal": {
        const id = get("id");
        if (!this.calendar || !id) return show("calendar");
        await i.deferUpdate().catch(() => {});
        let note: string;
        try {
          await this.calendar.events(id, Date.now(), Date.now() + DAY); // proves we can see it
          this.store.setCalendar(guild.id, uid, member.displayName, id);
          done("calendar");
          note = "📅 **Connected.** I'll offer to add events you mention, and your week shows up in the Sunday review.";
        } catch (err) {
          note = `⚠️ I can't see that calendar yet: ${(err as Error).message}\nDouble-check step 1 (share it with **${this.calendar.robotEmail}**, "Make changes to events"), wait a minute, then try again.`;
        }
        const p = { ...this.guideProgressFor(guild.id, uid), at: "calendar" as const };
        this.saveGuideProgressFor(guild.id, uid, p);
        await i.editReply(guideView("calendar", this.guideContext(guild, member, Boolean(i.guild)), p, note));
        return;
      }
    }
  }

  /** What's connected and what isn't, each with how to fix it. */
  private setupChecks(guild: Guild, userId: string): CheckItem[] {
    const life = this.store.lifeUser(guild.id, userId);
    return [
      { ok: this.brain.remaining("fast") > 0, label: "Gemini is answering", fix: "today's free AI is used up; it resets after midnight Pacific" },
      { ok: this.channelIds(guild.id).has(WELCOME_CHANNEL), label: "Welcome channel and FAQ", fix: "run `/server welcome`" },
      { ok: this.presenceOn, label: "Presence Intent (needed for game time)", fix: "Developer Portal → your app → Bot → turn on Presence Intent → restart Dodo", optional: true },
      { ok: Boolean(life && life.digest !== "off"), label: "Your check-ins", fix: "`/guide` or `/checkin life start`", optional: true },
      { ok: this.games.isTracked(guild.id, userId), label: "Your game time", fix: "`/games on`", optional: true },
      { ok: this.screen.isOn(guild.id, userId), label: "Your screen time", fix: "`/screentime on`", optional: true },
      this.calendar
        ? { ok: Boolean(this.store.calendarFor(guild.id, userId)), label: "Your Google Calendar", fix: "`/calendar connect`", optional: true }
        : { ok: false, label: "Google Calendar", fix: "not set up on the server (docs/SETUP.md step 5)", optional: true },
      { ok: Boolean(this.config.connector), label: "Gemini app / Claude connector", fix: "docs/SETUP.md step 6", optional: true },
    ];
  }

  private friendlyError(err: unknown): string {
    if (err instanceof QuotaError) return "😮‍💨 I've used up today's free AI budget. Your stuff is saved; I'll catch up after midnight (Pacific).";
    log("error:", err);
    return "Something broke on my end. Your message is saved — I'll try again later.";
  }
}

function hasImage(m: Message): boolean {
  return [...m.attachments.values()].some((a) => (a.contentType ?? "").startsWith("image/") || /\.(png|jpe?g|webp|heic)$/i.test(a.name));
}

/** How to print it, in plain words. */
function printNote(pages: number): string {
  const sheets = pages > 2 ? "2 sheets today (it's the Sunday edition)" : "1 sheet";
  return `🖨️ **Your Dodo Daily is ready.** Open the file, tap **Share → Print**, and pick **double-sided** (flip on long edge): ${sheets}.`;
}
