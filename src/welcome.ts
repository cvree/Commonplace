// The #welcome-to-dodo channel, the FAQ behind /help, the button tour, and the setup checklist in /status.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";

export const WELCOME_CHANNEL = "welcome-to-dodo";

export interface FaqItem {
  q: string;
  a: string;
  /** Extra words people use when asking this. */
  keys: string[];
}

/** Channel name → id, so posts can link channels that exist. */
export type ChannelIds = Map<string, string>;

function ch(ids: ChannelIds, name: string): string {
  const id = ids.get(name);
  return id ? `<#${id}>` : `#${name}`;
}

export function faq(ids: ChannelIds = new Map()): FaqItem[] {
  return [
    {
      q: "Where do I post things?",
      a: `Anywhere Dodo can read. ${ch(ids, "inbox")} is the catch-all: drop a thought, a link, a photo, and Dodo files it and copies it to its home channel.`,
      keys: ["post", "save", "where", "drop", "put", "inbox"],
    },
    {
      q: "How do I find something I saved?",
      a: `Ask in ${ch(ids, "ask")}, @mention Dodo, or DM it: "what was that pasta reel?" Answers link to the original message and say when you saved it. Time words work too: "what did I save last weekend?"`,
      keys: ["find", "search", "look", "remember", "ask", "question", "where is"],
    },
    {
      q: "It filed something wrong. How do I fix it?",
      a: "Reply to Dodo's card in plain words (\"no, that's for Mom\"). React ❌ to undo the filing completely.",
      keys: ["wrong", "fix", "undo", "mistake", "correct", "filed", "move"],
    },
    {
      q: "How do reminders work?",
      a: "Just say it anywhere: \"remind me to call grandma Sunday 5pm\" or \"every Monday 9am take out the bins\". The ping has Done, +1 hour and Tomorrow buttons.",
      keys: ["remind", "reminder", "ping", "alarm", "snooze", "later"],
    },
    {
      q: "What are check-ins and life systems?",
      a: `52 small routines across 7 life areas. Turn them on with the tour or \`/life start\`; a morning and evening check-in arrives in ${ch(ids, "today")} (or by DM) with tap-to-check buttons. \`/life board\` shows your streaks.`,
      keys: ["checkin", "check-in", "habit", "habits", "life", "systems", "streak", "morning", "evening"],
    },
    {
      q: "Can Dodo track my game time?",
      a: "Yes, if you opt in with `/games on` (or the tour). Dodo notes when Discord shows you playing a game and when you stop. `/games week` shows your hours, and you get a weekly summary by DM. Only you see it. `/games off` stops it and `/games forget` deletes it.",
      keys: ["game", "games", "gaming", "play", "playing", "hours", "steam", "valorant", "presence"],
    },
    {
      q: "Can Dodo track my phone screen time?",
      a: "Yes. Phones don't let apps read it, so once a day you send Dodo a screenshot of your Screen Time (iPhone) or Digital Wellbeing (Android) screen and it reads the total and top apps for you. Start with `/screentime on`: it shows you where to tap, step by step, and DMs you a reminder each evening. `/screentime week` shows a chart, `/screentime goal` sets a daily goal. Only you see it.",
      keys: ["screen", "screentime", "phone", "iphone", "android", "wellbeing", "screenshot", "instagram", "tiktok", "apps"],
    },
    {
      q: "Can I see my whole day in one place?",
      a: "`/timeline` shows your day in time order: habits you ticked, things you saved, reminders, calendar, games and screen time. `/timeline day: yesterday` works too. Only you see it.",
      keys: ["timeline", "day", "today", "yesterday", "what did i do", "summary", "diary"],
    },
    {
      q: "Can I print my day?",
      a: "`/printout` makes a PDF for one double-sided sheet: your day and tomorrow on the front; the week's big news, a sudoku, a word search made from your day, a riddle and a joke on the back (yesterday's answers are upside down at the bottom). Sundays get a second sheet with your week. Open it, tap Share → Print, choose double-sided. `/printout every_day` sends one by DM every evening or morning.",
      keys: ["print", "printout", "printable", "paper", "pdf", "puzzle", "sudoku", "news", "newspaper"],
    },
    {
      q: "Who can see my stuff?",
      a: "Answers never show anyone something from a channel they can't open. Each person's 🔒 journal is private. Game time, screen time and your timeline are only ever shown to you.",
      keys: ["privacy", "private", "see", "partner", "secret", "visible", "who"],
    },
    {
      q: "What do the channel modes mean?",
      a: "🧠 **full**: saved, searchable, read by the AI. 🔐 **save-only**: saved and keyword-searchable, never sent to the AI. 🚫 **off**: ignored, and anything saved is deleted. Change one with `/mode`; see all with `/modes`.",
      keys: ["mode", "modes", "full", "save-only", "off", "ai", "ignore"],
    },
    {
      q: "What happens with links and reels?",
      a: `Share a YouTube, Instagram or TikTok link (or an article) and a minute later you get 3 plain takeaways and a "worth it?" line. On iPhone: Share → Discord → ${ch(ids, "inbox")}.`,
      keys: ["link", "links", "reel", "reels", "youtube", "instagram", "tiktok", "video", "article", "summary"],
    },
    {
      q: "Can it track numbers like sleep or skin?",
      a: "Post them plainly: \"slept 7h\", \"skin 6/10\", \"2L water\". You'll see 📈, and `/chart` graphs them. They show up in the Sunday review too.",
      keys: ["number", "numbers", "track", "sleep", "skin", "chart", "graph", "weight", "mood"],
    },
    {
      q: "How do I connect Google Calendar?",
      a: "`/calendar connect` with your Gmail address, after sharing your calendar with Dodo's robot address (the command tells you which). Events you mention get an \"Add to Google Calendar\" button, and your week shows up in the review.",
      keys: ["calendar", "google", "event", "events", "schedule", "gmail"],
    },
    {
      q: "Can I use Dodo from the Gemini app or Claude?",
      a: "Yes, through the connector (set up once on the server, see docs/SETUP.md step 6). Then ask \"what did I save about retinol?\" or \"save a summary of this chat to my Discord\".",
      keys: ["gemini", "claude", "connector", "app", "phone", "mcp", "chatgpt"],
    },
    {
      q: "Is it free? What's the AI limit?",
      a: "Yes. Dodo runs on Gemini's free tier and paces itself. `/status` shows how many AI requests are left today; on a heavy day, filing waits until after midnight Pacific. Nothing is lost.",
      keys: ["free", "cost", "limit", "quota", "budget", "money", "requests"],
    },
    {
      q: "How do I reorganize the server?",
      a: "`/setup` (or `/garden plan`) shows a preview of a tidier layout first; nothing changes until you tap Do it. `/garden undo` puts it back.",
      keys: ["organize", "reorganize", "setup", "garden", "channels", "layout", "tidy", "clean"],
    },
  ];
}

const WORD = /[\p{L}\p{N}'-]+/gu;
const SKIP = new Set("a an the i do does how can my me is it to of and or what where who why when you your with for on in dodo".split(" "));

/** The FAQ entries that best match a question, best first. No AI needed. */
export function findFaq(question: string, items: FaqItem[] = faq()): FaqItem[] {
  const words = (question.toLowerCase().match(WORD) ?? []).filter((w) => !SKIP.has(w));
  if (!words.length) return [];
  const scored = items.map((it) => {
    const keys = new Set(it.keys.flatMap((k) => k.toLowerCase().split(" ")));
    const inQ = new Set((it.q.toLowerCase().match(WORD) ?? []).filter((w) => !SKIP.has(w)));
    let score = 0;
    for (const w of words) {
      const stem = w.replace(/(ing|es|s)$/, "");
      if (keys.has(w) || [...keys].some((k) => k.replace(/(ing|es|s)$/, "") === stem)) score += 2;
      else if (inQ.has(w)) score += 1;
    }
    return { it, score };
  });
  return scored
    .filter((s) => s.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((s) => s.it);
}

export interface WelcomeContext {
  ids: ChannelIds;
  morningHour: number;
  eveningHour: number;
}

/** The pinned posts of #welcome-to-dodo, in order. Kept up to date by editing them in place. */
export function welcomePosts(ctx: WelcomeContext): string[] {
  const { ids } = ctx;
  const intro = [
    "# 🦤 Welcome to Dodo",
    "Dodo is this server's memory. Post anything (a thought, a reel, a gift idea, a photo) and it **files it**, **summarizes links**, **reminds you**, and **answers questions** with links back to the original message and the date you saved it.",
    "",
    "**No commands needed.** Watch for the emoji reaction: that means it's filed.",
    "Tap **Start the tour** below for a 1-minute setup. Everything there can be changed later.",
  ].join("\n");

  const placeLines = [
    ["inbox", "Drop anything. Dodo sorts it and copies it to its home channel."],
    ["ask", "Ask about anything you've saved. You can also DM Dodo or @mention it."],
    ["today", `Your check-ins at ${ctx.morningHour}:00 and ${ctx.eveningHour}:00, with tap-to-check habits.`],
    ["weekly-review", "Every Sunday: what you logged, charts, birthdays and what's coming up."],
    ["reminders", "Where reminders ping you."],
  ]
    .filter(([name]) => ids.has(name!) || name === "inbox" || name === "ask")
    .map(([name, what]) => `• ${ch(ids, name!)}: ${what}`);
  const places = [
    "## Where things go",
    ...placeLines,
    "• Your 🔒 journal: private to you and Dodo.",
    "",
    "**Quick tries:** \"Mom would love a pottery class\" · \"remind me to stretch at 6pm\" · \"slept 7h\" · share a reel · \"what did I save last week?\"",
  ].join("\n");

  const items = faq(ids);
  const faqPost = ["## FAQ", ...items.map((it) => `**${it.q}**\n${it.a}`), "", "More questions? `/help` followed by your question, or ask in " + ch(ids, "ask") + "."].join("\n\n");
  // Discord caps a message at 2000 characters; split the FAQ if it grows.
  return [intro, places, ...splitPost(faqPost)];
}

/** Split long text into chunks under Discord's 2000-character limit, at blank lines. */
export function splitPost(text: string, max = 1900): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let cur = "";
  for (const block of text.split("\n\n")) {
    if (cur && cur.length + block.length + 2 > max) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n\n${block}` : block.slice(0, max);
  }
  if (cur) out.push(cur);
  return out;
}

export function welcomeButtons(guildId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`tour:1:go:${guildId}`).setLabel("Start the tour").setEmoji("🚀").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`tour:faq:go:${guildId}`).setLabel("FAQ").setEmoji("❓").setStyle(ButtonStyle.Secondary),
  );
}

// ---------- the tour ----------

export interface TourContext {
  guildId: string;
  ids: ChannelIds;
  calendarReady: boolean;
  presenceOn: boolean;
  morningHour: number;
  eveningHour: number;
}

export interface TourView {
  content: string;
  components: ActionRowBuilder<ButtonBuilder>[];
}

const TOUR_STEPS = 4;

function btn(id: string, label: string, style = ButtonStyle.Secondary, emoji?: string): ButtonBuilder {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  return emoji ? b.setEmoji(emoji) : b;
}

/** One step of the tour. Buttons carry the step, the choice and the server, so the tour also works in DMs. */
export function tourStep(step: number, ctx: TourContext, note = ""): TourView {
  const g = ctx.guildId;
  const head = (n: number, title: string) => `${note ? `${note}\n\n` : ""}**Step ${n} of ${TOUR_STEPS}: ${title}**`;
  const row = (...b: ButtonBuilder[]) => [new ActionRowBuilder<ButtonBuilder>().addComponents(...b)];
  switch (step) {
    case 1:
      return {
        content: [
          head(1, "Daily check-ins"),
          `Dodo can run small routines with you (water, workouts, focus, a weekly reset…). A check-in comes at ${ctx.morningHour}:00 and ${ctx.eveningHour}:00 with buttons to tick off what you did, and streaks show up on Sunday.`,
          "Start with the 12 basics, all 52, or skip for now.",
        ].join("\n\n"),
        components: row(
          btn(`tour:2:basic:${g}`, "12 basics", ButtonStyle.Primary, "🌱"),
          btn(`tour:2:all:${g}`, "All 52", ButtonStyle.Secondary, "🚀"),
          btn(`tour:2:skip:${g}`, "Not now"),
        ),
      };
    case 2:
      return {
        content: [
          head(2, "Game time"),
          "Want Dodo to keep track of how long you play? It notices when Discord shows you playing a game and when you stop, then shows your hours with `/games week` and DMs you a weekly summary. Only you ever see it, and you can turn it off or delete it any time.",
          ctx.presenceOn ? "" : "_Heads up: the server owner still needs to turn on **Presence Intent** in the Discord Developer Portal before this starts counting. You can opt in now._",
        ]
          .filter(Boolean)
          .join("\n\n"),
        components: row(btn(`tour:3:games:${g}`, "Track my games", ButtonStyle.Primary, "🎮"), btn(`tour:3:skip:${g}`, "Not now")),
      };
    case 3:
      return {
        content: [
          head(3, "Google Calendar"),
          ctx.calendarReady
            ? "Connect your calendar and events you mention get an **Add to Google Calendar** button, and your week shows up in the Sunday review. Run `/calendar connect` with your Gmail address in the server; it tells you exactly what to share."
            : "Calendar isn't switched on for this server yet (see docs/SETUP.md, step 5). You can skip this; everything else works without it.",
        ].join("\n\n"),
        components: row(btn(`tour:4:next:${g}`, "Next", ButtonStyle.Primary)),
      };
    default:
      return {
        content: [
          head(4, "Try it"),
          `1. Post something in ${ch(ctx.ids, "inbox")}, like "Mom would love a pottery class". Watch for 🎁.`,
          `2. Ask in ${ch(ctx.ids, "ask")}: "what gift ideas do I have?"`,
          "3. Say \"remind me to drink water in 1 hour\".",
          "",
          "That's it. `/help` answers questions any time, and `/status` shows what's connected. 🦤",
        ].join("\n"),
        components: [],
      };
  }
}

// ---------- setup checklist ----------

export interface CheckItem {
  ok: boolean;
  label: string;
  /** Nice to have: shown as ➖ instead of ⚠️ when not done. */
  optional?: boolean;
  /** How to fix it, when not ok. */
  fix?: string;
}

export function renderChecklist(items: CheckItem[]): string {
  return items.map((c) => `${c.ok ? "✅" : c.optional ? "➖" : "⚠️"} ${c.label}${!c.ok && c.fix ? ` · ${c.fix}` : ""}`).join("\n");
}
