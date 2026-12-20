// Quotes from the reader's real quote channel and its Gold/Advice threads. Only a complete, exact, meaningful
// quotation qualifies: a title fragment, a reminder ("Repeat Defend Gameplan"), a link, a truncated line or anything
// Dodo itself wrote never does. When nothing qualifies, the slot is skipped. There is no fallback quote bank here.

export interface QuoteSource {
  id: string;
  channelId: string;
  /** The thread or channel name, e.g. "Gold" or "Quote: Maya Angelou". */
  place: string;
  authorIsBot: boolean;
  content: string;
  createdAt: number;
}

export interface QuoteCandidate {
  id: string;
  channelId: string;
  text: string;
  by?: string;
  score: number;
}

const BLOCK = [/^repeat defend gameplan$/i];

/** Reminder-like lines: short imperative or label text, not a quotation. */
function looksLikeReminder(t: string): boolean {
  const words = t.split(/\s+/);
  if (words.length <= 5 && words.every((w) => /^[A-Z][a-z]*$/.test(w))) return true; // Title Case Label
  return /^(remember|don'?t forget|todo|to do|reminder|note to self)\b/i.test(t);
}

/** Split "text — Author" / "\"text\" - Author" / "Author: text" into parts. */
export function splitAttribution(raw: string, place: string): { text: string; by?: string } {
  let t = raw.replace(/\s+/g, " ").trim();
  let by: string | undefined;
  const dash = t.match(/^(.*?[.!?"”’)])\s*[-–—~]{1,2}\s*([A-Z][\w.'’ -]{1,48})$/);
  if (dash) {
    t = dash[1]!.trim();
    by = dash[2]!.trim();
  } else {
    const colon = t.match(/^([A-Z][\w.'’ -]{1,40}):\s+["“](.+)["”]$/);
    if (colon) {
      by = colon[1]!.trim();
      t = colon[2]!.trim();
    }
  }
  const fromPlace = place.match(/^(?:quote|advice)\s*[:\-–—]\s*(.+)$/i);
  if (!by && fromPlace && /^[A-Z]/.test(fromPlace[1]!.trim()) && fromPlace[1]!.trim().split(" ").length <= 4) by = fromPlace[1]!.trim();
  t = t.replace(/^["“]|["”]$/g, "").trim();
  return { text: t, by };
}

/** Score a saved quote; null means it doesn't qualify for print. */
export function judgeQuote(q: QuoteSource): QuoteCandidate | null {
  if (q.authorIsBot) return null;
  const body = q.content.replace(/<a?:\w+:\d+>/g, "").trim();
  if (!body || /^https?:\/\/\S+$/.test(body) || BLOCK.some((b) => b.test(body))) return null;
  const { text, by } = splitAttribution(body, q.place);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 6 || words.length > 60) return null;
  if (/(\.\.\.|…)$/.test(text) || /[,:;\-–—(]$/.test(text)) return null; // truncated
  if (!/[.!?"”’)]$/.test(text) && !/[a-z]$/.test(text)) return null;
  if ((text.match(/["“”]/g) ?? []).length % 2 === 1) return null; // unbalanced quotation marks
  if (looksLikeReminder(text)) return null;
  if (/https?:\/\//.test(text)) return null;
  let score = 1;
  if (by) score += 1;
  if (/[.!?]$/.test(text)) score += 0.5;
  if (words.length >= 10 && words.length <= 35) score += 0.5;
  if (/gold|advice/i.test(q.place)) score += 0.3;
  return { id: q.id, channelId: q.channelId, text: /[.!?"”’)]$/.test(text) ? text : `${text}.`, by, score };
}

/** The best fresh quote, or null when none is strong enough (score ≥ 2 means complete AND attributed, or close). */
export function pickQuote(sources: QuoteSource[], recentIds: Set<string>, seed: number): QuoteCandidate | null {
  const ok = sources.map(judgeQuote).filter((q): q is QuoteCandidate => q !== null && !recentIds.has(q.id) && q.score >= 2);
  if (!ok.length) return null;
  ok.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const top = ok.filter((q) => q.score >= ok[0]!.score - 0.5);
  return top[seed % top.length]!;
}
