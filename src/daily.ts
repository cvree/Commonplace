// Two small daily DMs you can pick from the routines menu:
//  🧩 Quizit: I give you a definition, you type the word. Your own saved words first, a good word bank after.
//  💬 Quote of the day: one quote you saved, with what it means, how to use it today, and a question to sit with.
// Pure: picking, checking answers, and drawing the cards. bot.ts sends them.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";

export interface Word {
  word: string;
  definition: string;
  example?: string;
  /** True when it came from something you saved. */
  mine?: boolean;
}

/** Useful words: ones that make writing and talking sharper, not trivia. */
export const WORD_BANK: Word[] = [
  { word: "laconic", definition: "Using very few words", example: "His laconic reply, \"Fine,\" ended the argument." },
  { word: "candor", definition: "Being open and honest, even when it's uncomfortable", example: "I appreciated her candor about the delay." },
  { word: "equanimity", definition: "Staying calm and even-tempered, especially under stress", example: "She took the bad news with equanimity." },
  { word: "pragmatic", definition: "Dealing with things in a practical way, based on what works", example: "Let's be pragmatic and ship the simple version." },
  { word: "ephemeral", definition: "Lasting a very short time", example: "Trends online are ephemeral." },
  { word: "meticulous", definition: "Showing great attention to detail; very careful", example: "He kept meticulous notes." },
  { word: "resilient", definition: "Able to recover quickly from difficulty", example: "Kids are more resilient than we think." },
  { word: "ambivalent", definition: "Having mixed feelings about something", example: "I'm ambivalent about moving." },
  { word: "cogent", definition: "Clear, logical and convincing", example: "She made a cogent case for the change." },
  { word: "diligent", definition: "Careful and hard-working, steady effort", example: "A diligent student reviews every night." },
  { word: "empathy", definition: "The ability to understand and share someone else's feelings", example: "Good managers lead with empathy." },
  { word: "frugal", definition: "Careful with money; avoiding waste", example: "Being frugal now buys freedom later." },
  { word: "gregarious", definition: "Fond of company; sociable", example: "Her gregarious brother knew everyone at the party." },
  { word: "hubris", definition: "Excessive pride or self-confidence", example: "Hubris made him skip the practice round." },
  { word: "impetus", definition: "The force or energy that makes something happen", example: "The deadline gave us the impetus to finish." },
  { word: "juxtapose", definition: "To place side by side to compare or contrast", example: "The photo juxtaposes old and new buildings." },
  { word: "lucid", definition: "Expressed clearly; easy to understand", example: "A lucid explanation beats a long one." },
  { word: "mitigate", definition: "To make something less severe or painful", example: "Sleep mitigates the effects of stress." },
  { word: "nuance", definition: "A subtle difference in meaning, feeling or tone", example: "Texts lose the nuance of your voice." },
  { word: "obfuscate", definition: "To make something unclear or hard to understand, often on purpose", example: "The contract obfuscates the fees." },
  { word: "paradigm", definition: "A typical model or way of thinking about something", example: "Phones changed the paradigm of photography." },
  { word: "quell", definition: "To put an end to; to calm or suppress", example: "A quick call quelled the rumor." },
  { word: "reticent", definition: "Not revealing your thoughts or feelings readily", example: "He was reticent about his past." },
  { word: "sanguine", definition: "Optimistic, especially when things look bad", example: "She stayed sanguine about the job hunt." },
  { word: "tenacious", definition: "Holding on firmly; not giving up", example: "A tenacious player chases every ball." },
  { word: "ubiquitous", definition: "Found everywhere", example: "Phones are ubiquitous now." },
  { word: "venerate", definition: "To regard with great respect", example: "They venerate their grandparents." },
  { word: "wistful", definition: "Having a gentle, sad longing, often for the past", example: "A wistful look at old photos." },
  { word: "zealous", definition: "Full of great energy or enthusiasm for a cause", example: "A zealous fan of the team." },
  { word: "acumen", definition: "The ability to make good judgments and quick decisions", example: "Her business acumen paid off." },
  { word: "benevolent", definition: "Kind and well-meaning", example: "A benevolent neighbor shoveled our walk." },
  { word: "catalyst", definition: "Something that causes or speeds up a change", example: "The move was a catalyst for new habits." },
  { word: "deference", definition: "Polite respect for someone's wishes or judgment", example: "In deference to the host, we left early." },
  { word: "eloquent", definition: "Fluent and persuasive in speaking or writing", example: "An eloquent toast." },
  { word: "fastidious", definition: "Very concerned about accuracy, detail and cleanliness", example: "A fastidious cook wipes as he goes." },
  { word: "galvanize", definition: "To shock or excite someone into taking action", example: "The speech galvanized the team." },
  { word: "hedonism", definition: "Living for pleasure above everything else", example: "A weekend of pure hedonism." },
  { word: "innate", definition: "Inborn; natural rather than learned", example: "An innate sense of rhythm." },
  { word: "lethargic", definition: "Sluggish and low on energy", example: "Too much screen time leaves me lethargic." },
  { word: "magnanimous", definition: "Generous and forgiving, especially to a rival", example: "She was magnanimous in victory." },
  { word: "nostalgia", definition: "A sentimental longing for the past", example: "That song is pure nostalgia." },
  { word: "ostensibly", definition: "As it appears or is claimed, but maybe not really", example: "Ostensibly a quick call, it lasted an hour." },
  { word: "procrastinate", definition: "To delay doing something you should do", example: "I procrastinate when a task feels big." },
  { word: "quintessential", definition: "The most perfect or typical example of something", example: "The quintessential summer day." },
  { word: "rapport", definition: "A close, easy relationship where people understand each other", example: "They built rapport over coffee." },
  { word: "serendipity", definition: "Finding something good by happy accident", example: "Meeting her was pure serendipity." },
  { word: "trepidation", definition: "Fear or worry about something that may happen", example: "With some trepidation, I hit send." },
  { word: "unequivocal", definition: "Leaving no doubt; completely clear", example: "An unequivocal yes." },
  { word: "vindicate", definition: "To show someone was right or blameless", example: "The results vindicated her choice." },
  { word: "whimsical", definition: "Playfully quaint or fanciful", example: "A whimsical little café." },
  { word: "astute", definition: "Quick to notice and understand things, and use them to your advantage", example: "An astute question." },
  { word: "brevity", definition: "Using few words; being brief", example: "Brevity is the soul of wit." },
  { word: "complacent", definition: "Too satisfied with yourself to see danger or room to improve", example: "Winning made them complacent." },
  { word: "discerning", definition: "Having good judgment, especially about quality", example: "A discerning reader." },
  { word: "earnest", definition: "Sincere and serious in intention", example: "An earnest apology." },
  { word: "fortitude", definition: "Courage in pain or hard times", example: "She showed real fortitude in recovery." },
  { word: "integrity", definition: "Being honest and having strong moral principles", example: "He kept his word: integrity." },
  { word: "momentum", definition: "The force that keeps something moving once it starts", example: "Small wins build momentum." },
  { word: "poignant", definition: "Evoking a keen sense of sadness or regret", example: "A poignant goodbye." },
  { word: "savor", definition: "To enjoy something slowly and completely", example: "Savor the first sip." },
];

/** Plain letters only, for comparing a typed answer. */
export function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
}

function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length]![b.length]!;
}

/** "right" | "close" (one letter off on a longer word: counts, but shows the spelling) | "wrong". */
export function checkGuess(guess: string, word: string): "right" | "close" | "wrong" {
  const g = norm(guess);
  const w = norm(word);
  if (!g) return "wrong";
  if (g === w) return "right";
  // "laconically" for "laconic", "procrastinating" for "procrastinate": the same word in another form.
  let common = 0;
  while (common < g.length && common < w.length && g[common] === w[common]) common++;
  if (w.length >= 5 && common >= w.length - 1 && Math.abs(g.length - w.length) <= 4) return "close";
  if (w.length >= 6 && distance(g, w) <= 1) return "close";
  return "wrong";
}

/** First letter, then the length as blanks: "l _ _ _ _ _ _ (7 letters)". */
export function hint(word: string): string {
  const w = word.trim();
  return `${w[0]!.toUpperCase()} ${"_ ".repeat(Math.max(0, w.length - 1)).trim()}  (${w.length} letters)`;
}

/**
 * Words you saved in a learning or vocab channel, when they're written as "word: meaning", "word - meaning",
 * "new word: word, meaning" or "word (meaning)". Anything else is skipped rather than guessed.
 */
export function wordsFromSaved(texts: string[]): Word[] {
  const out: Word[] = [];
  const seen = new Set<string>();
  for (const raw of texts) {
    const t = raw.replace(/^\s*(new\s+)?(vocab|word|word of the day|wotd)\s*[:\-–—]\s*/i, "").trim();
    const m = t.match(/^([A-Za-z][A-Za-z'-]{2,24})\s*(?:[:=–—]|\s-\s|,|\()\s*(.{6,200}?)\)?\s*$/);
    if (!m) continue;
    const word = m[1]!.trim();
    const definition = m[2]!.replace(/^(means?|meaning|definition)\s*[:\-]?\s*/i, "").trim();
    if (!definition || definition.toLowerCase().includes(word.toLowerCase())) continue;
    const k = word.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ word, definition: definition[0]!.toUpperCase() + definition.slice(1), mine: true });
  }
  return out;
}

/** A vocab channel: #vocab-words, #vocab, #words, #word-of-the-day… */
export function isVocabChannel(name: string): boolean {
  return /vocab|^words?\b|word-?of-?the-?day|wotd/i.test(name);
}

/** Where quotes and advice live: the quotes collection, plus any channel or thread named "Quote: …" or "Advice: …". */
export function isQuoteChannel(name: string, collection: string | null): boolean {
  return collection === "quotes" || /^(quotes?|advice)\b/i.test(name.trim());
}

/**
 * The words in a vocab channel post. "word: meaning" lines are read as-is; a line that's just a word or two
 * ("laconic", "per se") is a bare word that still needs a definition.
 */
export function vocabFromPost(content: string): { words: Word[]; bare: string[] } {
  const lines = content.split(/\n+/).map((l) => l.replace(/^[\s•\-*\d.)]+/, "").replace(/[*_`]/g, "").trim()).filter(Boolean);
  const words = wordsFromSaved(lines);
  const got = new Set(words.map((w) => w.word.toLowerCase()));
  const bare = lines.filter((l) => /^[A-Za-z][A-Za-z'-]{2,24}( [A-Za-z'-]{2,24}){0,2}$/.test(l) && !got.has(l.toLowerCase())).map((l) => l.toLowerCase());
  return { words, bare: [...new Set(bare)] };
}

/** Today's word: one of yours most days (2 of 3) when you have some, never one from the last 30 quizzes. */
export function pickWord(mine: Word[], recent: string[], seed: number): Word {
  const fresh = (list: Word[]) => list.filter((w) => !recent.includes(norm(w.word)));
  const own = fresh(mine);
  const bank = fresh(WORD_BANK);
  const useMine = own.length > 0 && (bank.length === 0 || seed % 3 !== 2);
  const pool = useMine ? own : bank.length ? bank : WORD_BANK;
  return pool[seed % pool.length]!;
}

export interface QuizState {
  word: string;
  definition: string;
  example?: string;
  mine?: boolean;
  day: string;
  tries: number;
  hinted: boolean;
  done: "" | "right" | "shown";
}

export function quizCard(guildId: string, q: QuizState, note?: string) {
  const embed = new EmbedBuilder()
    .setColor(q.done === "right" ? 0x2ecc71 : q.done === "shown" ? 0x99aab5 : 0x1abc9c)
    .setTitle(q.done ? `🧩 ${q.word}` : "🧩 Quizit · what's the word?")
    .setDescription(`> ${q.definition}${q.mine ? "\n_From a word you saved_" : ""}`);
  if (q.hinted && !q.done) embed.addFields({ name: "💡 Hint", value: `\`${hint(q.word)}\`` });
  if (q.done && q.example) embed.addFields({ name: "Used in a sentence", value: `_${q.example}_` });
  if (note) embed.addFields({ name: "\u200b", value: note });
  embed.setFooter({ text: q.done ? "Next one tomorrow · Dodo" : "Tap Answer and type the word" });
  if (q.done) return { embeds: [embed], components: [] };
  const r = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`su:qz:ans:${guildId}`).setLabel("Answer").setEmoji("✍️").setStyle(ButtonStyle.Primary),
    ...(q.hinted ? [] : [new ButtonBuilder().setCustomId(`su:qz:hint:${guildId}`).setLabel("Hint").setEmoji("💡").setStyle(ButtonStyle.Secondary)]),
    new ButtonBuilder().setCustomId(`su:qz:show:${guildId}`).setLabel("Show me").setEmoji("🙈").setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [r] };
}

/** What a typed answer turns the quiz into, plus the line to show. */
export function answerQuiz(q: QuizState, guess: string): { q: QuizState; note: string } {
  const r = checkGuess(guess, q.word);
  if (r === "right") return { q: { ...q, tries: q.tries + 1, done: "right" }, note: q.tries === 0 && !q.hinted ? "✅ First try. Nice." : "✅ Got it." };
  if (r === "close") return { q: { ...q, tries: q.tries + 1, done: "right" }, note: `✅ Close enough! It's spelled **${q.word}**.` };
  const tries = q.tries + 1;
  return { q: { ...q, tries }, note: `❌ Not **${guess.trim().slice(0, 40)}**. ${tries >= 2 && !q.hinted ? "Try the hint." : "Try again."}` };
}

// ───────────────────────── quote of the day ─────────────────────────

export interface QuoteTake {
  meaning: string;
  today: string;
  question: string;
}

/** When there's no AI to ask (or it's busy), a take that still works for any quote. */
export const PLAIN_TAKE: QuoteTake = {
  meaning: "Read it twice, slowly. What is it really asking of you?",
  today: "Pick one moment today where this applies, and act like you believe it.",
  question: "Where in my life is this already true, and where isn't it yet?",
};

/** A saved quote's text, without "quote:" in front or wrapping quote marks. */
export function cleanQuote(s: string): string {
  return s
    .replace(/^\s*(quote|q|advice)\s*[:\-–—]\s*/i, "")
    .trim()
    .replace(/^["“”']+|["“”']+$/g, "")
    .trim();
}

/** Pick a quote not sent in the last 30 days. */
export function pickQuote<T extends { id: string }>(quotes: T[], recent: string[], seed: number): T | null {
  if (!quotes.length) return null;
  const fresh = quotes.filter((q) => !recent.includes(q.id));
  const pool = fresh.length ? fresh : quotes;
  return pool[seed % pool.length]!;
}

export function quoteCard(guildId: string, text: string, take: QuoteTake, link?: string) {
  const embed = new EmbedBuilder()
    .setColor(0xe67e22)
    .setTitle("💬 Your quote for today")
    .setDescription(`> ${cleanQuote(text).slice(0, 900).replace(/\n/g, "\n> ")}${link ? `\n[where you saved it](${link})` : ""}\n\u200b`)
    .addFields(
      { name: "What it means", value: take.meaning.slice(0, 1024) },
      { name: "Use it today", value: take.today.slice(0, 1024) },
      { name: "Sit with this", value: `_${take.question.slice(0, 1000)}_` },
    )
    .setFooter({ text: "Dodo · from the quotes you saved" });
  const r = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`su:qt:now:${guildId}`).setLabel("Another one").setEmoji("🔁").setStyle(ButtonStyle.Secondary),
  );
  return { embeds: [embed], components: [r] };
}

/** A simple number from a string, so the same day picks the same word. */
export function seedOf(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Used until you've saved quotes of your own. Each carries its own take, so no AI is needed. */
export const QUOTE_BANK: { id: string; text: string; take: QuoteTake }[] = [
  {
    id: "bank:aurelius",
    text: "You have power over your mind, not outside events. Realize this, and you will find strength. (Marcus Aurelius)",
    take: { meaning: "Most stress is about things you can't control. Your reaction is the one thing you always can.", today: "When something annoys you today, say \"not mine to control\" and put the energy into your next move instead.", question: "What am I worrying about that I can't actually change?" },
  },
  {
    id: "bank:seneca",
    text: "We suffer more often in imagination than in reality. (Seneca)",
    take: { meaning: "The story in your head is usually worse than what actually happens.", today: "Pick the thing you're dreading most and do the first 5 minutes of it.", question: "What's the most likely outcome, not the worst one?" },
  },
  {
    id: "bank:dillard",
    text: "How we spend our days is, of course, how we spend our lives. (Annie Dillard)",
    take: { meaning: "A life isn't made of big moments. It's made of ordinary days, repeated.", today: "Look at tonight's plan. Swap one scroll session for one thing future-you will thank you for.", question: "If today repeated for a year, where would I end up?" },
  },
  {
    id: "bank:clear",
    text: "You do not rise to the level of your goals. You fall to the level of your systems. (James Clear)",
    take: { meaning: "Goals set direction, but habits and setups decide what actually happens.", today: "Make one good choice easier: put the water bottle out, the phone in another room, the gym bag by the door.", question: "Which of my goals has no system behind it yet?" },
  },
  {
    id: "bank:twain",
    text: "The secret of getting ahead is getting started. (Mark Twain)",
    take: { meaning: "Momentum comes after you begin, not before.", today: "Pick the task you've been avoiding and set a 10-minute timer. Stop after 10 if you want.", question: "What would I start today if it only had to take 10 minutes?" },
  },
  {
    id: "bank:epictetus",
    text: "No man is free who is not master of himself. (Epictetus)",
    take: { meaning: "Freedom is less about options and more about being able to choose well.", today: "Notice one urge today (snack, scroll, snap reply) and wait 60 seconds before acting on it.", question: "Where do my habits choose for me?" },
  },
  {
    id: "bank:angelou",
    text: "People will forget what you said, people will forget what you did, but people will never forget how you made them feel. (Maya Angelou)",
    take: { meaning: "Kindness and attention outlast being right.", today: "Send one person a specific thank-you or compliment. Two sentences is enough.", question: "How do people usually feel after time with me?" },
  },
  {
    id: "bank:franklin",
    text: "Lost time is never found again. (Benjamin Franklin)",
    take: { meaning: "Time is the one thing you can't earn back, so spend it on purpose.", today: "Check your screen time tonight. Pick one app to cut by 15 minutes tomorrow.", question: "What am I giving time to that I wouldn't pay money for?" },
  },
];
