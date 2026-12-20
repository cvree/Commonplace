import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

/**
 * Google Calendar through a "service account": a robot Google account you create once.
 * Each person shares their calendar with the robot's email address ("Make changes to events"),
 * then tells the bot their calendar id (usually their Gmail address). No sign-in pages needed.
 */
export interface ServiceAccount {
  client_email: string;
  private_key: string;
}

export interface CalendarEvent {
  summary: string;
  start: number;
  end: number;
  allDay: boolean;
  /** Google's event id, when known. */
  id?: string;
  /** For all-day events: the calendar date as written (YYYY-MM-DD), so it never shifts across time zones. */
  day?: string;
}

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const b64url = (data: string | Buffer) => Buffer.from(data).toString("base64url");

export function loadServiceAccount(path: string): ServiceAccount {
  const json = JSON.parse(readFileSync(path, "utf8"));
  if (!json.client_email || !json.private_key) throw new Error(`${path} doesn't look like a service account key file`);
  return { client_email: json.client_email, private_key: json.private_key };
}

/** The signed request Google trades for an access token. */
export function signJwt(sa: ServiceAccount, nowSec = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: nowSec, exp: nowSec + 3600 }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${signer.sign(sa.private_key).toString("base64url")}`;
}

export class GoogleCalendar {
  private token: { value: string; expires: number } | null = null;

  constructor(
    private sa: ServiceAccount,
    private fetchFn: typeof fetch = fetch,
  ) {}

  get robotEmail(): string {
    return this.sa.client_email;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const res = await this.fetchFn("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signJwt(this.sa) }),
    });
    const body = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
    if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed: ${body.error_description ?? res.status}`);
    this.token = { value: body.access_token, expires: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  private async call(path: string, init: RequestInit = {}): Promise<any> {
    const res = await this.fetchFn(`https://www.googleapis.com/calendar/v3${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${await this.accessToken()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 404) throw new Error(`I can't see that calendar. Share it with ${this.sa.client_email} first.`);
    if (!res.ok) throw new Error(`Google Calendar said: ${(body as any)?.error?.message ?? res.status}`);
    return body;
  }

  async events(calendarId: string, from: number, to: number): Promise<CalendarEvent[]> {
    const q = new URLSearchParams({
      timeMin: new Date(from).toISOString(),
      timeMax: new Date(to).toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "50",
    });
    const body = await this.call(`/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    return ((body.items ?? []) as any[]).map((e) => ({
      summary: e.summary ?? "(busy)",
      start: Date.parse(e.start?.dateTime ?? e.start?.date),
      end: Date.parse(e.end?.dateTime ?? e.end?.date),
      allDay: !e.start?.dateTime,
      id: typeof e.id === "string" ? e.id : undefined,
      day: e.start?.dateTime ? undefined : (e.start?.date as string | undefined),
    }));
  }

  async addEvent(calendarId: string, ev: { summary: string; description?: string; start: number; end: number }): Promise<string> {
    const body = await this.call(`/calendars/${encodeURIComponent(calendarId)}/events`, {
      method: "POST",
      body: JSON.stringify({
        summary: ev.summary,
        description: ev.description,
        start: { dateTime: new Date(ev.start).toISOString() },
        end: { dateTime: new Date(ev.end).toISOString() },
      }),
    });
    return body.htmlLink as string;
  }
}

/** Calendar events as short lines for prompts and replies. */
export function eventLines(events: (CalendarEvent & { who?: string })[], timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric" });
  const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return events
    .map((e) => `- ${day.format(new Date(e.start))}${e.allDay ? "" : ` ${time.format(new Date(e.start))}`}: ${e.summary}${e.who ? ` (${e.who})` : ""}`)
    .join("\n");
}
