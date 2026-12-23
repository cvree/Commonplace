// Which version of Dodo is running, what changed since the last one, and how automatic updates are doing.
// The server's update timer (deploy/auto-update.sh) writes .deploy-status.json; Dodo reads it here.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Version {
  /** Short commit id, like "aa99109". */
  sha: string;
  /** The commit's title, without the "(#18)" PR number. */
  title: string;
  /** When that commit was made (unix seconds). */
  at: number;
}

/** What the update timer last saw. Every field is optional so an old or half-written file never breaks /status. */
export interface DeployStatus {
  /** Last time the timer looked for an update (unix seconds). */
  checkedAt?: number;
  /** "ok", or "failed" when the last update attempt was rolled back. */
  result?: "ok" | "failed";
  /** The commit that failed to go live, and why, in plain words. */
  failedSha?: string;
  reason?: string;
  failedAt?: number;
}

function git(dir: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim();
  } catch {
    return null;
  }
}

/** Drop the trailing "(#18)" GitHub adds to squash-merged titles. */
export function cleanTitle(subject: string): string {
  return subject.replace(/\s*\(#\d+\)\s*$/, "").trim();
}

/** The version in a folder's git checkout, or null when it isn't one (or git is missing). */
export function readVersion(dir = process.cwd()): Version | null {
  const out = git(dir, ["log", "-1", "--format=%h%x1f%ct%x1f%s"]);
  if (!out) return null;
  const [sha, at, subject] = out.split("\x1f");
  if (!sha) return null;
  return { sha, title: cleanTitle(subject ?? ""), at: Number(at) || 0 };
}

/** Titles of the changes between two versions, newest first. Empty when the old one is unknown here. */
export function changesSince(from: string, to: string, dir = process.cwd()): string[] {
  const out = git(dir, ["log", "--format=%s", `${from}..${to}`]);
  if (!out) return [];
  return out.split("\n").map(cleanTitle).filter(Boolean);
}

export function readDeployStatus(dir = process.cwd()): DeployStatus | null {
  const file = join(dir, ".deploy-status.json");
  if (!existsSync(file)) return null;
  try {
    const s = JSON.parse(readFileSync(file, "utf8"));
    return s && typeof s === "object" ? (s as DeployStatus) : null;
  } catch {
    return null;
  }
}

/** The lines /status shows about the running version and automatic updates. */
export function versionLines(v: Version | null, s: DeployStatus | null, now = Date.now() / 1000): string[] {
  const lines: string[] = [];
  lines.push(v ? `🏷️ Running \`${v.sha}\`: ${v.title} (from <t:${v.at}:R>)` : "🏷️ Running an unknown version (not a git checkout).");
  if (!s?.checkedAt) {
    lines.push("🔄 Automatic updates: not set up yet. Run `bash deploy/update.sh` on the server once and they switch on.");
  } else if (now - s.checkedAt > 30 * 60) {
    lines.push(`🔄 Automatic updates: last check was <t:${Math.round(s.checkedAt)}:R>, which is late. The update timer may have stopped.`);
  } else {
    lines.push(`🔄 Automatic updates: on. Last checked <t:${Math.round(s.checkedAt)}:R>.`);
  }
  if (s?.result === "failed" && s.failedSha) {
    lines.push(`⚠️ The newest change (\`${s.failedSha}\`) didn't go live: ${s.reason ?? "the update failed"}. I'm still running the version above, and I'll try again when the next change is merged.`);
  }
  return lines;
}

/** What Dodo should DM the server owner after a restart, if anything. Pure so it can be tested. */
export function updateNotice(
  prev: string | null,
  cur: Version | null,
  changes: string[],
  status: DeployStatus | null,
  reportedFailure: string | null,
): { text: string | null; failureKey: string | null } {
  let text: string | null = null;
  if (cur && prev && prev !== cur.sha) {
    const list = (changes.length ? changes : [cur.title]).slice(0, 8);
    const more = changes.length > 8 ? `\n…and ${changes.length - 8} more.` : "";
    text = `🆕 **I just updated myself.** Here's what's new:\n${list.map((t) => `• ${t}`).join("\n")}${more}\n\n\`/status\` shows the version I'm running.`;
  }
  const key = status?.result === "failed" && status.failedSha ? `${status.failedSha}@${status.failedAt ?? 0}` : null;
  if (key && key !== reportedFailure) {
    const line = `⚠️ **An update didn't go live.** The change \`${status!.failedSha}\` ${status!.reason ?? "failed"}, so I put the previous version back and kept running. Nothing was lost. It'll be picked up again with the next fix.`;
    text = text ? `${text}\n\n${line}` : line;
  }
  return { text, failureKey: key ?? reportedFailure };
}
