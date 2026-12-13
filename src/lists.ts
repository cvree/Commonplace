import { collection } from "./collections.js";
import type { Entry } from "./db.js";
import { jumpLink } from "./answer.js";

/** The pinned "living list" for a collection channel. Grouped (e.g. by person) when the collection says so. */
export function renderList(
  guildId: string,
  collectionKey: string,
  entries: (Entry & { channel_id: string })[],
  maxChars = 1900,
): string {
  const c = collection(collectionKey);
  const header = `${c?.emoji ?? "📌"} **${c?.label ?? collectionKey} — living list**\n_I keep this up to date. Newest first._\n`;
  if (entries.length === 0) return `${header}\nNothing here yet. Post something and I'll add it.`;

  const line = (e: Entry & { channel_id: string }) =>
    `• [${e.title}](<${jumpLink(guildId, e.channel_id, e.message_id)}>)`;

  let body = "";
  if (c?.groupBy) {
    const groups = new Map<string, typeof entries>();
    for (const e of entries) {
      const key = e.group_key?.trim() || "Unsorted";
      const name = key.charAt(0).toUpperCase() + key.slice(1);
      groups.set(name, [...(groups.get(name) ?? []), e]);
    }
    const sorted = [...groups.entries()].sort(([a], [b]) => (a === "Unsorted" ? 1 : b === "Unsorted" ? -1 : a.localeCompare(b)));
    body = sorted.map(([name, items]) => `\n**${name}**\n${items.map(line).join("\n")}`).join("\n");
  } else {
    body = "\n" + entries.map(line).join("\n");
  }

  const full = header + body;
  if (full.length <= maxChars) return full;
  // Too long for one Discord message: cut whole lines and say how many were left out.
  const lines = full.split("\n");
  let out = "";
  let cut = 0;
  for (const l of lines) {
    if ((out + l + "\n").length > maxChars - 40) cut++;
    else out += l + "\n";
  }
  return `${out}_…and ${cut} more. Ask me to find anything._`;
}
