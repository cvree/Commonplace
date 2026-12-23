// The #welcome-to-dodo channel, the FAQ behind /help, and the setup checklist in /status. The walkthrough itself is guide.ts.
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
      q: "How do I get set up?",
      a: "Type `/guide`. It walks you through every feature one at a time and sets each one up with you right there: reminders, habits, game time, screen time, calendar and more. Skip anything, go back any time, and **Finish later** saves your place.",
      keys: ["started", "start", "begin", "guide", "tour", "walkthrough", "learn", "new", "onboarding", "tutorial"],
    },
    {
      q: "Can I just tell Dodo what to do?",
      a: `Yes. DM me, post in ${ch(ids, "ask")}, @ me, or use \`/dodo say:\`, in plain words: "print my paper", "what did I eat yesterday", "turn on screen time", "log weight 178.6 at 7am", "my game time this week", "how was my week". \`/dodo\` on its own shows every feature as a button. In a channel other people can see, I answer with a **Do it** button so the result stays private.`,
      keys: ["tell", "plain", "words", "commands", "command", "menu", "buttons", "panel", "dodo", "do", "say", "type"],
    },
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
      a: `52 small routines across 7 life areas. Turn them on with \`/guide\` or \`/checkin life start\`; a morning and evening check-in arrives in ${ch(ids, "today")} (or by DM) with tap-to-check buttons. \`/checkin life board\` shows them all, with this week's check-offs.`,
      keys: ["checkin", "check-in", "habit", "habits", "life", "systems", "morning", "evening"],
    },
    {
      q: "How do I pick roles and daily check-ins?",
      a: "Scroll to **Pick your routines** at the bottom of this channel and tap an emoji, like picking roles in a game. Each one gives you a role and switches something on: ⚖️ weight, 😴 sleep, 💧 water, 💊 meds, 🏃 workout, 🌤️ mood, 📓 one line a day, plus Dodo extras like screen time and game time. I DM you once a day with the question, with one-tap answers (your number, 1-10, yes/no, when), and log it in its own channel. **Log before I ask and I won't message you that day.** Tap ➕ to make your own (it becomes a role anyone can pick). Tap again to drop one. `/checkin list` shows yours.",
      keys: ["role", "roles", "pick", "weight", "sleep", "water", "meds", "vitamins", "track", "log", "checkin", "check-in", "routine", "routines", "custom"],
    },
    {
      q: "What's the weekly recap?",
      a: "Every Sunday Dodo posts your week in #weekly-recap: your weight line and other trends (with last week to compare), habits, screen time and game time, then **what went well** and **what slipped**. No streaks. `/recap now` posts it any day. A new #weekly-recap is only visible to the people it's for.",
      keys: ["recap", "weekly", "week", "sunday", "trend", "trends", "summary", "slipped", "progress"],
    },
    {
      q: "Can Dodo track my game time?",
      a: "Yes, if you opt in with `/games on` (or in `/guide`). Dodo notes when Discord shows you playing a game and when you stop. `/games week` shows your hours, and they're in your Sunday recap in #weekly-recap (only when you're the only one who can see that channel, unless you say `/recap share on`). `/games off` stops it and `/games forget` deletes it.",
      keys: ["game", "games", "gaming", "play", "playing", "hours", "steam", "valorant", "presence"],
    },
    {
      q: "Can Dodo track my phone screen time?",
      a: "Yes. Phones don't let apps read it, so once a day you send Dodo a screenshot of your Screen Time (iPhone) or Digital Wellbeing (Android) screen and it reads the total and top apps for you. Start with `/screentime on`: it shows you where to tap, step by step, and DMs you a reminder each evening. `/screentime week` shows a chart, `/screentime goal` sets a daily goal. Only you see it.",
      keys: ["screen", "screentime", "phone", "iphone", "android", "wellbeing", "screenshot", "instagram", "tiktok", "apps"],
    },
    {
      q: "Can Dodo count my calories and protein?",
      a: "Yes. Post what you ate in any channel Dodo reads, starting with the date, like `12.19 food 10am 2 slices bacon, 1 delmonico 0.75lb steak, 950cal 80g protein`. Numbers are optional: a photo of the package works, and Dodo estimates the rest. Then `/macro 12.19` shows that day's calories, protein, sugar, carbs, fat, fiber, sodium, protein per lb of bodyweight, your eating window and how it compares with your usual. A date with no year means the most recent one (this year's, once it has happened). Only you see it unless you pick `share`.",
      keys: ["macro", "macros", "food", "calories", "calorie", "protein", "sugar", "diet", "nutrition", "eat", "ate", "meal"],
    },
    {
      q: "Can I see my whole day in one place?",
      a: "`/timeline` shows your day in time order: habits you ticked, things you saved, reminders, calendar, games and screen time. `/timeline day: yesterday` works too. Only you see it.",
      keys: ["timeline", "day", "today", "yesterday", "what did i do", "summary", "diary"],
    },
    {
      q: "Can I print my day?",
      a: "`/printout` makes a PDF for one double-sided sheet: your day and tomorrow on the front; the week's big news, a sudoku, a word search made from your day, a riddle and a joke on the back (yesterday's answers are upside down at the bottom). Sundays get a second sheet with your week. Open it, tap Share → Print, choose double-sided. `/printout schedule every_day` sends one by DM every evening or morning.",
      keys: ["print", "printout", "printable", "paper", "pdf", "puzzle", "sudoku", "news", "newspaper"],
    },
    {
      q: "Who can see my stuff?",
      a: "Answers never show anyone something from a channel they can't open. Each person's 🔒 journal is private. Game time, screen time and your timeline are only ever shown to you: your Sunday recap includes them only when #weekly-recap is yours alone, or you turn on `/recap share`.",
      keys: ["privacy", "private", "see", "partner", "secret", "visible", "who"],
    },
    {
      q: "What do the channel modes mean?",
      a: "🧠 **full**: saved, searchable, read by the AI. 🔐 **save-only**: saved and keyword-searchable, never sent to the AI. 🚫 **off**: ignored, and anything saved is deleted. Change one with `/server mode`; see all with `/server modes`.",
      keys: ["mode", "modes", "full", "save-only", "off", "ai", "ignore"],
    },
    {
      q: "What happens with links and reels?",
      a: `Share a YouTube, Instagram or TikTok link (or an article) and a minute later you get 3 plain takeaways and a "worth it?" line. On iPhone: Share → Discord → ${ch(ids, "inbox")}.`,
      keys: ["link", "links", "reel", "reels", "youtube", "instagram", "tiktok", "video", "article", "summary"],
    },
    {
      q: "Can Dodo keep my Instagram saves?",
      a: `Yes. Share any post or reel to ${ch(ids, "inbox")} and it lands in your saves library too. To bring over everything you've saved before, \`/saves\` walks you through Instagram's download (tick **Saved**, pick **JSON**) and you send Dodo the file once. Your Instagram collections become folders, "Sort into folders for me" files the rest, and \`/saves find: that pasta reel\` searches by meaning. Only you see your saves.`,
      keys: ["instagram", "insta", "saved", "saves", "save", "reels", "collections", "folders", "bookmarks", "library", "ig"],
    },
    {
      q: "Can it track numbers like sleep or skin?",
      a: "Post them plainly: \"slept 7h\", \"skin 6/10\", \"2L water\". You'll see 📈, and `/checkin chart` graphs them. They show up in the Sunday review too.",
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
      a: "`/server plan` shows a preview of a tidier layout first; nothing changes until you tap Do it. `/server undo` puts it back.",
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
    "Tap **Start the guide** below: I'll show you each feature and set it up with you as we go. Skip anything; everything can be changed later.",
    "**Pick your routines** at the bottom of this channel: tap an emoji to get its role and a daily check-in by DM.",
  ].join("\n");

  const placeLines = [
    ["inbox", "Drop anything. Dodo sorts it and copies it to its home channel."],
    ["ask", "Ask about anything you've saved. You can also DM Dodo or @mention it."],
    ["today", `Your check-ins at ${ctx.morningHour}:00 and ${ctx.eveningHour}:00, with tap-to-check habits.`],
    ["weekly-review", "Every Sunday: what you logged, charts, birthdays and what's coming up."],
    ["weekly-recap", "Every Sunday: your own week in numbers. Weight and other trends, habits, what went well and what slipped."],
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
  const faqPost = ["## FAQ", ...items.map((it) => `**${it.q}**\n${it.a}`), "", "More questions? `/guide question:` followed by your question, or ask in " + ch(ids, "ask") + "."].join("\n\n");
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
    new ButtonBuilder().setCustomId(`gd:start:${guildId}`).setLabel("Start the guide").setEmoji("🚀").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`tour:faq:go:${guildId}`).setLabel("FAQ").setEmoji("❓").setStyle(ButtonStyle.Secondary),
  );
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
