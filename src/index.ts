import { loadConfig } from "./config.js";
import { Store } from "./db.js";
import { Limiter } from "./brain/limiter.js";
import { GeminiBrain } from "./brain/gemini.js";
import { Commonplace } from "./bot.js";
import { GoogleCalendar, loadServiceAccount } from "./calendar.js";
import { startConnector } from "./connector.js";

const config = loadConfig();
const store = new Store(config.dbPath);
const brain = new GeminiBrain(config, new Limiter(store, config.dailyReserve));
const calendar = config.googleServiceAccountFile ? new GoogleCalendar(loadServiceAccount(config.googleServiceAccountFile)) : null;
const bot = new Commonplace(config, store, brain, calendar);

if (calendar) console.log(`Google Calendar on. People share their calendar with ${calendar.robotEmail}.`);
if (config.connector) {
  startConnector(bot, config.connector);
  console.log(`Connector listening on 127.0.0.1:${config.connector.port}`);
}

process.on("unhandledRejection", (err) => console.error("Unhandled:", err));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log("Shutting down…");
    void bot.client.destroy();
    store.db.close();
    process.exit(0);
  });
}

await bot.start();
