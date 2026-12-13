import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Brain, Part } from "./brain/brain.js";
import { parseJson } from "./brain/brain.js";
import { SUMMARY_RULES } from "./personality.js";

const run = promisify(execFile);

export type Platform = "youtube" | "instagram" | "tiktok" | "web";

const URL_RE = /https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]/gi;

export function extractUrls(text: string): string[] {
  return [...new Set(text.match(URL_RE) ?? [])];
}

export function platformOf(url: string): Platform {
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\.|^m\./, "");
  } catch {
    return "web";
  }
  if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") return "youtube";
  if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  return "web";
}

/** Links not worth summarizing (Discord itself, GIFs, images). */
export function worthSummarizing(url: string): boolean {
  return !/(discord\.com|discord\.gg|tenor\.com|giphy\.com|\.(png|jpe?g|gif|webp)(\?|$))/i.test(url);
}

export interface LinkSummary {
  title: string;
  creator: string;
  takeaways: string[];
  verdict: string;
  tags: string[];
}

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Short plain title" },
    creator: { type: "string", description: "Who made it, or empty" },
    takeaways: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5, description: "Each under 15 words" },
    verdict: { type: "string", description: "One line: who this is useful for, or the single best reason to watch/read" },
    tags: { type: "array", items: { type: "string" }, maxItems: 4 },
  },
  required: ["title", "creator", "takeaways", "verdict", "tags"],
};

async function summarize(brain: Brain, parts: Part[], background: boolean, lowMediaDetail = false): Promise<LinkSummary> {
  const text = await brain.generate({
    tier: "fast",
    system: SUMMARY_RULES,
    input: [...parts, { text: "Summarize this. 3 takeaways unless it truly needs more." }],
    json: SUMMARY_SCHEMA,
    background,
    lowMediaDetail,
  });
  return parseJson<LinkSummary>(text);
}

/** Turn a link into a plain-English summary. Throws if nothing usable could be read. */
export async function summarizeLink(
  brain: Brain,
  url: string,
  opts: { background?: boolean; ytDlpPath?: string | null; ytDlpCookies?: string | null; note?: string } = {},
): Promise<LinkSummary> {
  const background = opts.background ?? false;
  const note = opts.note ? [{ text: `The person who shared it wrote: "${opts.note.slice(0, 500)}"` }] : [];
  const platform = platformOf(url);

  if (platform === "youtube") {
    // Gemini watches public YouTube videos directly — no transcript scraping needed.
    return summarize(brain, [{ fileData: { fileUri: url } }, ...note], background, true);
  }

  if ((platform === "instagram" || platform === "tiktok") && opts.ytDlpPath) {
    const video = await downloadVideo(url, opts.ytDlpPath, opts.ytDlpCookies ?? null).catch(() => null);
    if (video) {
      try {
        const file = await brain.uploadFile(video.path, "video/mp4");
        return await summarize(brain, [{ fileData: file }, ...note], background, true);
      } finally {
        await rm(video.dir, { recursive: true, force: true });
      }
    }
  }

  // Everything else (and reel fallback): read the page text and meta tags.
  const page = await readPage(url);
  if (!page.text && !page.description) throw new Error("Couldn't read that page");
  // Reels behind a login wall have no caption in the page; don't summarize a login screen.
  if ((platform === "instagram" || platform === "tiktok") && !page.description) throw new Error("Couldn't open that reel");
  return summarize(
    brain,
    [{ text: `URL: ${url}\nTitle: ${page.title}\nDescription: ${page.description}\n\nPage text:\n${page.text}` }, ...note],
    background,
  );
}

async function downloadVideo(url: string, ytDlp: string, cookies: string | null): Promise<{ dir: string; path: string } | null> {
  const dir = await mkdtemp(join(tmpdir(), "commonplace-"));
  const args = ["-f", "b[filesize<60M]/b", "-o", join(dir, "video.%(ext)s"), "--no-playlist", "--max-filesize", "60M"];
  if (cookies) args.push("--cookies", cookies);
  args.push(url);
  try {
    await run(ytDlp, args, { timeout: 120_000 });
    const file = (await readdir(dir)).find((f) => f.startsWith("video."));
    return file ? { dir, path: join(dir, file) } : null;
  } catch {
    await rm(dir, { recursive: true, force: true });
    return null;
  }
}

export interface Page {
  title: string;
  description: string;
  text: string;
}

export async function readPage(url: string): Promise<Page> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; CommonplaceBot/1.0)", Accept: "text/html,*/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Page returned ${res.status}`);
  const html = (await res.text()).slice(0, 2_000_000);
  return parseHtml(html);
}

export function parseHtml(html: string): Page {
  const meta = (name: string) =>
    html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`, "i"))?.[1] ??
    html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`, "i"))?.[1] ??
    "";
  const title = decode(meta("og:title") || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || "");
  const description = decode(meta("og:description") || meta("description"));
  const bodyHtml = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html.replace(/<head[\s\S]*?<\/head>/i, " ");
  const body = bodyHtml
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const text = decode(body).replace(/\s+/g, " ").trim().slice(0, 15_000);
  return { title: title.trim(), description: description.trim(), text };
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ");
}

/** The card text posted under a shared link. */
export function renderSummary(s: LinkSummary, url: string): string {
  const head = s.creator ? `**${s.title}** — ${s.creator}` : `**${s.title}**`;
  const bullets = s.takeaways.map((t) => `• ${t}`).join("\n");
  return `${head}\n${bullets}\n**Worth it?** ${s.verdict}\n<${url}>`.slice(0, 1900);
}
