import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";

// Nightly copies of the database, so one bad disk or bad update doesn't lose everything.

const NAME = /^dodo-(\d{4}-\d{2}-\d{2})\.db$/;

/** Path of the backup for a given local date (YYYY-MM-DD). */
export function backupPath(dir: string, date: string): string {
  return join(dir, `dodo-${date}.db`);
}

/**
 * Make today's backup if it doesn't exist yet, then keep only the newest `keep` copies.
 * Returns the path written, or null when today's copy was already there.
 */
export function backupDatabase(db: DatabaseSync, dir: string, date: string, keep: number): string | null {
  mkdirSync(dir, { recursive: true });
  const target = backupPath(dir, date);
  if (existsSync(target)) return null;

  // VACUUM INTO makes a consistent, compact copy while the bot keeps running.
  // Write to a temp name first so a half-written file never looks like a good backup.
  const temp = `${target}.partial`;
  rmSync(temp, { force: true });
  db.prepare("VACUUM INTO ?").run(temp);
  renameSync(temp, target);

  const copies = readdirSync(dir)
    .filter((f) => NAME.test(f))
    .sort()
    .reverse();
  for (const old of copies.slice(Math.max(keep, 1))) rmSync(join(dir, old), { force: true });
  return target;
}
