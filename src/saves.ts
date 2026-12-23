// The Discord side of the Instagram saves library (library.ts has the data and the parsing).
// Everything is private to you: cards are ephemeral in the server, or in our DMs.
// Buttons are "lib:<action>:<arg>". Background work reads captions slowly and makes search vectors in batches,
// so a 1,000-save import never holds up the bot.
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Attachment,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { Brain } from "./brain/brain.js";
import { QuotaError } from "./brain/limiter.js";
import type { Store } from "./db.js";
import { captionFrom, embed, igPost, parseExport, rank, saveText, sortIntoFolders, type FolderCount, type Hit, type Library, type SaveRow } from "./library.js";
import { extractUrls, readPage } from "./links.js";
import type { Card } from "./setup.js";

export const LIB_COLOR = 0xe1306c; // Instagram pink, so it reads as "your Instagram stuff"
const FOOT = { text: "Dodo · only you can see your saves" };
const PAGE = 10;
/** Where to ask Instagram for the file. */
export const EXPORT_URL = "https://accountscenter.instagram.com/info_and_permissions/dyi/";
/** Words that make a question about your Instagram saves rather than your Discord posts. */
export const LIB_WORDS = /\b(instagram|insta|ig|reels?|saved posts?|my saves|saves library)\b/i;

// ───────────────────────── ids ─────────────────────────

/** Folder names go into button ids: "-" is everything, "~" is unsorted, else base64url. */
export function folderArg(f: string | null | undefined): string {
  return f === undefined ? "-" : f === null ? "~" : Buffer.from(f).toString("base64url");
}
export function folderFrom(arg: string | undefined): string | null | undefined {
  if (!arg || arg === "-") return undefined;
  if (arg === "~") return null;
  return Buffer.from(arg, "base64url").toString("utf8");
}

const btn = (id: string, label: string, emoji: string | null, style = ButtonStyle.Secondary) => {
  const b = new ButtonBuilder().setCustomId(id.slice(0, 100)).setLabel(label.slice(0, 80)).setStyle(style);
  if (emoji) b.setEmoji(emoji);
  return b;
};
const link = (url: string, label: string, emoji: string) => new ButtonBuilder().setURL(url).setLabel(label).setEmoji(emoji).setStyle(ButtonStyle.Link);
const row = (...b: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(b);

// ───────────────────────── cards ─────────────────────────

const n = (x: number) => x.toLocaleString("en-US");
const folderLabel = (f: string | null | undefined) => (f === undefined ? "All saves" : f === null ? "Not in a folder" : f);

/** One line per save: who, what, where it lives, when you saved it. */
export function saveLine(s: SaveRow, i: number, showFolder = true): string {
  const who = s.author ? `@${s.author}` : s.kind === "reel" ? "A reel" : "A post";
  const what = (s.title || s.caption || s.summary).replace(/\s+/g, " ").trim();
  const bits = [`**${i}.** [${who}](${s.url})${what ? ` · ${what.slice(0, 90)}${what.length > 90 ? "…" : ""}` : ""}`];
  const meta = [showFolder && s.folder ? `📁 ${s.folder}` : "", `saved <t:${Math.floor(s.saved_at / 1000)}:d>`].filter(Boolean).join(" · ");
  return `${bits[0]}\n-# ${meta}`;
}

export interface HomeInfo {
  total: number;
  waiting: number;
  searchable: number;
  folders: FolderCount[];
  sortOn: boolean;
}

/** The library's front page. With nothing in it yet, it's the import walkthrough's first step. */
export function homeCard(h: HomeInfo): Card {
  if (h.total === 0) return importCard(true);
  const shown = h.folders.slice(0, 15).map((f) => `${f.name === null ? "📥" : "📁"} **${folderLabel(f.name)}** · ${n(f.n)}`);
  const more = h.folders.length > 15 ? `\n…and ${h.folders.length - 15} more folders` : "";
  const reading =
    h.waiting > 0
      ? `📖 Reading captions in the background: ${n(h.total - h.waiting)} of ${n(h.total)} done. Search gets smarter as I go.`
      : `🔎 ${n(h.searchable)} of ${n(h.total)} can be found by meaning.`;
  const embed = new EmbedBuilder()
    .setColor(LIB_COLOR)
    .setTitle(`🔖 Your saves · ${n(h.total)}`)
    .setDescription([shown.join("\n") + more || "No folders yet.", "", reading, h.sortOn ? "🗂️ Sort for me is on: new saves go into folders by themselves." : ""].filter((x) => x !== "").join("\n"))
    .setFooter(FOOT);
  const components = [
    row(btn("lib:find", "Search", "🔎", ButtonStyle.Primary), btn("lib:page:-:0", "Browse", "📚"), btn("lib:random", "Surprise me", "🎲"), btn("lib:import", "Import more", "📥")),
  ];
  const menu = folderMenu("lib:open", h.folders, "Open a folder");
  if (menu) components.push(menu as unknown as ActionRowBuilder<ButtonBuilder>);
  components.push(row(btn(h.sortOn ? "lib:sort:off" : "lib:sort:on", h.sortOn ? "Stop sorting for me" : "Sort into folders for me", "🗂️"), btn("lib:newfolder", "New folder", "➕"), btn("lib:forget", "Delete library", "🗑️", ButtonStyle.Danger)));
  return { embeds: [embed], components };
}

function folderMenu(id: string, folders: FolderCount[], placeholder: string, extra: { label: string; value: string; emoji?: string }[] = []): ActionRowBuilder<StringSelectMenuBuilder> | null {
  const options = [
    ...extra,
    ...folders.slice(0, 25 - extra.length).map((f) => ({ label: `${folderLabel(f.name)} (${f.n})`.slice(0, 100), value: folderArg(f.name).slice(0, 100), emoji: f.name === null ? "📥" : "📁" })),
  ];
  if (!options.length) return null;
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).addOptions(options));
}

/** The walkthrough for Instagram's export. `first` = the library is empty. */
export function importCard(first: boolean): Card {
  const embed = new EmbedBuilder()
    .setColor(LIB_COLOR)
    .setTitle(first ? "🔖 Bring your Instagram saves to Dodo" : "📥 Import your Instagram saves")
    .setDescription(
      [
        first
          ? "Instagram doesn't let apps read your saved posts, but it will give **you** a file of them. Send me that file once and I'll keep every save here, in folders (your Instagram collections come over too), searchable by meaning: _\"that pasta reel\"_, _\"stretches for my back\"_."
          : "Saves you already have are skipped, so importing again is safe.",
        "",
        "**From now on:** share any post or reel to **#inbox** (Share → Discord) and it lands here by itself.",
      ].join("\n"),
    )
    .addFields(
      {
        name: "1 · Ask Instagram for the file (2 minutes)",
        value: [
          `Tap **Open Instagram's download page** below, or in the app: **Profile → ☰ → Accounts Center → Your information and permissions → Download your information**.`,
          "Then **Download or transfer information → Some of your information →** tick only **Saved** → **Download to device**.",
          "Set **Date range: All time** and **Format: JSON** (this matters), then **Create files**.",
        ].join("\n"),
      },
      { name: "2 · Wait for Instagram's email", value: "It's usually ready in a few minutes, sometimes a day. The email says **Your information is ready**. Download the .zip." },
      { name: "3 · Send it to me", value: "Tap **I have my file**, then drop the .zip into our DMs (the ➕ button → file), or use `/saves file:`. You don't need to unzip it." },
    )
    .setFooter({ text: "Dodo · the file only has links, dates and collections. No passwords, no messages." });
  return {
    embeds: [embed],
    components: [row(link(EXPORT_URL, "Open Instagram's download page", "📲"), btn("lib:ready", "I have my file", "📥", ButtonStyle.Primary)), row(btn("lib:home", "Back to my saves", "🔖"))],
  };
}

export function importedCard(added: number, total: number, folders: number, files: string[]): Card {
  const embed = new EmbedBuilder()
    .setColor(LIB_COLOR)
    .setTitle(added ? `✅ Imported ${n(added)} saves` : "✅ All caught up")
    .setDescription(
      [
        added ? `Your library has **${n(total)}** saves${folders ? ` in **${folders}** folders from Instagram` : ""}.` : `Nothing new in that file. Your library still has **${n(total)}** saves.`,
        "",
        "Instagram's file has links and dates but no captions, so I'm reading each post's caption in the background, a few a minute. Search works now and gets smarter over the next few hours.",
        files.length ? `-# Read: ${files.map((f) => f.split("/").pop()).join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .setFooter(FOOT);
  return { embeds: [embed], components: [row(btn("lib:home", "Open my saves", "🔖", ButtonStyle.Primary), btn("lib:find", "Search", "🔎"), btn("lib:sort:on", "Sort into folders for me", "🗂️"))] };
}

export function pageCard(folder: string | null | undefined, rows: SaveRow[], page: number, total: number): Card {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const embed = new EmbedBuilder()
    .setColor(LIB_COLOR)
    .setTitle(`${folder === undefined ? "📚" : folder === null ? "📥" : "📁"} ${folderLabel(folder)} · ${n(total)}`)
    .setDescription(rows.length ? rows.map((s, i) => saveLine(s, page * PAGE + i + 1, folder === undefined)).join("\n").slice(0, 4000) : "Nothing in here yet.")
    .setFooter({ text: `Page ${page + 1} of ${pages} · ${FOOT.text}` });
  const f = folderArg(folder);
  const nav = row(
    btn(`lib:page:${f}:${page - 1}`, "Back", "◀️").setDisabled(page <= 0),
    btn(`lib:page:${f}:${page + 1}`, "Next", "▶️").setDisabled(page + 1 >= pages),
    btn("lib:home", "All folders", "🔖"),
  );
  if (folder) nav.addComponents(btn(`lib:ren:${f}`, "Rename", "✏️"), btn(`lib:rmf:${f}`, "Remove folder", "🧺"));
  const components: Card["components"] = [nav];
  if (rows.length) components.push(pickMenu(rows, page * PAGE));
  return { embeds: [embed], components };
}

/** "Move or remove one": pick a save from what's on screen. */
function pickMenu(rows: SaveRow[], start: number): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId("lib:pick")
      .setPlaceholder("Move one to a folder, or remove it")
      .addOptions(rows.slice(0, 25).map((s, i) => ({ label: `${start + i + 1}. ${s.author ? `@${s.author}` : s.kind}`.slice(0, 100), description: (s.title || s.caption || s.url).replace(/\s+/g, " ").slice(0, 100), value: s.code }))),
  );
}

export function resultsCard(query: string, hits: Hit[], info: { total: number; searchable: number }): Card {
  const note =
    info.searchable < info.total ? `\n\n-# ${n(info.searchable)} of ${n(info.total)} saves are read so far. The rest match on names and folders until I've read them.` : "";
  const embed = new EmbedBuilder()
    .setColor(LIB_COLOR)
    .setTitle(`🔎 “${query.slice(0, 80)}”`)
    .setDescription((hits.length ? hits.map((h, i) => saveLine(h.save, i + 1)).join("\n") : "Nothing close to that in your saves. Try other words, or browse a folder.") + note)
    .setFooter(FOOT);
  const components: Card["components"] = [row(btn("lib:find", "Search again", "🔎", ButtonStyle.Primary), btn("lib:home", "My saves", "🔖"))];
  if (hits.length) components.push(pickMenu(hits.map((h) => h.save), 0));
  return { embeds: [embed], components };
}

export function moveCard(s: SaveRow, folders: FolderCount[]): Card {
  const embed = new EmbedBuilder()
    .setColor(LIB_COLOR)
    .setTitle("📁 Where should this one live?")
    .setDescription(`${saveLine(s, 1)}\n\nNow: ${s.folder ? `📁 **${s.folder}**` : "not in a folder"}`)
    .setFooter(FOOT);
  const named = folders.filter((f) => f.name !== null && f.name !== s.folder);
  const menu = folderMenu(`lib:mv:${s.code}`, named, "Pick a folder", s.folder ? [{ label: "Take it out of its folder", value: "~", emoji: "📥" }] : []);
  const components: Card["components"] = [];
  if (menu) components.push(menu);
  components.push(row(btn(`lib:mvnew:${s.code}`, "New folder", "➕"), btn(`lib:del:${s.code}`, "Remove from library", "🗑️", ButtonStyle.Danger), btn("lib:home", "Back", "🔖")));
  return { embeds: [embed], components };
}

const textModal = (id: string, title: string, label: string, placeholder: string, value?: string) => {
  const input = new TextInputBuilder().setCustomId("v").setLabel(label).setPlaceholder(placeholder).setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true);
  if (value) input.setValue(value);
  return new ModalBuilder().setCustomId(id.slice(0, 100)).setTitle(title).addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
};

// ───────────────────────── the Discord side ─────────────────────────

export interface SavesDeps {
  store: Store;
  brain: Brain;
  library: Library;
  /** The server someone is in, for buttons pressed in DMs. */
  guildFor: (userId: string) => Guild | null;
  log: (...a: unknown[]) => void;
}

type Component = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

export class SavesUi {
  private busy = false;
  private pausedUntil = 0;
  private readPausedUntil = 0;
  private readFails = new Map<string, number>();

  constructor(private d: SavesDeps) {}

  private get lib(): Library {
    return this.d.library;
  }

  isOn(guildId: string, userId: string): boolean {
    const set = this.d.store.getState(`lib-on:${guildId}:${userId}`);
    return set ? set === "1" : this.lib.count(guildId, userId) > 0;
  }

  setOn(guildId: string, userId: string, on: boolean): void {
    this.d.store.setState(`lib-on:${guildId}:${userId}`, on ? "1" : "0");
  }

  private sorters(): Set<string> {
    try {
      return new Set(JSON.parse(this.d.store.getState("lib-sorters") ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  }

  private setSort(guildId: string, userId: string, on: boolean): void {
    const s = this.sorters();
    if (on) s.add(`${guildId}:${userId}`);
    else s.delete(`${guildId}:${userId}`);
    this.d.store.setState("lib-sorters", JSON.stringify([...s]));
  }

  home(guildId: string, userId: string): Card {
    const p = this.lib.progress(guildId, userId);
    return homeCard({ ...p, folders: this.lib.folders(guildId, userId), sortOn: this.sorters().has(`${guildId}:${userId}`) });
  }

  /** The card the routines menu DMs when you pick 🔖. */
  setupCard(guildId: string, userId: string): Card {
    this.setOn(guildId, userId, true);
    return this.home(guildId, userId);
  }

  // ── shared links ──

  /** Instagram posts and reels in a message you posted go into your library. */
  onShared(row: { id: string; guild_id: string; author_id: string; content: string; created_at: number }): number {
    let added = 0;
    for (const url of extractUrls(row.content)) {
      const p = igPost(url);
      if (p && this.lib.addShared(row.guild_id, row.author_id, p, row.id, row.created_at)) added++;
    }
    return added;
  }

  onSummary(messageId: string, url: string, title: string, summary: string, creator: string): void {
    this.lib.setSummary(messageId, url, title, summary, creator);
  }

  // ── /saves ──

  async command(i: ChatInputCommandInteraction): Promise<void> {
    const guild = i.guild ?? this.d.guildFor(i.user.id);
    if (!guild) return void (await i.reply({ content: "I can't tell which server your saves belong to. Try this in the server.", ephemeral: true }));
    const file = i.options.getAttachment("file");
    const find = i.options.getString("find");
    this.setOn(guild.id, i.user.id, true);
    if (file) {
      await i.deferReply({ ephemeral: true });
      return void (await i.editReply(await this.importFile(guild.id, i.user.id, file)));
    }
    if (find) {
      await i.deferReply({ ephemeral: true });
      return void (await i.editReply(await this.search(guild.id, i.user.id, find)));
    }
    await i.reply({ ...this.home(guild.id, i.user.id), ephemeral: true });
  }

  async search(guildId: string, userId: string, query: string): Promise<Card> {
    const all = this.lib.forSearch(guildId, userId);
    if (!all.length) return importCard(true);
    let qv: Float32Array | null = null;
    if (all.some((s) => s.embedding)) qv = (await embed(this.d.brain, [query], "query").catch((e) => (this.d.log("saves search vector error", e), null)))?.[0] ?? null;
    const hits = rank(query, qv, all);
    return resultsCard(query, hits, { total: all.length, searchable: all.filter((s) => s.embedding).length });
  }

  private async importFile(guildId: string, userId: string, file: Attachment): Promise<Card | { content: string; embeds: []; components: [] }> {
    const plain = (content: string) => ({ content, embeds: [] as [], components: [] as [] });
    if (!/\.(zip|json|html?)$/i.test(file.name)) return plain("📎 That isn't Instagram's file. It's a **.zip** (or a **saved_posts.json** inside it). `/saves` shows how to get it.");
    if (file.size > 25_000_000) return plain("📦 That file is too big for me. In Instagram's download page pick **Some of your information → Saved** only, with **Format: JSON**. That one is tiny.");
    const res = await fetch(file.url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return plain("I couldn't download that file from Discord. Try sending it again.");
    let parsed;
    try {
      parsed = parseExport(file.name, Buffer.from(await res.arrayBuffer()));
    } catch (e) {
      return plain(`I couldn't open that file: ${(e as Error).message}`);
    }
    if (!parsed.saves.length)
      return plain(
        "🤔 I opened it but found no saved posts inside. When you ask Instagram for the file, tick **Saved** and pick **Format: JSON**. If you picked HTML, ask again with JSON (it's free and quick).",
      );
    const added = await this.lib.importSaves(guildId, userId, parsed.saves, parsed.folders);
    this.d.store.setState(`lib-await:${guildId}:${userId}`, "");
    this.d.log(`saves import: ${added} new of ${parsed.saves.length} (${parsed.files.join(", ")})`);
    void this.tick();
    return importedCard(added, this.lib.count(guildId, userId), parsed.folders.length, parsed.files);
  }

  /** A file sent to Dodo by DM: Instagram's export if it looks like one or you said it's coming. */
  async onDirectMessage(m: Message, guild: Guild): Promise<boolean> {
    const file = m.attachments.find((a) => /\.(zip|json|html?)$/i.test(a.name));
    if (!file) return false;
    const waiting = Number(this.d.store.getState(`lib-await:${guild.id}:${m.author.id}`) || 0) > Date.now() - 7 * 86_400_000;
    if (!waiting && !/instagram|saved|meta|your_information|collections/i.test(file.name)) return false;
    if ("sendTyping" in m.channel) await m.channel.sendTyping().catch(() => {});
    const card = await this.importFile(guild.id, m.author.id, file);
    await m.reply({ ...card, allowedMentions: { repliedUser: false } });
    return true;
  }

  /** "find that pasta reel I saved" in #ask or DMs: your library answers, privately. True when handled. */
  async maybeAnswer(m: Message, question: string, guild: Guild): Promise<boolean> {
    if (!LIB_WORDS.test(question) || this.lib.count(guild.id, m.author.id) === 0) return false;
    const query = question.replace(LIB_WORDS, " ").replace(/\b(find|show|where'?s|that|the|i|saved|on|my|from|me)\b/gi, " ").replace(/\s+/g, " ").trim() || question;
    const card = await this.search(guild.id, m.author.id, query);
    if (!m.guild) {
      await m.reply({ ...card, allowedMentions: { repliedUser: false } });
      return true;
    }
    const sent = await m.author.send(card).catch(() => null);
    await m.reply({ content: sent ? "🔖 Your saves are private, so I sent what I found to our DMs." : "🔖 Your saves are private. Try `/saves find:` here, or open DMs from server members so I can send them.", allowedMentions: { repliedUser: false } });
    return true;
  }

  // ── buttons ──

  async onComponent(i: Component): Promise<void> {
    const guild = i.guild ?? this.d.guildFor(i.user.id);
    if (!guild) return void (await i.reply({ content: "I can't find your server anymore.", ephemeral: true }));
    const g = guild.id;
    const u = i.user.id;
    const [, action, arg, extra] = i.customId.split(":");
    const show = async (card: Card) => {
      if (i.isMessageComponent() || (i.isModalSubmit() && i.isFromMessage())) return void (await i.update({ content: card.content ?? null, embeds: card.embeds, components: card.components }));
      return void (await i.reply({ ...card, ephemeral: Boolean(i.guildId) }));
    };
    const page = async (folder: string | null | undefined, p: number) => {
      const total = this.lib.countIn(g, u, folder);
      const at = Math.max(0, Math.min(p, Math.ceil(total / PAGE) - 1));
      return show(pageCard(folder, this.lib.list(g, u, folder, at * PAGE, PAGE), at, total));
    };

    switch (action) {
      case "home":
        return show(this.home(g, u));
      case "import":
        return show(importCard(this.lib.count(g, u) === 0));
      case "ready":
        this.setOn(g, u, true);
        this.d.store.setState(`lib-await:${g}:${u}`, String(Date.now()));
        if (!i.isButton()) return;
        await i.reply({ content: "📥 Ready when you are. Drop the .zip from Instagram right here in our DMs (no need to unzip it). In the server, `/saves file:` works too.", ephemeral: Boolean(i.guildId) });
        if (i.guildId) await i.user.send("📥 Send me your Instagram file here whenever it's ready (the .zip from the email). I'll take it from there.").catch(() => {});
        return;
      case "find":
        if (i.isButton()) return void (await i.showModal(textModal("lib:findm", "Search your saves", "What are you looking for?", "that pasta reel · stretches for back pain")));
        return;
      case "findm": {
        if (!i.isModalSubmit()) return;
        const q = i.fields.getTextInputValue("v").trim();
        if (i.isFromMessage()) await i.deferUpdate();
        else await i.deferReply({ ephemeral: Boolean(i.guildId) });
        const card = await this.search(g, u, q);
        return void (await i.editReply({ content: null, embeds: card.embeds, components: card.components }));
      }
      case "page":
        return page(folderFrom(arg), Number(extra) || 0);
      case "open":
        if (i.isStringSelectMenu()) return page(folderFrom(i.values[0]), 0);
        return;
      case "random": {
        const s = this.lib.random(g, u);
        if (!s) return show(importCard(true));
        return show({
          embeds: [new EmbedBuilder().setColor(LIB_COLOR).setTitle("🎲 From your saves").setDescription(saveLine(s, 1)).setFooter(FOOT)],
          components: [row(btn("lib:random", "Another", "🎲", ButtonStyle.Primary), btn(`lib:move:${s.code}`, "Move it", "📁"), btn("lib:home", "My saves", "🔖"))],
        });
      }
      case "sort": {
        const on = arg === "on";
        this.setSort(g, u, on);
        if (on) void this.tick();
        return show(this.home(g, u));
      }
      case "newfolder":
        if (i.isButton()) return void (await i.showModal(textModal("lib:newfolderm", "New folder", "Folder name", "Recipes")));
        return;
      case "newfolderm":
        if (i.isModalSubmit()) this.lib.addFolder(g, u, i.fields.getTextInputValue("v"));
        return show(this.home(g, u));
      case "pick":
      case "move": {
        const code = i.isStringSelectMenu() ? i.values[0]! : arg!;
        const s = this.lib.get(g, u, code);
        if (!s) return show(this.home(g, u));
        return show(moveCard(s, this.lib.folders(g, u)));
      }
      case "mv": {
        if (!i.isStringSelectMenu() || !arg) return;
        const to = folderFrom(i.values[0]);
        this.lib.move(g, u, arg, to ?? null);
        return page(to, 0);
      }
      case "mvnew":
        if (i.isButton()) return void (await i.showModal(textModal(`lib:mvnewm:${arg}`, "New folder", "Folder name", "Workouts")));
        return;
      case "mvnewm": {
        if (!i.isModalSubmit() || !arg) return;
        const name = this.lib.addFolder(g, u, i.fields.getTextInputValue("v"));
        this.lib.move(g, u, arg, name);
        return page(name, 0);
      }
      case "del": {
        const s = arg ? this.lib.get(g, u, arg) : null;
        if (arg) this.lib.remove(g, u, arg);
        return s ? page(s.folder, 0) : show(this.home(g, u));
      }
      case "ren": {
        const f = folderFrom(arg);
        if (f && i.isButton()) return void (await i.showModal(textModal(`lib:renm:${arg}`, "Rename folder", "New name", f, f)));
        return;
      }
      case "renm": {
        const f = folderFrom(arg);
        if (!f || !i.isModalSubmit()) return;
        return page(this.lib.renameFolder(g, u, f, i.fields.getTextInputValue("v")), 0);
      }
      case "rmf": {
        const f = folderFrom(arg);
        if (f) this.lib.removeFolder(g, u, f);
        return show(this.home(g, u));
      }
      case "forget":
        return show({
          embeds: [new EmbedBuilder().setColor(0x99aab5).setTitle("🗑️ Delete your whole library?").setDescription(`All ${n(this.lib.count(g, u))} saves and your folders go. Your posts in the server stay. You can import again any time.`)],
          components: [row(btn("lib:forgetyes", "Yes, delete it", "🗑️", ButtonStyle.Danger), btn("lib:home", "Keep it", "🔖"))],
        });
      case "forgetyes": {
        const gone = this.lib.forget(g, u);
        this.setSort(g, u, false);
        return show({ embeds: [new EmbedBuilder().setColor(0x99aab5).setTitle(`Deleted ${n(gone)} saves`).setDescription("Your library is empty. `/saves` starts a new one.")], components: [] });
      }
    }
  }

  // ── background ──

  /** Once a minute: read a few captions, make vectors for a batch, and sort for people who asked. */
  async tick(): Promise<void> {
    if (this.busy || Date.now() < this.pausedUntil) return;
    this.busy = true;
    try {
      await this.readSome();
      await this.embedSome();
      await this.sortSome();
    } catch (e) {
      if (e instanceof QuotaError) this.pausedUntil = Date.now() + 15 * 60_000;
      else this.d.log("saves library error", e);
    } finally {
      this.busy = false;
    }
  }

  /** Captions from Instagram's preview tags, 4 a minute so Instagram doesn't mind. */
  private async readSome(): Promise<void> {
    if (Date.now() < this.readPausedUntil) return;
    const batch = this.lib.toRead(4);
    let failed = 0;
    for (const s of batch) {
      try {
        const page = await readPage(s.url);
        const c = captionFrom(page.title, page.description);
        this.lib.setRead(s, c.caption, c.author);
        this.readFails.delete(s.code);
      } catch {
        failed++;
        const tries = (this.readFails.get(s.code) ?? 0) + 1;
        this.readFails.set(s.code, tries);
        if (tries >= 3) {
          this.lib.setRead(s, "", "");
          this.readFails.delete(s.code);
        }
      }
    }
    // Every one failed: Instagram is turning us away for now. Try again in an hour.
    if (batch.length && failed === batch.length) this.readPausedUntil = Date.now() + 3_600_000;
  }

  private async embedSome(): Promise<void> {
    if (!this.d.brain.embed) return;
    const batch = this.lib.toEmbed(100);
    if (!batch.length) return;
    const vs = await embed(this.d.brain, batch.map(saveText), "document");
    if (!vs) return;
    batch.forEach((s, k) => vs[k] && this.lib.setEmbedding(s, vs[k]!));
  }

  private async sortSome(): Promise<void> {
    for (const key of this.sorters()) {
      const [g, u] = key.split(":") as [string, string];
      const batch = this.lib.unsortedRead(g, u, 40);
      if (!batch.length) continue;
      const picks = await sortIntoFolders(this.d.brain, batch, this.lib.folderNames(g, u));
      for (const [code, folder] of picks) this.lib.move(g, u, code, folder);
      this.lib.markSorted(g, u, batch.map((s) => s.code));
      return; // one AI call a minute is plenty
    }
  }
}
