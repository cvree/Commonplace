import { loadConfig } from "./config.js";
import { Store } from "./db.js";
import { Limiter } from "./brain/limiter.js";
import { GeminiBrain } from "./brain/gemini.js";
import { Dodo } from "./bot.js";
import { GoogleCalendar, loadServiceAccount } from "./calendar.js";
import { startConnector } from "./connector.js";
import { backupDatabase } from "./backup.js";
import { explainStartupError } from "./startup.js";
import { localClock } from "./time.js";

const config = loadConfig();
const store = new Store(config.dbPath);
const brain = new GeminiBrain(config, new Limiter(store, config.dailyReserve));
const calendar = config.googleServiceAccountFile ? new GoogleCalendar(loadServiceAccount(config.googleServiceAccountFile)) : null;
const bot = new Dodo(config, store, brain, calendar);

if (calendar) console.log(`Google Calendar on. People share their calendar with ${calendar.robotEmail}.`);
if (config.connector) {
  startConnector(bot, config.connector);
  console.log(`Connector listening on 127.0.0.1:${config.connector.port}`);
}

// Nightly database copy: checked every hour, made once per local day.
if (config.backupDir) {
  const dir = config.backupDir;
  const runBackup = () => {
    try {
      const made = backupDatabase(store.db, dir, localClock(config.timezone).date, config.backupKeep);
      if (made) console.log(`Backed up the database to ${made}`);
    } catch (err) {
      console.error("Backup failed:", err);
    }
  };
  runBackup();
  setInterval(runBackup, 60 * 60_000).unref();
}

// Catch a bad Gemini key or model name now, instead of on the first message.
void brain
  .checkSetup()
  .then((problems) => {
    for (const p of problems) console.error(`⚠️  ${p}`);
  })
  .catch((err) => console.error("Couldn't check the Gemini setup:", err));

process.on("unhandledRejection", (err) => console.error("Unhandled:", err));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log("Shutting down…");
    void bot.client.destroy();
    store.db.close();
    process.exit(0);
  });
}

try {
  await bot.start();
} catch (err) {
  const fix = explainStartupError(err);
  console.error(fix ? `Dodo couldn't start. ${fix}` : "Dodo couldn't start:");
  if (!fix) console.error(err);
  void bot.client.destroy();
  store.db.close();
  process.exit(1);
}
