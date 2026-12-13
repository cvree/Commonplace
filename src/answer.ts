import type { Brain } from "./brain/brain.js";
import type { Reminder, SearchHit, Store } from "./db.js";
import { localNow } from "./time.js";

const STOP = new Set(
  `a an and are as at be but by can could did do does for from had has have how i if in into is it its just like
   me my of on or our she he so that the their them then there these they this to up us was we were what when where
   which who why will with would you your about any did didnt dont get got know saved save said say remember
   tell show find thing things stuff one ones again please hey bot commonplace was were last time ever`.split(/\s+/),
);

/** Turn a question into a forgiving full-text query: any keyword, prefix-matched. */
export function searchQuery(question: string): string {
  const words = question
    .toLowerCase()
    .replace(/<[@#&!]?\d+>/g, " ")
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return [...new Set(words)]
    .slice(0, 8)
    .map((w) => `"${w}"*`)
    .join(" OR ");
}

export function jumpLink(guildId: string, channelId: string, messageId: string): string {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

/**
 * Who may see what. Sources are split three ways:
 * - shareable: everyone who can read the answer can also read the source channel
 * - hidden: the asker can read it, but someone else in the answer's channel can't → DM the asker instead
 * Channels the asker can't read are never used at all.
 */
export function splitByAudience(
  askerCanView: Set<string>,
  audienceCanView: Set<string> | null, // null = answer is a DM (only the asker sees it)
): { shareable: Set<string>; hidden: Set<string> } {
  const shareable = new Set<string>();
  const hidden = new Set<string>();
  for (const id of askerCanView) {
    if (audienceCanView === null || audienceCanView.has(id)) shareable.add(id);
    else hidden.add(id);
  }
  return { shareable, hidden };
}

export interface AnswerContext {
  guildId: string;
  question: string;
  asker: string;
  /** Channels whose content may be shown to the AI and in the answer. */
  aiChannels: string[];
  /** "Save only" channels: matches are linked, never read by the AI. */
  saveOnlyChannels: string[];
  /** Channels the asker can read but the audience can't: links go to the asker's DMs. */
  hiddenChannels: string[];
  channelNames: Map<string, string>;
  reminders: Reminder[];
  /** The asker's upcoming Google Calendar events, already formatted, or empty. */
  calendar?: string;
  timeZone: string;
}

export interface Answer {
  text: string;
  /** Extra links to DM the asker privately (from channels not everyone here can see). */
  privateLinks: string[];
}

function sourceLine(n: number, h: SearchHit, names: Map<string, string>, timeZone: string): string {
  const date = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(
    new Date(h.created_at),
  );
  const filed = h.title ? ` | filed as: ${h.title}${h.summary ? ` — ${h.summary}` : ""}` : "";
  return `[${n}] ${date} #${names.get(h.channel_id) ?? "?"} ${h.author_name}: ${h.content.slice(0, 600)}${filed}`;
}

export async function answerQuestion(brain: Brain, store: Store, ctx: AnswerContext): Promise<Answer> {
  const query = searchQuery(ctx.question);
  const hits = store.search(query, ctx.aiChannels, 20);
  const saveHits = store.search(query, ctx.saveOnlyChannels, 5);
  const hiddenHits = store.search(query, ctx.hiddenChannels, 5);

  const link = (h: SearchHit) => jumpLink(ctx.guildId, h.channel_id, h.message_id);
  const privateLinks = hiddenHits.map(link);

  const reminderLines = ctx.reminders
    .slice(0, 10)
    .map((r) => `- ${new Date(r.due_at).toISOString()}: ${r.text}${r.repeat ? ` (repeats ${r.repeat})` : ""}`)
    .join("\n");

  let text: string;
  if (hits.length === 0 && !reminderLines && !ctx.calendar) {
    text = saveHits.length
      ? "I can't read those channels (they're save-only), but these look like matches:"
      : "Nothing saved about that yet. Post it and I'll remember next time.";
  } else {
    const sources = hits.map((h, i) => sourceLine(i + 1, h, ctx.channelNames, ctx.timeZone)).join("\n");
    text = await brain.generate({
      tier: "fast",
      system: `Answer using ONLY the saved messages below. Cite sources like [1] or [2][3] right after the
claim they support. If the answer isn't there, say so in one line. Keep it short: a sentence or a few bullets.`,
      input: `Now: ${localNow(ctx.timeZone)}
Asked by: ${ctx.asker}
Question: ${ctx.question}

Saved messages:
${sources || "(none matched)"}

Upcoming reminders:
${reminderLines || "(none)"}

Your calendar (next 2 weeks):
${ctx.calendar || "(not connected)"}`,
    });
    text = linkCitations(text, hits.map(link));
    if (saveHits.length) text += "\n\nAlso in save-only channels (I don't read those):";
  }
  if (saveHits.length) text += "\n" + saveHits.map((h, i) => `[${i + 1}](<${link(h)}>)`).join(" ");
  if (privateLinks.length) text += "\n\n🔒 Found more in channels not everyone here can see. Sent you a DM.";
  return { text: text.slice(0, 1990), privateLinks };
}

/** Replace [n] citations with clickable jump links. Drops citations that point nowhere. */
export function linkCitations(text: string, links: string[]): string {
  return text.replace(/\[(\d{1,2})\](?!\()/g, (whole, n) => {
    const url = links[Number(n) - 1];
    return url ? `[[${n}]](<${url}>)` : "";
  });
}
