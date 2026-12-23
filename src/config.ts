// All settings come from environment variables (see .env.example).

import { dirname, join } from "node:path";

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Missing setting ${name}. Add it to your .env file (see .env.example).`);
  }
  return value;
}

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  if (Number.isNaN(n)) throw new Error(`${name} should be a number, got "${raw}"`);
  return n;
}

export interface ModelLimits {
  model: string;
  perMinute: number;
  perDay: number;
}

export interface Config {
  discordToken: string;
  geminiKey: string;
  fast: ModelLimits;
  smart: ModelLimits;
  /** Meaning vectors for searching saves. Cheap: up to 100 saves per request. */
  embed?: ModelLimits;
  timezone: string;
  dbPath: string;
  /** Folder for nightly database copies (null = no backups). */
  backupDir: string | null;
  /** How many nightly copies to keep. */
  backupKeep: number;
  /** Requests per day kept free for live questions; history filing only uses what's left. */
  dailyReserve: number;
  reviewDay: number; // 0 = Sunday
  reviewHour: number;
  /** Hours (24h) for the morning and evening life-system check-ins. */
  morningHour: number;
  eveningHour: number;
  /** Days without a message before the gardener calls a channel quiet. */
  quietDays: number;
  ytDlpPath: string | null;
  ytDlpCookies: string | null;
  /** Google service account key file, for Google Calendar. */
  googleServiceAccountFile: string | null;
  /** Connector for the Gemini app / Claude (off unless a secret is set). */
  connector: { port: number; secret: string; ownerId: string } | null;
  /** Fitbit / Pixel Watch sync through the Google Health API (off unless both are set; see docs/fitbit.md). */
  fitbit: { clientId: string; clientSecret: string } | null;
  /** Dodo Daily (the four-page paper): place line, coarse forecast location, public event feeds. */
  paper: { place: string; lat: number; lon: number; eventFeeds: string[]; clubIdeas: boolean };
}

function backupDir(): string | null {
  const set = process.env.BACKUP_DIR;
  if (set === "off") return null;
  if (set) return set;
  const db = process.env.DB_PATH || "data/dodo.db";
  if (db === ":memory:") return null;
  return join(dirname(db), "backups");
}

export function loadConfig(): Config {
  return {
    discordToken: env("DISCORD_TOKEN"),
    geminiKey: env("GEMINI_API_KEY"),
    fast: {
      model: env("GEMINI_FAST_MODEL", "gemini-3.5-flash-lite"),
      perMinute: num("GEMINI_FAST_PER_MINUTE", 15),
      perDay: num("GEMINI_FAST_PER_DAY", 500),
    },
    smart: {
      model: env("GEMINI_SMART_MODEL", "gemini-3.8-flash"),
      perMinute: num("GEMINI_SMART_PER_MINUTE", 5),
      perDay: num("GEMINI_SMART_PER_DAY", 20),
    },
    embed: {
      model: env("GEMINI_EMBED_MODEL", "gemini-embedding-001"),
      perMinute: num("GEMINI_EMBED_PER_MINUTE", 30),
      perDay: num("GEMINI_EMBED_PER_DAY", 900),
    },
    timezone: env("TIMEZONE", "America/Los_Angeles"),
    dbPath: env("DB_PATH", "data/dodo.db"),
    backupDir: backupDir(),
    backupKeep: num("BACKUP_KEEP", 7),
    dailyReserve: num("DAILY_RESERVE", 150),
    reviewDay: num("REVIEW_DAY", 0),
    reviewHour: num("REVIEW_HOUR", 18),
    morningHour: num("MORNING_HOUR", 8),
    eveningHour: num("EVENING_HOUR", 21),
    quietDays: num("QUIET_DAYS", 60),
    ytDlpPath: process.env.YT_DLP_PATH || null,
    ytDlpCookies: process.env.YT_DLP_COOKIES || null,
    googleServiceAccountFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE || null,
    connector: process.env.CONNECTOR_SECRET
      ? {
          port: num("CONNECTOR_PORT", 8787),
          secret: env("CONNECTOR_SECRET"),
          ownerId: env("CONNECTOR_OWNER_DISCORD_ID"),
        }
      : null,
    fitbit:
      process.env.GOOGLE_HEALTH_CLIENT_ID && process.env.GOOGLE_HEALTH_CLIENT_SECRET
        ? { clientId: process.env.GOOGLE_HEALTH_CLIENT_ID, clientSecret: process.env.GOOGLE_HEALTH_CLIENT_SECRET }
        : null,
    paper: {
      place: env("PAPER_PLACE", "Thousand Oaks, California"),
      // Rounded to ~1 km: enough for a forecast, not an address.
      lat: Math.round(Number(env("PAPER_LAT", "34.17")) * 100) / 100,
      lon: Math.round(Number(env("PAPER_LON", "-118.84")) * 100) / 100,
      eventFeeds: (process.env.PAPER_EVENT_FEEDS ?? "").split(/[\s,]+/).filter((u) => /^https:\/\//.test(u)),
      clubIdeas: process.env.PAPER_CLUB_IDEAS !== "off",
    },
  };
}
