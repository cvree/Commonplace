// Today/tomorrow forecast in °F from the U.S. National Weather Service (api.weather.gov): free, no key, coarse
// location only (a town's lat/lon, never an address). A forecast older than 18 hours is treated as stale and left
// off the page rather than printed wrong. Wind and rain notes appear only when the forecast supports them.
import { weekdayName } from "./dates.js";
import type { Forecast } from "./types.js";

const UA = { "User-Agent": "DodoDaily/1.0 (self-hosted household bot)", Accept: "application/geo+json" };

export interface NwsPeriod {
  startTime: string;
  isDaytime: boolean;
  temperature: number;
  temperatureUnit: string;
  windSpeed: string;
  shortForecast: string;
  probabilityOfPrecipitation?: { value: number | null };
}

export interface CachedForecast {
  fetchedAt: number;
  periods: NwsPeriod[];
  alerts: string[];
}

export const STALE_MS = 18 * 3_600_000;

function icon(s: string): Forecast["icon"] {
  const t = s.toLowerCase();
  if (/rain|shower|drizzle|storm/.test(t)) return "rain";
  if (/fog|haze|smoke/.test(t)) return "fog";
  if (/wind|breezy|gust/.test(t)) return "wind";
  if (/partly|mostly sunny|few clouds/.test(t)) return "partly";
  if (/cloud|overcast/.test(t)) return "cloud";
  return "sun";
}

function tidy(s: string): string {
  return s.replace(/\bthen\b.*$/i, "").replace(/\s+/g, " ").trim().slice(0, 28);
}

/** Build the two-day strip from NWS periods. Missing data stays missing. */
export function forecastStrip(c: CachedForecast | null, planDate: string, nextDate: string, now: number): Forecast[] {
  if (!c || now - c.fetchedAt > STALE_MS) return [];
  const out: Forecast[] = [];
  for (const [day, label] of [[planDate, "Today"], [nextDate, weekdayName(nextDate)]] as const) {
    const dayP = c.periods.find((p) => p.isDaytime && p.startTime.slice(0, 10) === day);
    const nightP = c.periods.find((p) => !p.isDaytime && p.startTime.slice(0, 10) === day);
    if (!dayP || !nightP) continue;
    const toF = (p: NwsPeriod) => (p.temperatureUnit === "C" ? Math.round((p.temperature * 9) / 5 + 32) : p.temperature);
    const gust = Math.max(...[dayP, nightP].flatMap((p) => (p.windSpeed.match(/\d+/g) ?? []).map(Number)));
    const pop = Math.max(dayP.probabilityOfPrecipitation?.value ?? 0, nightP.probabilityOfPrecipitation?.value ?? 0);
    const notes: string[] = [];
    if (gust >= 20) notes.push(`wind to ${gust} mph`);
    if (pop >= 30) notes.push(`${pop}% rain`);
    if (label === "Today" && c.alerts.length) notes.unshift(c.alerts[0]!);
    out.push({ label, summary: tidy(dayP.shortForecast), high: toF(dayP), low: toF(nightP), note: notes.join(" · ") || undefined, icon: icon(dayP.shortForecast) });
  }
  return out;
}

/** Fetch from NWS with a timeout. Returns null on any failure (the planner prints no forecast, never a guess). */
export async function fetchForecast(lat: number, lon: number, fetchFn: typeof fetch = fetch, now = Date.now()): Promise<CachedForecast | null> {
  try {
    const pt = await fetchFn(`https://api.weather.gov/points/${lat.toFixed(3)},${lon.toFixed(3)}`, { headers: UA, signal: AbortSignal.timeout(10_000) });
    if (!pt.ok) return null;
    const url = ((await pt.json()) as { properties?: { forecast?: string } }).properties?.forecast;
    if (!url?.startsWith("https://api.weather.gov/")) return null;
    const fc = await fetchFn(url, { headers: UA, signal: AbortSignal.timeout(10_000) });
    if (!fc.ok) return null;
    const periods = (((await fc.json()) as { properties?: { periods?: NwsPeriod[] } }).properties?.periods ?? []).slice(0, 8);
    let alerts: string[] = [];
    try {
      const al = await fetchFn(`https://api.weather.gov/alerts/active?point=${lat.toFixed(3)},${lon.toFixed(3)}`, { headers: UA, signal: AbortSignal.timeout(8_000) });
      if (al.ok) alerts = (((await al.json()) as { features?: { properties?: { event?: string } }[] }).features ?? []).map((f) => String(f.properties?.event ?? "")).filter(Boolean).slice(0, 2);
    } catch {
      // alerts are optional
    }
    return periods.length ? { fetchedAt: now, periods, alerts } : null;
  } catch {
    return null;
  }
}
