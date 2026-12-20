// Big news of the week, for the printout. Source: Wikipedia's free daily feed (the Main Page's
// "In the news" box, "On this day" and the most-read articles). No key, no cost, no AI needed.
// https://en.wikipedia.org/api/rest_v1/#/Feed

export interface NewsItem {
  text: string;
  /** The Wikipedia articles the item links to, with their summaries (used by the Dodo Daily as source material). */
  links?: { title: string; extract: string; url: string }[];
}

export interface WorldFeed {
  news: NewsItem[];
  onThisDay: { year: number; text: string }[];
  mostRead: string[];
}

const EMPTY: WorldFeed = { news: [], onThisDay: [], mostRead: [] };

/** Wikipedia asks API users to say who they are. No personal details: just the app and its code page. */
const HEADERS = { "User-Agent": "DodoHouseholdBot/1.0 (https://github.com/cvree/Commonplace)", Accept: "application/json" };

export function stripHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

/** Pull what we need out of the feed's JSON; anything odd is skipped rather than trusted. */
export function parseFeed(json: unknown): WorldFeed {
  const j = (json ?? {}) as {
    news?: { story?: string; links?: { normalizedtitle?: string; titles?: { normalized?: string }; extract?: string; content_urls?: { desktop?: { page?: string } } }[] }[];
    onthisday?: { year?: number; text?: string }[];
    mostread?: { articles?: { normalizedtitle?: string; titles?: { normalized?: string }; views?: number }[] };
  };
  const news = (Array.isArray(j.news) ? j.news : [])
    .map((n) => ({
      text: stripHtml(String(n?.story ?? "")),
      links: (Array.isArray(n?.links) ? n.links : [])
        .map((l) => ({ title: String(l?.normalizedtitle ?? l?.titles?.normalized ?? ""), extract: String(l?.extract ?? "").slice(0, 1500), url: String(l?.content_urls?.desktop?.page ?? "") }))
        .filter((l) => l.title && l.url.startsWith("https://"))
        .slice(0, 4),
    }))
    .filter((n) => n.text.length > 10)
    .slice(0, 8)
    .map((n) => ({ text: n.text.slice(0, 300), ...(n.links.length ? { links: n.links } : {}) }));
  const onThisDay = (Array.isArray(j.onthisday) ? j.onthisday : [])
    .filter((o) => Number.isFinite(o?.year) && typeof o?.text === "string")
    .slice(0, 6)
    .map((o) => ({ year: o.year!, text: stripHtml(o.text!).slice(0, 220) }));
  const mostRead = (Array.isArray(j.mostread?.articles) ? j.mostread!.articles! : [])
    .map((a) => a?.normalizedtitle ?? a?.titles?.normalized ?? "")
    .filter((t) => t && !/^(Main Page|Special:|Wikipedia:|Portal:)/.test(t))
    .slice(0, 6);
  return { news, onThisDay, mostRead };
}

/** The feed for a date (YYYY-MM-DD). Tries Wikipedia, then the Wikimedia API mirror. Never throws. */
export async function fetchWorld(day: string, fetchFn: typeof fetch = fetch): Promise<WorldFeed> {
  const [y, m, d] = day.split("-");
  const urls = [
    `https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`,
    `https://api.wikimedia.org/feed/v1/wikipedia/en/featured/${y}/${m}/${d}`,
  ];
  for (const url of urls) {
    try {
      const res = await fetchFn(url, { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) continue;
      const feed = parseFeed(await res.json());
      if (feed.news.length || feed.onThisDay.length) return feed;
    } catch {
      // try the next one
    }
  }
  return EMPTY;
}
