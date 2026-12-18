import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
import { AREAS } from "../collections.js";
import type { Birthday } from "../db.js";
import { SYSTEMS, CADENCE_LABEL, describeWhen, system, type LifeSystem } from "./systems.js";
import { addDays, doneThisWeek, isDue, startsWithSetup, type Slot, type UserSystemState } from "./schedule.js";

/** What a posted check-in holds, saved so its buttons can redraw it. */
export interface DigestRecord {
  guild: string;
  uid: string;
  /** Ping the person (posted in #today) or not (sent as a DM). */
  mention: boolean;
  name: string;
  day: string;
  slot: Slot;
  habits: string[];
  due: string[];
  setup: string[];
  /** A system to offer adding, once the current habits stick. */
  suggest?: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function short(s: LifeSystem): string {
  return s.name.replace(" System", "").replace("Minimum Viable Workout", "Workout").replace("Hydration Autopilot", "Water").slice(0, 25);
}

/** The check-in message and its tap-to-check buttons. */
export function renderDigest(
  d: DigestRecord,
  done: Set<string>,
  skipped: Set<string>,
  /** Habits that haven't been set up yet: their button opens the walkthrough instead of checking off. */
  fresh: Set<string> = new Set(),
): { content: string; components: ActionRowBuilder<ButtonBuilder>[] } {
  const weekday = WEEKDAYS[new Date(`${d.day}T12:00:00Z`).getUTCDay()];
  const who = d.mention ? `<@${d.uid}> ` : "";
  const head = d.slot === "morning" ? `${who}☀️ **Morning, ${d.name}** · ${weekday}` : `${who}🌙 **Evening, ${d.name}**`;
  const mark = (id: string) => (done.has(id) ? "✅" : skipped.has(id) ? "⏭️" : "");
  const line = (ids: string[]) =>
    ids
      .map((id) => system(id)!)
      .map((s) => `${mark(s.id) || s.emoji} ${done.has(s.id) ? `~~${s.name}~~` : s.name}${fresh.has(s.id) ? " 🆕" : ""}`)
      .join(" · ");
  const lines = [head];
  if (d.habits.length) lines.push(`${d.slot === "morning" ? "Today" : "Tonight"}: ${line(d.habits)}`);
  if (d.due.length) lines.push(`Due: ${line(d.due)}`);
  for (const id of d.setup) {
    const s = system(id)!;
    lines.push(`Set up: ${mark(id) || s.emoji} **${s.name}**. ${s.what}`);
  }
  const left = [...d.habits, ...d.due, ...d.setup].filter((id) => !done.has(id) && !skipped.has(id)).length;
  if (d.suggest && system(d.suggest)) {
    const s = system(d.suggest)!;
    lines.push(`➕ Your habits are sticking. Ready for one more? ${s.emoji} **${s.name}**: ${s.what}`);
  }
  const hint =
    d.setup.length || [...d.habits, ...d.due].some((id) => fresh.has(id))
      ? "_Tap what you've done. 🆕 and Set up walk you through it, step by step._"
      : "_Tap what you've done. 📖 walks you through any of them._";
  lines.push(left ? hint : "_All done. 🎉_");

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  const btn = (id: string, kind: "d" | "s") => {
    const s = system(id)!;
    const isDone = done.has(id);
    return new ButtonBuilder()
      .setCustomId(`life:${kind}:${d.uid}:${id}:${d.day}`)
      .setLabel(kind === "s" ? "Skip" : short(s))
      .setEmoji(kind === "s" ? "⏭️" : isDone ? "✅" : s.emoji)
      .setStyle(kind === "s" ? ButtonStyle.Secondary : isDone ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(kind === "s" && (isDone || skipped.has(id)));
  };
  const reserved = 1 + (d.setup.length ? 1 : 0);
  const checkable = [...d.habits, ...d.due].slice(0, (5 - reserved) * 5);
  const habitBtn = (id: string) => {
    if (!fresh.has(id) || done.has(id)) return btn(id, "d");
    const s = system(id)!;
    return new ButtonBuilder().setCustomId(`life:g:${d.uid}:${id}`).setLabel(`Set up ${short(s)}`).setEmoji(s.emoji).setStyle(ButtonStyle.Primary);
  };
  for (let i = 0; i < checkable.length; i += 5) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(checkable.slice(i, i + 5).map(habitBtn)));
  // Setups open a private step-by-step walkthrough instead of a bare checkbox.
  const setupBtn = (id: string) => {
    const s = system(id)!;
    const isDone = done.has(id);
    return new ButtonBuilder()
      .setCustomId(`life:g:${d.uid}:${id}`)
      .setLabel(isDone ? short(s) : `Set up ${short(s)}`)
      .setEmoji(isDone ? "✅" : s.emoji)
      .setStyle(isDone ? ButtonStyle.Success : ButtonStyle.Primary)
      .setDisabled(isDone || skipped.has(id));
  };
  if (d.setup.length) rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(d.setup.flatMap((id) => [setupBtn(id), btn(id, "s")])));
  rows.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`life:h:${d.uid}`).setLabel("How").setEmoji("📖").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`life:b:${d.uid}`).setLabel("My board").setEmoji("📋").setStyle(ButtonStyle.Secondary),
      ...(d.suggest && system(d.suggest)
        ? [
            new ButtonBuilder().setCustomId(`life:add:${d.uid}:${d.suggest}`).setLabel(`Add ${short(system(d.suggest)!)}`).setEmoji("➕").setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`life:no:${d.uid}`).setLabel("Not now").setStyle(ButtonStyle.Secondary),
          ]
        : []),
    ),
  );
  return { content: lines.join("\n").slice(0, 1990), components: rows };
}

/** All 52 systems for one person, grouped by life area. */
export function renderBoard(name: string, states: Map<string, UserSystemState>, doneDays: Map<string, Set<string>>, today: string, startDay: string): EmbedBuilder {
  const icon = (s: LifeSystem): string => {
    const st = states.get(s.id);
    if (!st?.on) return "💤";
    if (s.cadence === "ongoing" || s.cadence === "as-needed") return "♾️";
    if (startsWithSetup(s) && !st.lastHandled) return "🆕";
    if (isDue(s, st, today, startDay)) return "⏳";
    return "✅";
  };
  const on = SYSTEMS.filter((s) => states.get(s.id)?.on).length;
  const embed = new EmbedBuilder()
    .setTitle(`📋 ${name}'s life systems`)
    .setDescription(`${on}/52 on · ✅ done for now · ⏳ due · 🆕 needs setting up · ♾️ runs as you post · 💤 off`)
    .setColor(0x5865f2);
  for (const a of AREAS.filter((x) => x.chartName)) {
    const lines = SYSTEMS.filter((s) => s.area === a.key).map((s) => {
      const n = s.cadence === "daily" && states.get(s.id)?.on ? doneThisWeek(doneDays.get(s.id) ?? new Set(), today) : 0;
      return `${icon(s)} ${s.emoji} ${s.name}${n ? ` ${n}/7` : ""}`;
    });
    embed.addFields({ name: `${a.emoji} ${a.label} (${a.chartName})`, value: lines.join("\n").slice(0, 1024), inline: true });
  }
  return embed;
}

/** "Start my systems" card, posted once to #today. */
export function startCard(): { content: string; components: ActionRowBuilder<ButtonBuilder>[] } {
  return {
    content: [
      "🧭 **Your life, on autopilot.** 52 small systems across Body, Heart, Mind, People, Work, Money and Home.",
      "Each morning and evening I post a short check-in. Tap what you did. Anything new comes with a step-by-step walkthrough, setups come 2 at a time, and once your habits stick I'll suggest one more each week.",
      "Each person taps once to start their own:",
    ].join("\n"),
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("life:start:all").setLabel("Start all 52").setEmoji("🚀").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId("life:start:basic").setLabel("Start with 12 basics").setEmoji("🌱").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("life:start:small").setLabel("Start small: 3 habits").setEmoji("🐣").setStyle(ButtonStyle.Secondary),
      ),
    ],
  };
}

export function systemLine(s: LifeSystem): string {
  const when = describeWhen(s);
  return `${s.emoji} ${s.name} · ${CADENCE_LABEL[s.cadence]}${when ? `, ${when}` : ""}`;
}

// ───────────────────────── birthdays ─────────────────────────

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "March 3", "Mar 3rd", "3/3", "03-03", "3 March" → month and day. US order for numbers. */
export function parseBirthday(text: string): { month: number; day: number } | null {
  const t = text.trim().toLowerCase();
  let month = 0;
  let day = 0;
  const num = t.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*\d{2,4})?$/);
  if (num) {
    month = Number(num[1]);
    day = Number(num[2]);
  } else {
    const mi = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}[a-z]*\\b`).test(t));
    const d = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
    if (mi === -1 || !d) return null;
    month = mi + 1;
    day = Number(d[1]);
  }
  const maxDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return month >= 1 && month <= 12 && day >= 1 && maxDay && day <= maxDay ? { month, day } : null;
}

/** Birthdays coming up within `days` of today (0 = today). Feb 29 counts as Feb 28 in other years. */
export function upcomingBirthdays(list: Birthday[], today: string, days: number): { b: Birthday; date: string; inDays: number }[] {
  const out: { b: Birthday; date: string; inDays: number }[] = [];
  for (let i = 0; i <= days; i++) {
    const date = addDays(today, i);
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    for (const b of list) {
      const bd = b.month === 2 && b.day === 29 && !leap ? 28 : b.day;
      if (b.month === m && bd === d) out.push({ b, date, inDays: i });
    }
  }
  return out;
}

export function birthdayLabel(b: { month: number; day: number }): string {
  return `${MONTHS[b.month - 1]![0]!.toUpperCase()}${MONTHS[b.month - 1]!.slice(1, 3)} ${b.day}`;
}

// ───────────────────────── packing list ─────────────────────────

export const PACKING_BASE = [
  "Phone, charger, cable",
  "Wallet, ID, cards",
  "Keys",
  "Meds and vitamins",
  "Toothbrush and toothpaste",
  "Skin care and sunscreen",
  "Clothes for each day, plus one extra",
  "Sleepwear and underwear",
  "Shoes for what you're doing",
  "Headphones",
  "Water bottle and snacks",
];

export function packingList(extra: string[]): string {
  const items = [...PACKING_BASE, ...extra];
  return `🧳 **Packing list**\n${items.map((x) => `☐ ${x}`).join("\n")}\n_Add your own with "pack: sunglasses"._`.slice(0, 1990);
}

