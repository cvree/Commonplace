// The "pick your routines" menu in the welcome channel, like picking your roles in a game.
// Each emoji is one thing Dodo can do with you: a daily check-in by DM, or one of Dodo's features.
// Tap to add it (you get the role and a DM to set it up), tap again to drop it. ➕ makes a brand new one.
import { EmbedBuilder } from "discord.js";
import { area as areaOf } from "./collections.js";
import { sameEmoji, type Tracker } from "./checkins.js";

export const PLUS = "➕";
/** Discord allows 20 different reactions on one message. */
const PER_POST = 20;

export interface Feature {
  key: string;
  emoji: string;
  label: string;
  blurb: string;
  /** Only shown when this optional part is set up on the server (e.g. Fitbit needs Google Health keys). */
  needs?: "fitbit";
}

/** Dodo features that can be switched on from the menu. */
export const FEATURES: Feature[] = [
  { key: "checkins", emoji: "🌅", label: "Morning & evening check-ins", blurb: "A short habit check-in by DM, starting with 3 small habits" },
  { key: "screen", emoji: "📱", label: "Screen time", blurb: "Send a screenshot each evening, get your week charted" },
  { key: "games", emoji: "🎮", label: "Game time", blurb: "Notes what you play and for how long" },
  { key: "printout", emoji: "🖨️", label: "Daily printout", blurb: "A one-page PDF of your day by DM each evening" },
  { key: "birthdays", emoji: "🎂", label: "Birthday reminders", blurb: "Add people with a tap, I remind you the day before and on the day" },
  { key: "quizit", emoji: "🧩", label: "Quizit", blurb: "A word's definition each day, you type the word" },
  { key: "quote", emoji: "💬", label: "Quote of the day", blurb: "One of your saved quotes, and how to use it today" },
  { key: "library", emoji: "🔖", label: "Instagram saves", blurb: "Your saved posts and reels in folders, found by meaning" },
  { key: "forms", emoji: "📝", label: "Relationship forms", blurb: "A friendly DM with your form link: weekly check-in Saturdays, intimacy form on the 1st" },
  { key: "fitbit", emoji: "⌚", label: "Fitbit sync", blurb: "Steps, sleep and weight from your watch, logged for you", needs: "fitbit" },
];

/** A thing on the menu: a check-in (`t:weight`) or a feature (`f:screen`). */
export interface PickItem {
  key: string;
  emoji: string;
  label: string;
  blurb: string;
  color: number;
}

const AREA_COLOR: Record<string, number> = {
  hq: 0x99aab5,
  goals: 0xf1c40f,
  body: 0x2ecc71,
  heart: 0xf47fff,
  mind: 0x5865f2,
  people: 0xe67e22,
  work: 0x3498db,
  money: 0x1abc9c,
  home: 0xa0522d,
};

export function trackerItem(tr: Tracker): PickItem {
  return { key: `t:${tr.id}`, emoji: tr.emoji, label: tr.name, blurb: tr.blurb, color: AREA_COLOR[tr.area] ?? 0x5865f2 };
}

export function featureItem(f: Feature): PickItem {
  return { key: `f:${f.key}`, emoji: f.emoji, label: f.label, blurb: f.blurb, color: 0xff6f3c };
}

/** The role a menu item gives: "⚖️ Weight". */
export function roleName(item: Pick<PickItem, "emoji" | "label">): string {
  return `${item.emoji} ${item.label}`.slice(0, 100);
}

export interface PickerPost {
  /** Stable name for this post, so it's edited in place: "intro", "daily", "extras", "custom-0"… */
  slot: string;
  title: string;
  description: string;
  color: number;
  items: PickItem[];
  /** Ends with ➕ (make your own). */
  plus: boolean;
}

/**
 * The menu, top to bottom: a short intro, the daily check-ins, Dodo's extras, and the ones people made,
 * which end with ➕. Two of the same emoji can't both be reactions, so a repeat is left off.
 */
export function pickerPosts(builtins: Tracker[], custom: Tracker[], features: Feature[] = FEATURES): PickerPost[] {
  const seen: string[] = [PLUS];
  const fresh = (items: PickItem[]) =>
    items.filter((it) => {
      if (seen.some((e) => sameEmoji(e, it.emoji))) return false;
      seen.push(it.emoji);
      return true;
    });
  const posts: PickerPost[] = [
    {
      slot: "intro",
      title: "🎮 Pick your routines",
      description: [
        "Each emoji below is something I'll do **with you**. Tap one to add it: you get its role and I DM you to set it up. Tap it again to drop it.",
        "",
        "**Start with one or two.** Once they stick, I'll DM you and suggest the next one, so your routine grows a little at a time.",
        "Log before I ask and I won't message you that day.",
      ].join("\n"),
      color: 0xff6f3c,
      items: [],
      plus: false,
    },
    { slot: "daily", title: "📋 Daily check-ins", description: "I DM you one question a day and log your answer.", color: 0x2ecc71, items: fresh(builtins.map(trackerItem)), plus: false },
    { slot: "extras", title: "🦤 Dodo extras", description: "Switch on more of what Dodo does.", color: 0x5865f2, items: fresh(features.map(featureItem)), plus: false },
  ];
  const mine = fresh(custom.map(trackerItem));
  const room = PER_POST - 1; // leave one for ➕ on the last post
  const chunks: PickItem[][] = [];
  for (let i = 0; i < mine.length; i += room) chunks.push(mine.slice(i, i + room));
  if (!chunks.length) chunks.push([]);
  chunks.forEach((items, n) =>
    posts.push({
      slot: `custom-${n}`,
      title: n === 0 ? "✨ Made by you" : "✨ More made by you",
      description:
        n === chunks.length - 1
          ? `${items.length ? "Check-ins people here made. " : ""}Want to track something else? Tap ${PLUS} and I'll DM you a few questions and make a new role for it.`
          : "Check-ins people here made.",
      color: 0xffd15c,
      items,
      plus: n === chunks.length - 1,
    }),
  );
  return posts;
}

export function postEmbed(p: PickerPost): EmbedBuilder {
  const list = p.items.map((it) => `${it.emoji} **${it.label}**\n-# ${it.blurb}`);
  if (p.plus) list.push(`${PLUS} **Make your own**`);
  const body = [p.description, list.length ? "" : null, ...list].filter((x) => x !== null).join("\n");
  return new EmbedBuilder()
    .setTitle(p.title)
    .setDescription(body.slice(0, 4000))
    .setColor(p.color)
    .setFooter(p.slot === "intro" ? { text: "Dodo · pick your routines" } : { text: "Tap an emoji to add · tap again to drop" });
}

/** The emoji a post should carry, in order. */
export function postReactions(p: PickerPost): string[] {
  return [...p.items.map((it) => it.emoji), ...(p.plus ? [PLUS] : [])];
}

/** Which menu item an emoji on a post means. */
export function itemFor(posts: PickerPost[], slot: string, emoji: string | null): PickItem | "plus" | null {
  const p = posts.find((x) => x.slot === slot);
  if (!p || !emoji) return null;
  if (p.plus && sameEmoji(emoji, PLUS)) return "plus";
  return p.items.find((it) => sameEmoji(it.emoji, emoji)) ?? null;
}

export function areaLabel(key: string): string {
  const a = areaOf(key);
  return a ? `${a.emoji} ${a.label}` : key;
}
