// Guided setup cards: what you see right after you pick something in the routines menu.
// Every feature opens a clean card with buttons, so setting it up is tapping, not reading.
// Pure: builds embeds and buttons. bot.ts does the Discord side (button "su:" ids).
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder, type APIEmbedField } from "discord.js";
import { birthdayLabel } from "./life/ui.js";

export const ORANGE = 0xff6f3c;
type Row = ActionRowBuilder<ButtonBuilder> | ActionRowBuilder<StringSelectMenuBuilder>;
export interface Card {
  content?: string;
  embeds: EmbedBuilder[];
  components: Row[];
}

const btn = (id: string, label: string, emoji: string | null, style = ButtonStyle.Secondary) => {
  const b = new ButtonBuilder().setCustomId(id.slice(0, 100)).setLabel(label.slice(0, 80)).setStyle(style);
  if (emoji) b.setEmoji(emoji);
  return b;
};
const row = (...b: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(b);

/** The footer every setup card shares, so they read as one family. */
const FOOT = { text: "Dodo · tap a button to change anything, any time" };

// ───────────────────────── birthdays ─────────────────────────

export const LEAD_CHOICES: { days: number; label: string }[] = [
  { days: 0, label: "On the day" },
  { days: 1, label: "1 day before" },
  { days: 3, label: "3 days before" },
  { days: 7, label: "1 week before" },
  { days: 14, label: "2 weeks before" },
];
/** Out of the box: the day before (time to text or grab a card) and the day itself. */
export const DEFAULT_LEADS = [1, 0];

export function parseLeads(raw: string | null | undefined): number[] {
  if (!raw) return [...DEFAULT_LEADS];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) {
      const ok = [...new Set(v.map(Number).filter((n) => LEAD_CHOICES.some((c) => c.days === n)))].sort((a, b) => b - a);
      if (ok.length) return ok;
    }
  } catch {
    /* fall through */
  }
  return [...DEFAULT_LEADS];
}

/** "1 day before and on the day". */
export function leadsLabel(leads: number[]): string {
  const parts = [...leads].sort((a, b) => b - a).map((d) => LEAD_CHOICES.find((c) => c.days === d)?.label.toLowerCase() ?? `${d} days before`);
  if (parts.length <= 1) return parts[0] ?? "on the day";
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** The reminder line for one birthday, `inDays` away. */
export function birthdayReminder(name: string, label: string, inDays: number): string {
  if (inDays === 0) return `🎂 **Today is ${name}'s birthday!** Send them some love.`;
  if (inDays === 1) return `🎂 **${name}'s birthday is tomorrow** (${label}). Today's the day to grab a card or plan a text.`;
  if (inDays === 7) return `🎂 **${name}'s birthday is in a week** (${label}).`;
  return `🎂 **${name}'s birthday is in ${inDays} days** (${label}).`;
}

export interface PersonRow {
  key: string;
  name: string;
  month: number;
  day: number;
  inDays: number;
}

/** "in 12 days" / "tomorrow" / "today 🎉". */
export function inDaysLabel(n: number): string {
  return n === 0 ? "today 🎉" : n === 1 ? "tomorrow" : `in ${n} days`;
}

export function birthdayCard(guildId: string, people: PersonRow[], leads: number[], note?: string): Card {
  const shown = [...people].sort((a, b) => a.inDays - b.inDays).slice(0, 15);
  const list = shown.length
    ? shown.map((p) => `🎈 **${p.name}** · ${birthdayLabel(p)} · _${inDaysLabel(p.inDays)}_`).join("\n") + (people.length > shown.length ? `\n…and ${people.length - shown.length} more` : "")
    : "_Nobody yet._ Tap **Add a person** to start. It takes 5 seconds.";
  const embed = new EmbedBuilder()
    .setColor(0xf47fff)
    .setTitle("🎂 Birthday reminders")
    .setDescription(note ? `${note}\n\u200b` : "Add the people you care about. I'll DM you so you never miss one.\n\u200b")
    .addFields(
      { name: `People (${people.length})`, value: list.slice(0, 1024) },
      { name: "⏰ I'll remind you", value: `${leadsLabel(leads)[0]!.toUpperCase()}${leadsLabel(leads).slice(1)}, by DM, in the morning.` },
    )
    .setFooter({ text: "Tip: you can also just say \"Mom's birthday is March 3\" in any channel" });
  const buttons = row(
    btn(`su:bd:add:${guildId}`, "Add a person", "➕", ButtonStyle.Success),
    btn(`su:bd:when:${guildId}`, "Change reminders", "⏰"),
    ...(people.length ? [btn(`su:bd:rm:${guildId}`, "Remove someone", "🗑️")] : []),
    btn(`su:bd:done:${guildId}`, "Done", "✅", ButtonStyle.Primary),
  );
  return { embeds: [embed], components: [buttons] };
}

/** Multi-pick of when to be reminded. */
export function leadsMenu(guildId: string, leads: number[]): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`su:bdlead:${guildId}`)
      .setPlaceholder("When should I remind you? Pick any")
      .setMinValues(1)
      .setMaxValues(LEAD_CHOICES.length)
      .addOptions(LEAD_CHOICES.map((c) => ({ label: c.label, value: String(c.days), default: leads.includes(c.days) }))),
  );
}

export function removeMenu(guildId: string, people: PersonRow[]): ActionRowBuilder<StringSelectMenuBuilder> {
  const opts = people.slice(0, 25).map((p) => ({ label: `${p.name} · ${birthdayLabel(p)}`.slice(0, 100), value: p.key.slice(0, 100) }));
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(`su:bdrm:${guildId}`).setPlaceholder("Who should I remove?").setMinValues(1).setMaxValues(opts.length).addOptions(opts),
  );
}

// ───────────────────────── the other features ─────────────────────────

export interface FeatureInfo {
  /** Evening check-in hour shown as a Discord time, like <t:…:t>. */
  evening: string;
  morning: string;
  presenceOn: boolean;
  /** For printout: "evening" | "morning". */
  printWhen?: string;
  /** For quizit / quote: the hour it comes at, shown as a Discord time. */
  dailyAt?: string;
  /** For quizit: how many of your own saved words I can quiz you on. */
  ownWords?: number;
  /** For quote: how many quotes you've saved. */
  quotes?: number;
  /** For fitbit: the Google sign-in link, and what's synced so far. */
  fitbitUrl?: string;
  fitbitConnected?: boolean;
  fitbitLast?: string;
  /** For printout: where it goes. */
  printWhere?: "dm" | "channel" | "both";
  printChannel?: string;
  /** For printout: the four-page Dodo Daily, or the classic sheet. */
  printEdition?: "daily" | "classic";
}

interface CardSpec {
  color: number;
  title: string;
  what: string;
  steps: string[];
  buttons: ButtonBuilder[];
  /** A second row, for a setting picked with one tap. */
  extra?: ButtonBuilder[];
}

/** Numbered steps read faster than a paragraph. */
const numbered = (steps: string[]) => steps.map((s, k) => `**${k + 1}.** ${s}`).join("\n");

function spec(key: string, g: string, f: FeatureInfo): CardSpec | null {
  switch (key) {
    case "checkins":
      return {
        color: 0xffd15c,
        title: "🌅 Morning & evening check-ins",
        what: `Twice a day (${f.morning} and ${f.evening}) I DM you a short list. Tap what you did. That's it.`,
        steps: ["I've started you with 3 tiny habits: 💧 water, 🏃 a short workout, 🧹 a home reset.", "Tap **See my habits** to swap any of them.", "Once these feel easy, I'll offer one more. Never more than you want."],
        buttons: [btn(`su:ci:board:${g}`, "See my habits", "📋", ButtonStyle.Primary), btn(`su:ci:now:${g}`, "Send one now", "📬")],
      };
    case "screen":
      return {
        color: 0x3498db,
        title: "📱 Screen time",
        what: `Each evening at ${f.evening} I'll ask for one screenshot. I read the numbers and chart your week.`,
        steps: ["Tap your phone below. I'll show you exactly where the screen is.", "Take a screenshot of it and send it to me here.", "That's the whole routine. Only you see it."],
        buttons: [btn("st:dev:iphone", "iPhone", "🍎", ButtonStyle.Primary), btn("st:dev:android", "Android", "🤖", ButtonStyle.Primary)],
      };
    case "games":
      return {
        color: 0x9b59b6,
        title: "🎮 Game time",
        what: "I notice when Discord shows you playing, and for how long. Nothing to log by hand.",
        steps: [
          "In Discord: **User Settings → Activity Privacy → Share my activity** must be on.",
          ...(f.presenceOn ? [] : ["⚠️ The server owner also needs **Presence Intent** on in the Discord Developer Portal."]),
          "Play something. Tap **This week** any time to see your hours. A summary lands on Sundays.",
        ],
        buttons: [btn(`su:gm:week:${g}`, "This week", "📊", ButtonStyle.Primary), btn(`su:gm:limit:${g}`, "Nudge me after 2 hours", "⏱️")],
      };
    case "printout": {
      const morning = f.printWhen === "morning";
      const where = f.printWhere ?? "dm";
      const chan = f.printChannel ?? "#daily-printout";
      const daily = f.printEdition === "daily";
      const pick = (w: "dm" | "channel" | "both", label: string, emoji: string) => btn(`su:pr:where:${g}:${w}`, `${where === w ? "✓ " : ""}${label}`, emoji, where === w ? ButtonStyle.Success : ButtonStyle.Secondary);
      return {
        extra: [pick("dm", "My DMs", "📬"), pick("channel", chan, "📺"), pick("both", "Both", "✨")],
        color: 0x95a5a6,
        title: daily ? "🦤 Dodo Daily" : "🖨️ Daily printout",
        what: daily
          ? `Your own four-page paper, every ${morning ? `morning at ${f.morning}` : `evening at ${f.evening}`}: a planner with your goals and plans, a news page, a story with a word hunt from your saved words, and a page of games with the answers under the fold.`
          : `A one-page PDF of your day, by DM every ${morning ? `morning at ${f.morning}` : `evening at ${f.evening}`}: your day on the front, news and puzzles on the back.`,
        steps: [
          `**Where should it go?** Tap below: your DMs, a private ${chan} channel just for you, or both. Now: **${where === "dm" ? "DMs" : where === "channel" ? chan : "both"}**.`,
          `Tap **Send a sample** to see one right now. Open it → Share → Print, double-sided${daily ? " (flip on the long edge)" : ""}.`,
          daily ? "Prefer the old one-page sheet? Tap **Classic sheet**. `/printout sources` shows what your paper reads." : "Want more? Tap **Try Dodo Daily** for a four-page paper made from your goals, saves and plans.",
          `Rather read it with coffee? Tap **${morning ? "Evenings instead" : "Mornings instead"}**.`,
        ],
        buttons: [
          btn(`su:pr:now:${g}`, "Send a sample", "📄", ButtonStyle.Primary),
          btn(`su:pr:edition:${g}:${daily ? "classic" : "daily"}`, daily ? "Classic sheet" : "Try Dodo Daily", daily ? "🖨️" : "🦤"),
          btn(`su:pr:${morning ? "evening" : "morning"}:${g}`, morning ? "Evenings instead" : "Mornings instead", morning ? "🌙" : "☀️"),
        ],
      };
    }
    case "quizit":
      return {
        color: 0x1abc9c,
        title: "🧩 Quizit · word of the day",
        what: `Every day at ${f.dailyAt ?? f.morning} I DM you a definition. You type the word.`,
        steps: [
          f.ownWords ? `I'll mostly quiz you on **your own words** (${f.ownWords} saved in your learning channels), plus some good new ones.` : "Save words anywhere (like \"new word: laconic, using few words\") and I'll start quizzing you on yours. Until then, I pick good ones.",
          "Tap **Answer** and type it. Stuck? **Hint** shows the first letter.",
          "Tap **Try one now** to see how it works.",
        ],
        buttons: [btn(`su:qz:now:${g}`, "Try one now", "🧩", ButtonStyle.Primary), btn(`su:time:${g}:quizit`, "Change time", "⏰")],
      };
    case "quote":
      return {
        color: 0xe67e22,
        title: "💬 Quote of the day",
        what: `Every day at ${f.dailyAt ?? f.morning} I pick one quote ${f.quotes ? `from the ${f.quotes} you saved` : "you saved"} and tell you how to use it that day.`,
        steps: [
          "Each one comes with what it means, one way to use it today, and a question to sit with.",
          f.quotes ? "Keep saving quotes in your quotes channel. New ones join the mix." : "Save a few quotes in your quotes channel first. I'll use good ones until then.",
          "Tap **Send one now** to try it.",
        ],
        buttons: [btn(`su:qt:now:${g}`, "Send one now", "💬", ButtonStyle.Primary), btn(`su:time:${g}:quote`, "Change time", "⏰")],
      };
    case "fitbit":
      if (f.fitbitConnected)
        return {
          color: 0x00b0b9,
          title: "⌚ Fitbit sync",
          what: `Connected. Every hour I read your steps, sleep and weight.${f.fitbitLast ? `\nLast sync: **${f.fitbitLast}**` : ""}`,
          steps: ["Weigh in or wake up, and it's logged for you. If it's already synced, I won't ask that check-in.", "Steps show up on your printout and Sunday recap.", "Tap **Sync now** if you just synced your watch.", ...(f.fitbitUrl ? [`To reconnect, **[open the Google sign-in](${f.fitbitUrl})** again, then tap **Reconnect** and paste the address.`] : [])],
          buttons: [btn(`su:fb:sync:${g}`, "Sync now", "🔄", ButtonStyle.Primary), btn(`su:fb:paste:${g}`, "Reconnect", "🔗")],
        };
      return {
        color: 0x00b0b9,
        title: "⌚ Fitbit sync",
        what: "Connect your Fitbit once and I'll log steps, sleep and weight for you. Takes about a minute.",
        steps: [
          f.fitbitUrl ? `**[Open the Google sign-in](${f.fitbitUrl})** and pick the Google account your Fitbit uses.` : "Open the Google sign-in link.",
          "Tap **Allow**. You'll land on a page that says it can't be reached. That's expected.",
          "Copy that page's whole address (it starts with `http://localhost`), tap **Paste the link** and paste it.",
        ],
        buttons: [btn(`su:fb:paste:${g}`, "Paste the link", "🔗", ButtonStyle.Primary)],
      };
    default:
      return null;
  }
}

/** The "you're set up" card for a Dodo feature. Every one ends with a Stop button. */
export function featureCard(key: string, guildId: string, f: FeatureInfo): Card | null {
  const s = spec(key, guildId, f);
  if (!s) return null;
  const embed = new EmbedBuilder()
    .setColor(s.color)
    .setTitle(`${s.title} is on`)
    .setDescription(`${s.what}\n\u200b`)
    .addFields({ name: "Get set up", value: numbered(s.steps).slice(0, 1024) })
    .setFooter(FOOT);
  const rows = [row(...s.buttons, btn(`su:off:${guildId}:${key}`, "Turn off", null))];
  if (s.extra?.length) rows.push(row(...s.extra));
  return { embeds: [embed], components: rows };
}

/** A small, calm card for when something is switched off. */
export function offCard(title: string, line: string): Card {
  return { embeds: [new EmbedBuilder().setColor(0x99aab5).setTitle(title).setDescription(line)], components: [] };
}

// ───────────────────────── daily check-ins (weight, sleep…) ─────────────────────────

export interface TrackerCardInput {
  emoji: string;
  name: string;
  question: string;
  at: string;
  example: string;
  late: boolean;
  channelId: string | null;
  color: number;
}

export function trackerCard(t: TrackerCardInput): EmbedBuilder {
  const fields: APIEmbedField[] = [
    { name: "⏰ When", value: `Every day at **${t.at}**`, inline: true },
    { name: "📍 Logged in", value: t.channelId ? `<#${t.channelId}>` : "Our DMs (private)", inline: true },
    { name: "✍️ How to answer", value: `Reply to me like \`${t.example}\`, or tap a button.` },
  ];
  return new EmbedBuilder()
    .setColor(t.color)
    .setTitle(`${t.emoji} ${t.name} is on`)
    .setDescription(
      [`I'll DM you: _${t.question}_`, "", t.late ? "Today's time has passed, so I'll start tomorrow. Already done today? Tap **Log now**." : "Logged before I ask? Then I won't message you that day."].join("\n"),
    )
    .addFields(fields)
    .setFooter(FOOT);
}

// ───────────────────────── daily time pick (quizit / quote) ─────────────────────────

export const DAILY_HOURS = [7, 8, 9, 12, 15, 18, 20, 21];

export function hourLabel(h: number): string {
  const ampm = h < 12 ? "am" : "pm";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${ampm}`;
}

export function hourMenu(guildId: string, key: string, current: number): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`su:hour:${guildId}:${key}`)
      .setPlaceholder("Pick a time")
      .addOptions(DAILY_HOURS.map((h) => ({ label: hourLabel(h), value: String(h), default: h === current }))),
  );
}
