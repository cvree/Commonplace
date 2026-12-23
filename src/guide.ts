// /guide: one walkthrough of everything Dodo does. Each chapter explains a feature in plain words
// and sets it up right there, with buttons and forms. Back, Skip, Finish later, and it picks up where you left off.
// This file only draws the screens; bot.ts does the work behind each button.
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type MessageActionRowComponentBuilder,
} from "discord.js";
import { localTime, parseTime } from "./life/guides.js";
import { localClock } from "./time.js";
import { screenGuide, type Device } from "./screentime.js";

export const CHAPTERS = ["hello", "save", "ask", "remind", "more", "checkins", "birthdays", "games", "screen", "calendar", "day", "recap", "privacy", "server", "done"] as const;
export type ChapterId = (typeof CHAPTERS)[number];

export const CHAPTER_TITLE: Record<ChapterId, string> = {
  hello: "Hi, I'm Dodo",
  save: "Saving things",
  ask: "Finding things again",
  remind: "Reminders",
  more: "Links, photos and numbers",
  checkins: "Daily check-ins and habits",
  birthdays: "Birthdays",
  games: "Game time",
  screen: "Phone screen time",
  calendar: "Google Calendar",
  day: "Your day on one page",
  recap: "Your weekly recap",
  privacy: "Who sees what",
  server: "Tidy up the server",
  done: "All done",
};

const CHAPTER_EMOJI: Record<ChapterId, string> = {
  hello: "🦤",
  save: "📥",
  ask: "🔎",
  remind: "⏰",
  more: "🔗",
  checkins: "✅",
  birthdays: "🎂",
  games: "🎮",
  screen: "📱",
  calendar: "📅",
  day: "🗓️",
  recap: "📆",
  privacy: "🔒",
  server: "🧹",
  done: "🎉",
};

export function isChapter(x: string | undefined): x is ChapterId {
  return (CHAPTERS as readonly string[]).includes(x ?? "");
}

/** What's true for this person right now, so each chapter can say "already on" and offer the right buttons. */
export interface GuideContext {
  guildId: string;
  /** Channel name → id, for links. */
  ids: Map<string, string>;
  /** Can manage channels: sees the "tidy up the server" chapter. */
  admin: boolean;
  /** The guide is open inside the server (not a DM): some server-only buttons need this. */
  inServer: boolean;
  presenceOn: boolean;
  calendarReady: boolean;
  robotEmail: string | null;
  morningHour: number;
  eveningHour: number;
  lifeOn: boolean;
  habitsOn: number;
  checkinsWhere: "today" | "dm" | "off" | null;
  /** The first habit that still needs setting up, if any. */
  nextSetup: { id: string; name: string; emoji: string } | null;
  birthdays: number;
  gamesOn: boolean;
  gameLimitMin: number;
  screenOn: boolean;
  screenGoalMin: number;
  calendarOn: boolean;
  printAuto: "evening" | "morning" | null;
  /** Which printout this person gets: the four-page Dodo Daily or the classic sheet (missing = classic). */
  paperEdition?: "daily" | "classic";
  welcomeMade: boolean;
  /** Said yes to screen time, games and DM-only check-ins in the recap even when others can see the channel. */
  recapShare?: boolean;
  /** Recap day and hour, e.g. Sunday at 18:00. */
  recapDay?: number;
  recapHour?: number;
}

/** Where the person is in the guide. Kept per person per server. */
export interface GuideProgress {
  at: ChapterId;
  done: ChapterId[];
}

export interface GuideView {
  content: string;
  components: ActionRowBuilder<MessageActionRowComponentBuilder>[];
}

/** The chapters this person gets, in order. The server chapter is only for people who can change channels. */
export function chaptersFor(ctx: Pick<GuideContext, "admin">): ChapterId[] {
  return CHAPTERS.filter((c) => c !== "server" || ctx.admin);
}

/** A chapter counts as done when its feature is already set up, even if they did it outside the guide. */
export function isSetUp(c: ChapterId, ctx: GuideContext): boolean {
  switch (c) {
    case "checkins":
      return ctx.lifeOn && ctx.habitsOn > 0;
    case "birthdays":
      return ctx.birthdays > 0;
    case "games":
      return ctx.gamesOn;
    case "screen":
      return ctx.screenOn;
    case "calendar":
      return ctx.calendarOn;
    case "day":
      return ctx.printAuto !== null;
    case "server":
      return ctx.welcomeMade;
    default:
      return false;
  }
}

export function chapterDone(c: ChapterId, ctx: GuideContext, progress: GuideProgress): boolean {
  return progress.done.includes(c) || isSetUp(c, ctx);
}

export function markDone(progress: GuideProgress, c: ChapterId): GuideProgress {
  return progress.done.includes(c) ? progress : { ...progress, done: [...progress.done, c] };
}

export function neighbour(c: ChapterId, ctx: Pick<GuideContext, "admin">, step: 1 | -1): ChapterId {
  const list = chaptersFor(ctx);
  const k = list.indexOf(c);
  return list[Math.max(0, Math.min(list.length - 1, (k < 0 ? 0 : k) + step))]!;
}

// ───────────────────────── custom ids ─────────────────────────
// gd:<action>:<guildId>[:<a>[:<b>]] — the server rides along so the guide also works in a DM.

export function gid(action: string, guildId: string, ...rest: (string | number)[]): string {
  return ["gd", action, guildId, ...rest].join(":");
}

export function parseGid(customId: string): { action: string; guildId: string; a?: string; b?: string } {
  const [, action = "", guildId = "", a, b] = customId.split(":");
  return { action, guildId, a, b };
}

// ───────────────────────── drawing ─────────────────────────

function button(id: string, label: string, style = ButtonStyle.Secondary, emoji?: string): ButtonBuilder {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label.slice(0, 80)).setStyle(style);
  return emoji ? b.setEmoji(emoji) : b;
}

function linkButton(url: string, label: string, emoji?: string): ButtonBuilder {
  const b = new ButtonBuilder().setURL(url).setLabel(label.slice(0, 80)).setStyle(ButtonStyle.Link);
  return emoji ? b.setEmoji(emoji) : b;
}

function row(...items: ButtonBuilder[]): ActionRowBuilder<MessageActionRowComponentBuilder> {
  return new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(...items.slice(0, 5));
}

function ch(ctx: GuideContext, name: string): string {
  const id = ctx.ids.get(name);
  return id ? `<#${id}>` : `#${name}`;
}

function channelUrl(ctx: GuideContext, name: string): string | null {
  const id = ctx.ids.get(name);
  return id ? `https://discord.com/channels/${ctx.guildId}/${id}` : null;
}

function bar(k: number, n: number): string {
  return "▰".repeat(k) + "▱".repeat(Math.max(0, n - k));
}

function hm(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

/** Back · Next (or Skip for now) · All steps · Finish later. */
function navRow(c: ChapterId, ctx: GuideContext, progress: GuideProgress): ActionRowBuilder<MessageActionRowComponentBuilder> {
  const g = ctx.guildId;
  const list = chaptersFor(ctx);
  const first = list.indexOf(c) <= 0;
  const done = chapterDone(c, ctx, progress);
  const nextLabel = done || !SETUP_CHAPTERS.has(c) ? "Next" : "Skip for now";
  return row(
    button(gid("go", g, neighbour(c, ctx, -1)), "Back", ButtonStyle.Secondary, "⬅️").setDisabled(first),
    button(gid("next", g, c), nextLabel, done || !SETUP_CHAPTERS.has(c) ? ButtonStyle.Success : ButtonStyle.Secondary, done || !SETUP_CHAPTERS.has(c) ? "✅" : "⏭️"),
    button(gid("menu", g), "All steps", ButtonStyle.Secondary, "📋"),
    button(gid("later", g), "Finish later", ButtonStyle.Secondary, "⏸️"),
  );
}

/** Chapters that turn something on, where "Next" without doing it is really a skip. */
export const SETUP_CHAPTERS = new Set<ChapterId>(["checkins", "birthdays", "games", "screen", "calendar", "day"]);

/** One chapter of the guide: the words, the buttons that set it up, and the way around. */
export function guideView(c: ChapterId, ctx: GuideContext, progress: GuideProgress, note = ""): GuideView {
  const g = ctx.guildId;
  const list = chaptersFor(ctx);
  const k = Math.max(0, list.indexOf(c));
  const head = `${note ? `${note}\n\n` : ""}${CHAPTER_EMOJI[c]} **${CHAPTER_TITLE[c]}** · ${k + 1} of ${list.length}  ${bar(k + 1, list.length)}`;
  const on = (text: string) => `✅ **${text}**`;
  const actions: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];
  let body: string[] = [];

  switch (c) {
    case "hello": {
      body = [
        "I'm this server's memory. You post things like you normally would, and I file them, sum up links, remind you, and find anything again later.",
        "",
        "This guide takes about 5 minutes. Each step shows you one thing and **sets it up with you right here**. Nothing is turned on unless you tap it.",
        "",
        "Use **Back** and **Skip for now** any time. **Finish later** saves your place; `/guide` brings you back to it.",
        "",
        "No commands to learn: tell me what you want in plain words (\"print my paper\", \"what did I eat yesterday\") in a DM, or type `/dodo` for every feature as a button.",
      ];
      const resume = progress.at !== "hello" && progress.at !== "done" ? progress.at : null;
      actions.push(
        row(
          ...(resume ? [button(gid("go", g, resume), `Pick up at: ${CHAPTER_TITLE[resume]}`, ButtonStyle.Primary, "▶️")] : []),
          button(gid("go", g, "save"), resume ? "Start from the top" : "Let's go", resume ? ButtonStyle.Secondary : ButtonStyle.Primary, "🚀"),
          button(gid("menu", g), "Pick a step", ButtonStyle.Secondary, "📋"),
        ),
      );
      return { content: [head, "", ...body].join("\n").slice(0, 1990), components: actions };
    }

    case "save": {
      body = [
        `**Post anything, anywhere I can read.** ${ch(ctx, "inbox")} is the catch-all: a thought, a gift idea, a photo, a link.`,
        "When I've filed it, I react with an emoji (🎁 for gifts, 🍳 for recipes…) and copy it to the channel where it belongs.",
        "",
        "**Try it now:**",
        `1. Open ${ch(ctx, "inbox")} (button below).`,
        '2. Post something like **"Mom would love a pottery class"**.',
        "3. Come back here and tap **I posted it**. I'll check.",
        "",
        "**If I file something wrong:** reply to my card in plain words (\"no, that's for Sam\"), or react ❌ to undo it.",
      ];
      const url = channelUrl(ctx, "inbox");
      actions.push(row(...(url ? [linkButton(url, "Open #inbox", "📥")] : []), button(gid("check", g, "save"), "I posted it", ButtonStyle.Primary, "👀")));
      break;
    }

    case "ask": {
      body = [
        "**Ask me about anything you've saved, in normal words.** I answer with a link to the original message and the date you saved it.",
        `Three ways: post in ${ch(ctx, "ask")}, @mention me anywhere, or DM me.`,
        "Time words work too: _\"what did I save last weekend?\"_, _\"reels from October\"_.",
        "",
        "**Try it now:** tap **Ask Dodo something** and type a question, like _\"what gift ideas do I have?\"_ Only you will see the answer.",
      ];
      actions.push(row(button(gid("modal", g, "ask"), "Ask Dodo something", ButtonStyle.Primary, "🔎")));
      break;
    }

    case "remind": {
      body = [
        "**Just say it, in any channel:** _\"remind me to call Grandma Sunday 5pm\"_ or _\"every Monday 9am take out the bins\"_.",
        "When it's time I ping you with **Done**, **+1 hour** and **Tomorrow** buttons.",
        "",
        "**Try it now:** tap **Set a reminder**, type what and when (like _6pm_, _tomorrow 9am_ or _in 2 hours_), and I'll set it.",
      ];
      actions.push(row(button(gid("modal", g, "remind"), "Set a reminder", ButtonStyle.Primary, "⏰")));
      break;
    }

    case "more": {
      body = [
        "**Links and reels:** share a YouTube, Instagram or TikTok link (or an article) and about a minute later you get 3 plain takeaways and a _worth it?_ line.",
        `• On your phone: in the app tap **Share → Discord →** ${ch(ctx, "inbox")} **→ Send**.`,
        "",
        "**Your Instagram saves:** every post or reel you share here also goes into your own saves library, in folders, found by meaning. Tap **My Instagram saves** to bring over everything you saved before (about 2 minutes to ask Instagram for the file).",
        "",
        "**Photos:** post a screenshot or photo and I read what's in it, so you can find it later by asking.",
        "",
        "**Numbers:** post them plainly, like _\"slept 7h\"_, _\"skin 6/10\"_, _\"2L water\"_. You'll see 📈, `/checkin chart` graphs them, and they show up in the Sunday review.",
        "",
        "Nothing to set up here. Try one any time.",
      ];
      actions.push(row(button("lib:home", "My Instagram saves", ButtonStyle.Secondary, "🔖")));
      break;
    }

    case "checkins": {
      if (!ctx.lifeOn || ctx.habitsOn === 0) {
        body = [
          "I can run small daily habits with you: water, a workout, focus time, a weekly reset, and more (52 in all).",
          `A check-in arrives at **${ctx.morningHour}:00** and **${ctx.eveningHour}:00** with buttons to tick off what you did. Your week shows up in the Sunday recap.`,
          "",
          "**My tip:** start with 3. Once they stick I'll suggest one more each week. Every new habit comes with a step-by-step setup.",
          "",
          "**Want me to ask about something every day,** like your weight, sleep or meds? Tap it in **Pick your routines** in the welcome channel, or `/checkin on`.",
        ];
        actions.push(
          row(
            button(gid("do", g, "life", "small"), "Start with 3", ButtonStyle.Primary, "🌱"),
            button(gid("do", g, "life", "basic"), "12 basics", ButtonStyle.Secondary, "🌿"),
            button(gid("do", g, "life", "all"), "All 52", ButtonStyle.Secondary, "🚀"),
          ),
        );
      } else {
        const where = ctx.checkinsWhere === "dm" ? "by DM" : ctx.checkinsWhere === "off" ? "nowhere (paused)" : `in ${ch(ctx, "today")}`;
        body = [
          on(`${ctx.habitsOn} habit${ctx.habitsOn === 1 ? "" : "s"} on.`) + ` Check-ins come at ${ctx.morningHour}:00 and ${ctx.eveningHour}:00, ${where}.`,
          "",
          "**Where should check-ins go?** Pick one below.",
          ctx.nextSetup
            ? `\n**Next:** ${ctx.nextSetup.emoji} **${ctx.nextSetup.name}** isn't set up yet. Tap **Set it up** and I'll walk you through it, one step at a time.`
            : "\nAll your habits are set up. `/checkin life board` shows them all.",
        ];
        const w = ctx.checkinsWhere ?? "today";
        actions.push(
          row(
            button(gid("do", g, "where", "today"), "In #today", w === "today" ? ButtonStyle.Success : ButtonStyle.Secondary, "📌"),
            button(gid("do", g, "where", "dm"), "By DM", w === "dm" ? ButtonStyle.Success : ButtonStyle.Secondary, "✉️"),
            button(gid("do", g, "where", "off"), "Pause", w === "off" ? ButtonStyle.Success : ButtonStyle.Secondary, "⏸️"),
          ),
        );
        if (ctx.nextSetup) actions.push(row(button(gid("do", g, "habit", ctx.nextSetup.id), `Set it up: ${ctx.nextSetup.name}`, ButtonStyle.Primary, "🧭")));
      }
      break;
    }

    case "birthdays": {
      body = [
        "Tell me birthdays once and I'll remind you **a week before** (with any gift ideas you've saved for that person) and **on the day**.",
        "You can also just say _\"Mom's birthday is March 3\"_ anywhere.",
        "",
        ctx.birthdays ? on(`${ctx.birthdays} birthday${ctx.birthdays === 1 ? "" : "s"} saved.`) + " Add more any time." : "**Try it now:** tap **Add birthdays** and type a few, one per line.",
      ];
      actions.push(row(button(gid("modal", g, "birthdays"), "Add birthdays", ButtonStyle.Primary, "🎂")));
      break;
    }

    case "games": {
      body = [
        "Want to see how long you play? I notice when Discord shows you playing a game and when you stop. `/games week` shows your hours and they show up in your Sunday recap.",
        "**Only you ever see it.** Turn it off or delete it any time.",
      ];
      if (!ctx.presenceOn) body.push("", "_Heads up: the server owner still needs to turn on **Presence Intent** in the Discord Developer Portal before this starts counting. You can turn it on for yourself now._");
      if (ctx.gamesOn) {
        body.push(
          "",
          on("Game time is on."),
          "**One more thing in Discord:** User Settings (⚙️) → **Activity Privacy** → turn on **Share your detected activities**. Without it I can't see what you play.",
          "",
          `**Want a nudge after a long session?** ${ctx.gameLimitMin ? `Right now: a DM after ${hm(ctx.gameLimitMin)} on one game.` : "Pick a time and I'll DM you once you've played one game that long."}`,
        );
        const lim = (m: number, label: string) => button(gid("do", g, "glimit", m), label, ctx.gameLimitMin === m ? ButtonStyle.Success : ButtonStyle.Secondary);
        actions.push(row(lim(60, "After 1 hour"), lim(120, "After 2 hours"), lim(180, "After 3 hours"), lim(0, "No nudges")));
        actions.push(row(button(gid("do", g, "games", "off"), "Turn game time off", ButtonStyle.Secondary)));
      } else {
        actions.push(row(button(gid("do", g, "games", "on"), "Track my games", ButtonStyle.Primary, "🎮")));
      }
      break;
    }

    case "screen": {
      body = [
        "Phones don't let apps read screen time, so once a day you send me a **screenshot** of your Screen Time screen and I read the total and top apps for you. You get a chart, an optional daily goal, and it shows up on your day.",
        `I DM you a reminder at ${ctx.eveningHour}:00. **Only you see your numbers.**`,
      ];
      if (ctx.screenOn) {
        body.push("", on("Screen time is on.") + (ctx.screenGoalMin ? ` Daily goal: ${hm(ctx.screenGoalMin)}.` : ""), "Want the phone steps again, or a daily goal?");
        actions.push(
          row(
            button(gid("scr", g, "iphone", 0), "iPhone steps", ButtonStyle.Secondary, "🍎"),
            button(gid("scr", g, "android", 0), "Android steps", ButtonStyle.Secondary, "🤖"),
            button(gid("modal", g, "goal"), "Type a goal", ButtonStyle.Secondary, "✍️"),
          ),
        );
        // One tap for the common goals; the form is still there for "2h 15m".
        const goals = [60, 90, 120, 150, 180, 240, 300, 360];
        actions.push(
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(gid("goalpick", g))
              .setPlaceholder(ctx.screenGoalMin ? `🎯 Daily goal: ${hm(ctx.screenGoalMin)} (tap to change)` : "🎯 Pick a daily goal")
              .addOptions([...goals.map((m) => ({ label: `${hm(m)} a day`, value: String(m), default: m === ctx.screenGoalMin })), { label: "No goal", value: "0", default: false }]),
          ),
        );
        actions.push(row(button(gid("do", g, "screen", "off"), "Stop the reminders", ButtonStyle.Secondary)));
      } else {
        body.push("", "**Which phone do you have?** I'll turn it on and show you exactly where to tap.");
        actions.push(row(button(gid("do", g, "screen", "iphone"), "iPhone", ButtonStyle.Primary, "🍎"), button(gid("do", g, "screen", "android"), "Android", ButtonStyle.Primary, "🤖")));
      }
      break;
    }

    case "calendar": {
      if (!ctx.calendarReady) {
        body = ["Calendar isn't switched on for this server yet (the server owner sets it up once: docs/SETUP.md, step 5). Everything else works without it, so let's keep going."];
      } else if (ctx.calendarOn) {
        body = [on("Your Google Calendar is connected."), "Events you mention get an **Add to Google Calendar** button, and your week shows up in the Sunday review and on your day page."];
        actions.push(row(button(gid("do", g, "cal", "off"), "Disconnect", ButtonStyle.Secondary)));
      } else {
        body = [
          "Connect your calendar and events you mention get an **Add to Google Calendar** button. Your week shows up in the Sunday review and on your day page.",
          "",
          "**Step 1: share your calendar with me** (on a computer is easiest)",
          "1. Open **calendar.google.com**.",
          "2. On the left, hover your calendar → **⋮** → **Settings and sharing**.",
          `3. Under **Share with specific people**, tap **Add people** and paste: \`${ctx.robotEmail ?? "(the robot address)"}\``,
          '4. Choose **Make changes to events**, then **Send**.',
          "",
          "**Step 2:** tap **Connect my calendar** and type your Gmail address. I'll check that I can see it.",
        ];
        actions.push(row(linkButton("https://calendar.google.com/calendar/u/0/r/settings", "Open Google Calendar", "📅"), button(gid("modal", g, "cal"), "Connect my calendar", ButtonStyle.Primary, "🔗")));
      }
      break;
    }

    case "day": {
      body = [
        "**`/timeline`** shows your day in time order: habits you ticked, things you saved, reminders, calendar, games and screen time.",
        ctx.paperEdition === "daily"
          ? "**`/printout`** makes your **Dodo Daily**: four pages with a planner (your goals and plans), a news page, a story with a word hunt from your saved words, and games with the answers under the fold."
          : "**`/printout`** turns it into one double-sided page with the week's news, a sudoku and a word search on the back.",
        ctx.paperEdition === "daily" ? "`/printout sources` shows exactly which channels it reads; `/printout why` explains anything on it." : "🦤 **New: Dodo Daily**, a four-page paper made from your goals, saved words and plans. Tap **Try Dodo Daily** (only yours changes).",
        "",
        ctx.printAuto ? on(`A fresh printout comes by DM every ${ctx.printAuto}.`) : "**Want one by DM every day?** Pick when, or just look at today's.",
      ];
      const pick = (v: "evening" | "morning" | "off", label: string, emoji: string) =>
        button(gid("do", g, "print", v), label, (ctx.printAuto ?? "off") === v && (v !== "off" || ctx.printAuto === null) ? ButtonStyle.Success : ButtonStyle.Secondary, emoji);
      actions.push(
        row(
          button(gid("do", g, "timeline", "today"), "Show my day", ButtonStyle.Primary, "🗓️"),
          button(gid("do", g, "printnow", "today"), "Make a printout now", ButtonStyle.Secondary, "🖨️"),
          button(gid("do", g, "edition", ctx.paperEdition === "daily" ? "classic" : "daily"), ctx.paperEdition === "daily" ? "Classic sheet instead" : "Try Dodo Daily", ButtonStyle.Secondary, ctx.paperEdition === "daily" ? "📄" : "🦤"),
        ),
      );
      actions.push(row(pick("evening", "Every evening", "🌙"), pick("morning", "Every morning", "☀️"), pick("off", "No daily printout", "🚫")));
      break;
    }

    case "recap": {
      const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][ctx.recapDay ?? 0];
      const hour = ctx.recapHour ?? 18;
      body = [
        `**Every ${day} at ${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"} I post your week in ${ch(ctx, "weekly-recap")}.** One post per person, no AI and no streaks:`,
        "📈 **Trends:** your weight line from the first to the last weigh-in, averages, and last week to compare. Sleep, mood, water and the rest too.",
        "🧭 **Habits:** what's solid this week.",
        "📱🎮 **Screen time and game time**, with a chart.",
        "✅ **What went well** and 🪫 **what slipped**, so next week has one clear fix.",
        "",
        "The channel is made the first time, visible only to the people it's for. If others can see it, your screen time, game time and check-ins you keep in DMs are left out unless you say yes below.",
        "",
        "**Try it:** tap **Post my recap now** to see this week's.",
      ];
      actions.push(
        row(
          button(gid("do", g, "recap", "now"), "Post my recap now", ButtonStyle.Primary, "📆"),
          ctx.recapShare
            ? button(gid("do", g, "recap", "private"), "Keep screen time & games out", ButtonStyle.Secondary, "🔒")
            : button(gid("do", g, "recap", "share"), "Include screen time & games", ButtonStyle.Secondary, "📢"),
        ),
      );
      break;
    }

    case "privacy": {
      body = [
        "• **Answers never show anyone something from a channel they can't open.**",
        "• Your 🔒 journal is private to you and me.",
        "• Game time, screen time, your day and printouts are only ever shown to you.",
        "",
        "**Channel modes** (set per channel with `/server mode`, see them all with `/server modes`):",
        "🧠 **full**: saved, searchable, read by the AI.",
        "🔐 **save-only**: saved and keyword-searchable, never sent to the AI.",
        "🚫 **off**: ignored, and anything saved from it is deleted.",
        "",
        "**Export** in `/dodo` downloads everything you can see as one file.",
      ];
      break;
    }

    case "server": {
      body = [
        "You can change channels here, so two extras for you:",
        "",
        `**Welcome channel:** ${ctx.welcomeMade ? "✅ it's there." : "a read-only channel with this guide's button and the FAQ, so new people can set themselves up."}`,
        "**Tidy the layout:** I group channels by life area and archive quiet ones. You see a preview first; nothing changes until you tap **Do it**, and `/server undo` puts it back.",
        "**Redesign around what you use:** puts your busiest channels on top. Also preview first, one tap to undo.",
        "**Same shape every week:** on Sundays channels you use move up inside your own categories, quiet ones go to the archive (and come back when you use them), and I DM you what moved with an Undo. A new channel that repeats one you have gets a \"use #that instead?\". `/server tidy pin` keeps a channel in its spot.",
        "**Merge two channels:** `/server transfer` moves every message (and thread) from one into another, then offers to delete the old one.",
      ];
      if (ctx.inServer) {
        actions.push(
          row(
            button(gid("do", g, "welcome", "go"), ctx.welcomeMade ? "Refresh welcome channel" : "Make the welcome channel", ButtonStyle.Primary, "👋"),
            button(gid("do", g, "tidy", "go"), "Preview a tidy-up", ButtonStyle.Secondary, "🧹"),
            button(gid("do", g, "optimize", "go"), "Preview a redesign", ButtonStyle.Secondary, "✨"),
          ),
        );
      } else {
        body.push("", "_Run `/guide` inside the server to use these buttons._");
      }
      break;
    }

    case "done": {
      body = [
        "That's everything. Here's where you landed:",
        "",
        ...chaptersFor(ctx)
          .filter((x) => x !== "hello" && x !== "done")
          .map((x) => `${chapterDone(x, ctx, progress) ? "✅" : "➖"} ${CHAPTER_EMOJI[x]} ${CHAPTER_TITLE[x]}`),
        "",
        "Anything with ➖ is one tap away: **All steps** below, or `/guide` any time. Questions? `/guide question:` + your question. 🦤",
      ];
      actions.push(row(button(gid("menu", g), "All steps", ButtonStyle.Secondary, "📋"), button(gid("go", g, "hello"), "Start over", ButtonStyle.Secondary, "🔁")));
      return { content: [head, "", ...body].join("\n").slice(0, 1990), components: actions };
    }
  }

  if (SETUP_CHAPTERS.has(c) && isSetUp(c, ctx) && !body.some((l) => l.startsWith("✅"))) body.unshift(on("Set up.") + "\n");
  return { content: [head, "", ...body].join("\n").slice(0, 1990), components: [...actions.slice(0, 4), navRow(c, ctx, progress)] };
}

/** Every chapter in a dropdown, with ✅ on the ones already done. */
export function guideMenu(ctx: GuideContext, progress: GuideProgress, note = ""): GuideView {
  const list = chaptersFor(ctx);
  const done = list.filter((c) => c !== "hello" && c !== "done" && chapterDone(c, ctx, progress)).length;
  const menu = new StringSelectMenuBuilder()
    .setCustomId(gid("pick", ctx.guildId))
    .setPlaceholder("Jump to a step…")
    .addOptions(
      list.map((c, k) => ({
        label: `${k + 1}. ${CHAPTER_TITLE[c]}`,
        value: c,
        emoji: chapterDone(c, ctx, progress) ? "✅" : CHAPTER_EMOJI[c],
        default: c === progress.at,
      })),
    );
  return {
    content: `${note ? `${note}\n\n` : ""}📋 **All steps** · ${done} of ${list.length - 2} set up\nPick any step to jump there. ✅ means it's done.`,
    components: [
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(menu),
      row(button(gid("go", ctx.guildId, progress.at), `Back to: ${CHAPTER_TITLE[progress.at]}`, ButtonStyle.Primary, "▶️")),
    ],
  };
}

/** The phone steps for screen time, inside the guide. The last one goes back to the chapter. */
export function screenStepView(device: Device, n: number, ctx: GuideContext): GuideView {
  const steps = screenGuide(device, ctx.eveningHour);
  const k = Math.min(Math.max(Number.isFinite(n) ? n : 0, 0), steps.length - 1);
  const st = steps[k]!;
  const g = ctx.guildId;
  return {
    content: `📱 **Screen time · phone step ${k + 1} of ${steps.length}: ${st.title}**\n\n${st.body}`.slice(0, 1990),
    components: [
      row(
        button(k > 0 ? gid("scr", g, device, k - 1) : gid("go", g, "screen"), "Back", ButtonStyle.Secondary, "⬅️"),
        k < steps.length - 1 ? button(gid("scr", g, device, k + 1), "Done, next", ButtonStyle.Success, "✅") : button(gid("go", g, "screen"), "Got it", ButtonStyle.Success, "🎉"),
        button(gid("later", g), "Finish later", ButtonStyle.Secondary, "⏸️"),
      ),
    ],
  };
}

// ───────────────────────── forms ─────────────────────────

function field(id: string, label: string, placeholder: string, style = TextInputStyle.Short, max = 200, required = true) {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setMaxLength(max).setRequired(required),
  );
}

export type GuideForm = "ask" | "remind" | "goal" | "cal";

export function isGuideForm(x: string | undefined): x is GuideForm {
  return x === "ask" || x === "remind" || x === "goal" || x === "cal";
}

/** The form behind a guide button. Birthdays reuse the life-system form. */
export function guideModal(form: GuideForm, guildId: string): ModalBuilder {
  const m = new ModalBuilder().setCustomId(gid("form", guildId, form));
  switch (form) {
    case "ask":
      return m.setTitle("Ask Dodo").addComponents(field("q", "Your question", "what gift ideas do I have?", TextInputStyle.Paragraph, 300));
    case "remind":
      return m.setTitle("Set a reminder").addComponents(field("what", "What should I remind you about?", "drink water", TextInputStyle.Short, 150), field("when", "When?", "6pm · tomorrow 9am · in 2 hours", TextInputStyle.Short, 40));
    case "goal":
      return m.setTitle("Daily screen time goal").addComponents(field("goal", "How much screen time a day, at most?", "3h · 2h 30m · 90m", TextInputStyle.Short, 20));
    case "cal":
      return m.setTitle("Connect Google Calendar").addComponents(field("id", "Your Gmail address (or calendar ID)", "you@gmail.com", TextInputStyle.Short, 200));
  }
}

// ───────────────────────── reading what people type ─────────────────────────

/** "3h", "2h 30m", "90m", "2.5", "2:30" → minutes. A bare number is hours. */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const colon = t.match(/^(\d{1,2}):(\d{2})$/);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  const bare = t.match(/^(\d+(?:\.\d+)?)$/);
  if (bare) return Math.round(Number(bare[1]) * 60);
  const h = t.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  const m = t.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
  if (!h && !m) return null;
  return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
}

function plusDays(date: string, n: number): string {
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * When a guide reminder should fire: "in 2 hours", "in 20 min", "6pm", "tomorrow 9am", "tonight", "tomorrow".
 * Plain times that already passed today mean tomorrow. Null when it can't tell.
 */
export function parseRemindWhen(text: string, timeZone: string, now = Date.now()): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t) return null;
  const rel = t.match(/^in (an?|\d+(?:\.\d+)?) ?(m|min|mins|minutes?|h|hr|hrs|hours?)$/);
  if (rel) {
    const n = rel[1]!.startsWith("a") ? 1 : Number(rel[1]);
    const ms = rel[2]!.startsWith("h") ? n * 3_600_000 : n * 60_000;
    return ms > 0 ? now + ms : null;
  }
  const today = localClock(timeZone, new Date(now)).date;
  let day = today;
  let rest = t.replace(/^at /, "");
  if (rest.startsWith("tomorrow")) {
    day = plusDays(today, 1);
    rest = rest.slice("tomorrow".length).trim().replace(/^at /, "");
    if (!rest) rest = "9am";
  } else if (rest.startsWith("today")) {
    rest = rest.slice("today".length).trim().replace(/^at /, "");
  } else if (rest.startsWith("tonight")) {
    rest = rest.slice("tonight".length).trim().replace(/^at /, "") || "8pm";
    if (/^\d{1,2}(:\d{2})?$/.test(rest)) rest += "pm";
  }
  const time = parseTime(rest, true);
  if (!time) return null;
  let at = localTime(timeZone, day, time.hour, time.minute);
  if (at <= now && day === today) at = localTime(timeZone, plusDays(today, 1), time.hour, time.minute);
  return at > now ? at : null;
}
