import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changesSince, cleanTitle, readDeployStatus, readVersion, updateNotice, versionLines } from "../src/version.js";

const v = { sha: "aa99109", title: "Add /macro", at: 1_798_000_000 };

test("titles lose the PR number", () => {
  assert.equal(cleanTitle("Add /macro: a day's food (#18)"), "Add /macro: a day's food");
  assert.equal(cleanTitle("Rename the project"), "Rename the project");
});

test("reads the running version and the changes between two versions from git", () => {
  const dir = mkdtempSync(join(tmpdir(), "dodo-version-"));
  try {
    const g = (...a: string[]) => execFileSync("git", ["-c", "user.email=a@b", "-c", "user.name=a", ...a], { cwd: dir, encoding: "utf8" }).trim();
    g("init", "-q");
    writeFileSync(join(dir, "f"), "1");
    g("add", "f");
    g("commit", "-qm", "First (#1)");
    const first = g("rev-parse", "--short", "HEAD");
    for (const t of ["Second (#2)", "Third (#3)"]) {
      writeFileSync(join(dir, "f"), t);
      g("commit", "-qam", t);
    }
    const cur = readVersion(dir)!;
    assert.equal(cur.title, "Third");
    assert.ok(cur.at > 0);
    assert.deepEqual(changesSince(first, cur.sha, dir), ["Third", "Second"]);
    assert.deepEqual(changesSince("deadbeef", cur.sha, dir), [], "unknown old version: no list, no crash");
    assert.equal(readDeployStatus(dir), null);
    writeFileSync(join(dir, ".deploy-status.json"), "{ half-written");
    assert.equal(readDeployStatus(dir), null, "a broken file is ignored");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(readVersion(tmpdir() + "/does-not-exist"), null);
});

test("/status says whether automatic updates are on, late, or failed", () => {
  const now = 1_800_000_000;
  assert.match(versionLines(v, null, now).join("\n"), /`aa99109`: Add \/macro[\s\S]*not set up yet/);
  assert.match(versionLines(v, { checkedAt: now - 120, result: "ok" }, now)[1], /on\. Last checked/);
  assert.match(versionLines(v, { checkedAt: now - 3600, result: "ok" }, now)[1], /late/);
  const failed = versionLines(v, { checkedAt: now - 60, result: "failed", failedSha: "bbb2222", reason: "didn't build (a code error)" }, now);
  assert.match(failed[2], /`bbb2222`\) didn't go live: didn't build/);
  assert.match(versionLines(null, null, now)[0], /unknown version/);
});

test("after an update the owner hears what's new once, and about a rollback once", () => {
  assert.deepEqual(updateNotice(null, v, [], null, null), { text: null, failureKey: null }, "first start ever: stay quiet");
  assert.equal(updateNotice("aa99109", v, [], null, null).text, null, "same version: quiet");
  const n = updateNotice("1111111", v, ["Add /macro", "Dodo Daily"], null, null);
  assert.match(n.text!, /just updated myself[\s\S]*• Add \/macro\n• Dodo Daily/);
  const many = updateNotice("1111111", v, Array.from({ length: 10 }, (_, i) => `Change ${i}`), null, null);
  assert.match(many.text!, /and 2 more/);

  const status = { result: "failed" as const, failedSha: "bbb2222", reason: "kept crashing on startup", failedAt: 5 };
  const f = updateNotice("aa99109", v, [], status, null);
  assert.match(f.text!, /didn't go live[\s\S]*kept crashing on startup[\s\S]*Nothing was lost/);
  assert.equal(f.failureKey, "bbb2222@5");
  assert.equal(updateNotice("aa99109", v, [], status, f.failureKey).text, null, "already told");
});
