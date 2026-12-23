// Fitbit (and Pixel Watch) sync through the Google Health API, which replaced the Fitbit Web API
// (turned off Nov 2, 2026). OFF until GOOGLE_HEALTH_CLIENT_ID and GOOGLE_HEALTH_CLIENT_SECRET are set:
// see docs/fitbit.md for the 10-minute Google Cloud setup.
//
// Connecting needs no web server: the Google sign-in sends you to http://localhost/?code=…, a page that
// won't load. You copy that address and paste it into Dodo. Dodo keeps a refresh token and reads, once an hour,
// yesterday's and today's steps, sleep and weight. Weight and sleep fill in your check-ins, so Dodo doesn't ask.
//
// Pure helpers are exported for tests; FitbitClient does the network calls with an injectable fetch.

export const HEALTH_BASE = "https://health.googleapis.com/v4/users/me";
export const REDIRECT_URI = "http://localhost";
export const SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
];

export interface FitbitConfig {
  clientId: string;
  clientSecret: string;
}

export interface FitTokens {
  access: string;
  refresh: string;
  /** ms since epoch */
  expires: number;
}

/** One day from the watch. Anything the API didn't have is null. */
export interface FitDay {
  day: string;
  steps: number | null;
  sleepMin: number | null;
  /** "HH:MM" local, when the main sleep ended. */
  wokeAt: string | null;
  weightLb: number | null;
  /** "HH:MM" local, when the weight was taken. */
  weighedAt: string | null;
}

export function authUrl(cfg: FitbitConfig, state: string): string {
  const q = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
}

/** The sign-in code from what you pasted: the whole localhost address, or just the code. */
export function codeFrom(pasted: string): { code: string; state: string | null } | null {
  const t = pasted.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t) || t.startsWith("localhost")) {
    try {
      const u = new URL(t.startsWith("localhost") ? `http://${t}` : t);
      const code = u.searchParams.get("code");
      return code ? { code, state: u.searchParams.get("state") } : null;
    } catch {
      return null;
    }
  }
  return /^[\w\-/.]{10,}$/.test(t) ? { code: t, state: null } : null;
}

/** Marks an error where Google has dropped the sign-in (revoked, expired, password changed): only Reconnect fixes it. */
export const SIGNED_OUT = "fitbit-signed-out";
export const isSignedOut = (e: unknown): boolean => (e as { cause?: unknown })?.cause === SIGNED_OUT;

type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

async function tokenCall(cfg: FitbitConfig, params: Record<string, string>, f: Fetch): Promise<{ access_token: string; refresh_token?: string; expires_in: number }> {
  const res = await f("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }).toString(),
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 200);
    throw new Error(`Google sign-in said ${res.status}: ${body}`, { cause: /invalid_grant/.test(body) ? SIGNED_OUT : undefined });
  }
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
}

export async function exchangeCode(cfg: FitbitConfig, code: string, f: Fetch = fetch as unknown as Fetch, now = Date.now()): Promise<FitTokens> {
  const t = await tokenCall(cfg, { code, grant_type: "authorization_code", redirect_uri: REDIRECT_URI }, f);
  if (!t.refresh_token) throw new Error("Google didn't send a refresh token. Remove Dodo at myaccount.google.com/permissions and connect again.");
  return { access: t.access_token, refresh: t.refresh_token, expires: now + (t.expires_in - 60) * 1000 };
}

export async function refreshTokens(cfg: FitbitConfig, tok: FitTokens, f: Fetch = fetch as unknown as Fetch, now = Date.now()): Promise<FitTokens> {
  if (tok.expires > now) return tok;
  const t = await tokenCall(cfg, { refresh_token: tok.refresh, grant_type: "refresh_token" }, f);
  return { access: t.access_token, refresh: t.refresh_token ?? tok.refresh, expires: now + (t.expires_in - 60) * 1000 };
}

// ───────── reading the answers (defensive: field names follow Google's docs, numbers may come as strings) ─────────

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/** "2026-12-18T07:10:00" or an RFC 3339 time → "07:10". Civil (local) times are used as-is. */
export function clockOf(t: unknown): string | null {
  if (typeof t === "string") {
    const m = t.match(/T(\d{2}):(\d{2})/);
    return m ? `${m[1]}:${m[2]}` : null;
  }
  // Civil time objects: { date: {...}, time: { hours, minutes } }
  if (t && typeof t === "object") {
    const time = (t as { time?: { hours?: number; minutes?: number } }).time;
    if (time) return `${String(time.hours ?? 0).padStart(2, "0")}:${String(time.minutes ?? 0).padStart(2, "0")}`;
  }
  return null;
}

/** Steps for each day from a dailyRollUp answer: { "2026-12-18": 8430 }. */
export function stepsByDay(body: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const rows = (body as { rollupDataPoints?: unknown[] })?.rollupDataPoints ?? [];
  for (const r of rows as Record<string, unknown>[]) {
    const start = r.civilStartTime as unknown;
    const day = typeof start === "string" ? start.slice(0, 10) : civilDate(start);
    const n = num((r.steps as { countSum?: unknown })?.countSum);
    if (day && n !== null) out[day] = (out[day] ?? 0) + n;
  }
  return out;
}

function civilDate(v: unknown): string | null {
  const d = (v as { date?: { year?: number; month?: number; day?: number } })?.date;
  if (!d?.year || !d.month || !d.day) return null;
  return `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
}

/** The longest sleep that ended on `day`: minutes asleep and when it ended. */
export function sleepFor(body: unknown, day: string): { minutes: number; wokeAt: string | null } | null {
  let best: { minutes: number; wokeAt: string | null } | null = null;
  for (const p of ((body as { dataPoints?: unknown[] })?.dataPoints ?? []) as Record<string, unknown>[]) {
    const s = (p.sleep ?? p) as { interval?: Record<string, unknown>; summary?: { minutesAsleep?: unknown } };
    const end = s.interval?.civilEndTime ?? s.interval?.endTime;
    const endDay = typeof end === "string" ? end.slice(0, 10) : civilDate(end);
    if (endDay !== day) continue;
    const minutes = num(s.summary?.minutesAsleep);
    if (minutes === null) continue;
    if (!best || minutes > best.minutes) best = { minutes, wokeAt: clockOf(end) };
  }
  return best;
}

/** The last weight taken on `day`, in pounds. */
export function weightFor(body: unknown, day: string): { lb: number; at: string | null } | null {
  let last: { lb: number; at: string | null; key: string } | null = null;
  for (const p of ((body as { dataPoints?: unknown[] })?.dataPoints ?? []) as Record<string, unknown>[]) {
    const w = (p.weight ?? p) as Record<string, unknown> & { sampleTime?: { civilTime?: unknown; physicalTime?: unknown } };
    const when = w.sampleTime?.civilTime ?? w.sampleTime?.physicalTime;
    const wDay = typeof when === "string" ? when.slice(0, 10) : civilDate(when);
    if (wDay !== day) continue;
    let kg: number | null = null;
    for (const [k, v] of Object.entries(w)) {
      const n = num(v);
      if (n === null) continue;
      if (/gram/i.test(k) && !/kilo/i.test(k)) kg = n / 1000;
      else if (/kilo|kg/i.test(k)) kg = n;
      else if (/pound|lb/i.test(k)) kg = n / 2.20462;
    }
    if (kg === null) continue;
    const key = typeof when === "string" ? when : clockOf(when) ?? "";
    if (!last || key > last.key) last = { lb: Math.round(kg * 2.20462 * 10) / 10, at: clockOf(when), key };
  }
  return last ? { lb: last.lb, at: last.at } : null;
}

/** How a synced value is typed into a check-in, so it goes through the same reader as your own answers. */
export function checkinText(kind: "weight" | "sleep", d: FitDay): string | null {
  const ampm = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number) as [number, number];
    return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
  };
  if (kind === "weight" && d.weightLb !== null) return `${d.weightLb}${d.weighedAt ? ` at ${ampm(d.weighedAt)}` : ""}`;
  if (kind === "sleep" && d.sleepMin !== null) return `${Math.round((d.sleepMin / 60) * 10) / 10}${d.wokeAt ? `, woke ${ampm(d.wokeAt)}` : ""}`;
  return null;
}

/** One line for the printout or a DM: "8,430 steps · 6.8 h sleep · 182.4 lb". */
export function fitLine(d: FitDay): string {
  const bits: string[] = [];
  if (d.steps !== null) bits.push(`${d.steps.toLocaleString("en-US")} steps`);
  if (d.sleepMin !== null) bits.push(`${Math.round((d.sleepMin / 60) * 10) / 10} h sleep`);
  if (d.weightLb !== null) bits.push(`${d.weightLb} lb`);
  return bits.join(" · ");
}

const civil = (day: string) => {
  const [year, month, d] = day.split("-").map(Number) as [number, number, number];
  return { year, month, day: d };
};

/** The network side. Each call is one small request; the sync runs hourly. */
export class FitbitClient {
  /** The last failed read, so a sync that gets nothing can say why. */
  lastError: string | null = null;

  constructor(
    private cfg: FitbitConfig,
    private f: Fetch = fetch as unknown as Fetch,
    private warn: (msg: string) => void = (msg) => console.warn(msg),
  ) {}

  /** One data type failing (say, no weight scope) shouldn't lose the other two, but it should be logged. */
  private miss(what: string) {
    return (e: unknown): null => {
      this.lastError = `${what}: ${(e as Error).message}`;
      this.warn(`fitbit ${this.lastError}`);
      return null;
    };
  }

  private async get(tok: FitTokens, path: string, params: Record<string, string>): Promise<unknown> {
    const res = await this.f(`${HEALTH_BASE}/${path}?${new URLSearchParams(params).toString()}`, { headers: { Authorization: `Bearer ${tok.access}` } });
    if (!res.ok) throw new Error(`Google Health ${path} said ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  private async post(tok: FitTokens, path: string, body: unknown): Promise<unknown> {
    const res = await this.f(`${HEALTH_BASE}/${path}`, { method: "POST", headers: { Authorization: `Bearer ${tok.access}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`Google Health ${path} said ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  /** Steps, sleep and weight for `day` (and the steps for the day before it, from the same call). */
  async day(tok: FitTokens, day: string, dayBefore: string, dayAfter: string): Promise<FitDay> {
    const [steps, sleep, weight] = await Promise.all([
      this.post(tok, "dataTypes/steps/dataPoints:dailyRollUp", { range: { start: { date: civil(dayBefore) }, end: { date: civil(dayAfter) } }, windowSizeDays: 1 }).catch(this.miss("steps")),
      this.get(tok, "dataTypes/sleep/dataPoints", { filter: `sleep.interval.civil_end_time >= "${dayBefore}T12:00:00"`, pageSize: "25" }).catch(this.miss("sleep")),
      // Google's docs filter sample types on physical (UTC) time; a day early covers every time zone, and weightFor keeps only `day`.
      this.get(tok, "dataTypes/weight/dataPoints", { filter: `weight.sample_time.physical_time >= "${dayBefore}T00:00:00Z"`, pageSize: "50" }).catch(this.miss("weight")),
    ]);
    if (steps === null && sleep === null && weight === null) throw new Error(`Google Health answered none of steps, sleep or weight (${this.lastError ?? "no reason given"})`);
    const s = sleepFor(sleep, day);
    const w = weightFor(weight, day);
    return { day, steps: stepsByDay(steps)[day] ?? null, sleepMin: s?.minutes ?? null, wokeAt: s?.wokeAt ?? null, weightLb: w?.lb ?? null, weighedAt: w?.at ?? null };
  }
}
