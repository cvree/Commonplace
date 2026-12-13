import { loadConfig } from "./config.js";
import { Store } from "./db.js";
import { Limiter } from "./brain/limiter.js";
import { GeminiBrain } from "./brain/gemini.js";
import { Commonplace } from "./bot.js";

const config = loadConfig();
const store = new Store(config.dbPath);
const brain = new GeminiBrain(config, new Limiter(store, config.dailyReserve));
const bot = new Commonplace(config, store, brain);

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
