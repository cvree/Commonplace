// Form reminders: a friendly DM with a Google Form link on a schedule you pick.
// Out of the box: the relationship weekly check-in on Saturdays at 10 AM, and the intimacy form on the 1st.
// Links are found in your server (a thread or channel named after the form) or pasted once.
// Nobody gets reminders until they say yes: the one-time invite DM asks first.
// Pure: schedule, wording and cards. bot.ts sends them (button ids "su:fm…").
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder, UserSelectMenuBuilder } from "discord.js";
import { hourLabel, DAILY_HOURS } from "./setup.js";

export interface FormDef {
  id: string;
  emoji: string;
  name: string;
  /** "weekly" on `day` (0 = Sunday), or "monthly" on the `day`th. */
  every: "weekly" | "monthly";
  day: number;
  hour: number;
  /** Finds the link in your server: a channel or thread whose name matches. */
  finder: RegExp;
  lines: string[];
}

export const FORMS: FormDef[] = [
  {
    id: "weekly",
    emoji: "💞",
    name: "Relationship weekly check-in",
    every: "weekly",
    day: 6,
    hour: 10,
    finder: /relationship.*form|weekly.?check.?in/i,
    lines: [
      "Happy Saturday! ☀️ Time for your weekly check-in. Five minutes, no pressure.",
      "Morning! 💞 Quick weekly check-in whenever you're ready. Grab a coffee first.",
      "Saturday check-in time 🌤️ A few honest answers, then enjoy your weekend.",
      "Hey you 👋 Your weekly relationship check-in is here. Short and sweet.",
    ],
  },
  {
    id: "intimacy",
    emoji: "🌹",
    name: "Intimacy form",
    every: "monthly",
    day: 1,
    hour: 10,
    finder: /intimacy/i,
    lines: [
      "New month, fresh page 🌹 Your monthly intimacy form is ready whenever you are.",
      "It's the 1st! 🌹 Take a few minutes for your monthly intimacy form.",
      "Hi! 🌹 Monthly form time. No rush, just whenever you get a quiet moment today.",
    ],
  },
];

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_DAYS = [1, 2, 5, 10, 15, 20, 25, 28];

export interface FormSub {
  on: boolean;
  hour: number;
  day: number;
}
/** userId → formId → their settings. */
export type FormSubs = Record<string, Record<string, FormSub>>;

export function formDef(id: string): FormDef | undefined {
  return FORMS.find((f) => f.id === id);
}

export function defaultSub(f: FormDef): FormSub {
  return { on: true, hour: f.hour, day: f.day };
}

/** Google Form links in some text: forms.gle short links and docs.google.com/forms links. */
export function formLinks(text: string): string[] {
  return [...text.matchAll(/https?:\/\/(?:forms\.gle\/[\w-]+|docs\.google\.com\/forms\/[^\s<>)"]+)/g)].map((m) => m[0]!);
}

/** "1st", "2nd", "15th". */
export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
}

/** "Saturdays at 10am" / "the 1st of each month at 10am". */
export function whenLabel(f: FormDef, s: FormSub): string {
  return f.every === "weekly" ? `${WEEKDAYS[s.day]}s at ${hourLabel(s.hour)}` : `the ${ordinal(s.day)} of each month at ${hourLabel(s.hour)}`;
}

/** Is it time to send? `date` is "YYYY-MM-DD" local, `weekday` 0-6, `hour` 0-23. */
export function isDue(f: FormDef, s: FormSub, now: { date: string; weekday: number; hour: number }): boolean {
  if (!s.on || now.hour !== s.hour) return false;
  if (f.every === "weekly") return now.weekday === s.day;
  const dom = Number(now.date.slice(8, 10));
  // A 30th in February still gets its reminder on the month's last day.
  const [y, m] = now.date.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return dom === Math.min(s.day, last);
}

/** The friendly reminder DM. The link is a button; Done, Later and Skip keep it from nagging. */
export function reminderCard(guildId: string, f: FormDef, url: string, seed: number) {
  const embed = new EmbedBuilder()
    .setColor(f.id === "weekly" ? 0xf47fff : 0xe74c3c)
    .setTitle(`${f.emoji} ${f.name}`)
    .setDescription(f.lines[seed % f.lines.length]!)
    .setFooter({ text: "Dodo · tap Done when you've sent it" });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel("Open the form").setEmoji("📝"),
    new ButtonBuilder().setCustomId(`su:fm:done:${guildId}:${f.id}`).setLabel("Done").setEmoji("✅").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`su:fm:later:${guildId}:${f.id}`).setLabel("Later today").setEmoji("⏰").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`su:fm:skip:${guildId}:${f.id}`).setLabel(f.every === "weekly" ? "Skip this week" : "Skip this month").setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row] };
}

/** Your settings for the forms role: each form, when it comes, and buttons to change it. */
export function formsCard(guildId: string, subs: Record<string, FormSub>, links: Record<string, string>, admin: boolean, note?: string) {
  const lines = FORMS.map((f) => {
    const s = subs[f.id] ?? { ...defaultSub(f), on: false };
    const link = links[f.id] ? "" : "\n-# I couldn't find its link yet. Tap **Set a link**.";
    return `${f.emoji} **${f.name}**\n${s.on ? `On · ${whenLabel(f, s)}` : "Off"}${link}`;
  });
  const embed = new EmbedBuilder()
    .setColor(0xf47fff)
    .setTitle("📝 Relationship forms")
    .setDescription(`${note ? `${note}\n\n` : ""}A gentle DM with the link, right when it's time. Tap **Done** and I won't bring it up again until next time.\n\u200b\n${lines.join("\n\n")}`)
    .setFooter({ text: "Dodo · change times or turn one off any time" });
  const rows: ActionRowBuilder<ButtonBuilder>[] = FORMS.map((f) => {
    const on = subs[f.id]?.on ?? false;
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`su:fm:toggle:${guildId}:${f.id}`).setLabel(`${on ? "Turn off" : "Turn on"} ${f.every === "weekly" ? "weekly" : "monthly"}`).setEmoji(f.emoji).setStyle(on ? ButtonStyle.Secondary : ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`su:fm:when:${guildId}:${f.id}`).setLabel("Change day & time").setEmoji("⏰").setStyle(ButtonStyle.Secondary).setDisabled(!on),
    );
  });
  const last = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`su:fm:link:${guildId}`).setLabel("Set a link").setEmoji("🔗").setStyle(ButtonStyle.Secondary),
  );
  if (admin) last.addComponents(new ButtonBuilder().setCustomId(`su:fm:invite:${guildId}`).setLabel("Invite people").setEmoji("💌").setStyle(ButtonStyle.Primary));
  last.addComponents(new ButtonBuilder().setCustomId(`su:off:${guildId}:forms`).setLabel("Turn off").setStyle(ButtonStyle.Secondary));
  return { embeds: [embed], components: [...rows, last] };
}

/** Day and hour pickers for one form. */
export function whenMenus(guildId: string, f: FormDef, s: FormSub) {
  const days =
    f.every === "weekly"
      ? WEEKDAYS.map((d, k) => ({ label: d, value: String(k), default: k === s.day }))
      : MONTH_DAYS.map((d) => ({ label: `The ${ordinal(d)}`, value: String(d), default: d === s.day }));
  return [
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(`su:fmday:${guildId}:${f.id}`).setPlaceholder("Which day?").addOptions(days)),
    new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`su:fmhour:${guildId}:${f.id}`)
        .setPlaceholder("What time?")
        .addOptions([...new Set([...DAILY_HOURS, 10, s.hour])].sort((a, b) => a - b).map((h) => ({ label: hourLabel(h), value: String(h), default: h === s.hour }))),
    ),
  ];
}

export function inviteMenu(guildId: string) {
  return new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
    new UserSelectMenuBuilder().setCustomId(`su:fminv:${guildId}`).setPlaceholder("Who should get the forms?").setMinValues(1).setMaxValues(10),
  );
}

/** The one-time ask. Nothing is sent to them again unless they tap yes. */
export function inviteCard(guildId: string, fromName: string, serverName: string) {
  const list = FORMS.map((f) => `${f.emoji} **${f.name}** · ${whenLabel(f, defaultSub(f))}`).join("\n");
  const embed = new EmbedBuilder()
    .setColor(0xf47fff)
    .setTitle("💌 Want a friendly reminder?")
    .setDescription(
      [
        `Hi! I'm Dodo, the helper bot in **${serverName}**. ${fromName} asked me to check with you about these:`,
        "",
        list,
        "",
        "If you say yes, I'll DM you the link at those times. That's it. You can change the day or time, or stop, whenever you like.",
        "If not, no worries at all. I won't ask again.",
      ].join("\n"),
    )
    .setFooter({ text: "Dodo · you can change your mind any time" });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`su:fmyes:${guildId}`).setLabel("Yes, send them").setEmoji("👍").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`su:fmno:${guildId}`).setLabel("No thanks").setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [row] };
}
