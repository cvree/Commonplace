import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ApplicationCommandOptionType as T } from "discord.js";
import { commandData } from "../src/commands.js";
import { AI_ACTIONS, PANEL, addressedText, callFromAi, classifyIntent, describeCall, durationIn, legacyName, looksLikeCommand, matchIntent, permissionFor, type CommandCall } from "../src/intents.js";
import { NeedsTap, messageCommand, optionsFor } from "../src/surface.js";
import { FakeBrain } from "./helpers.js";

type Opt = { name: string; type: number; required?: boolean; choices?: { value: unknown }[]; options?: Opt[] };
const cmds = commandData as unknown as { name: string; description: string; options?: Opt[] }[];
const INTERNAL = new Set(["help", "export"]); // reachable from buttons and words, not typed

/** Fails unless the call is one a person could have typed. */
function assertTypable(call: CommandCall): void {
  if (INTERNAL.has(call.command)) return;
  const cmd = cmds.find((c) => c.name === call.command);
  assert.ok(cmd, `no /${call.command}`);
  let opts: Opt[] = cmd.options ?? [];
  if (call.group) {
    const g = opts.find((o) => o.name === call.group && o.type === T.SubcommandGroup);
    assert.ok(g, `no group ${call.group} in /${call.command}`);
    opts = g.options ?? [];
  }
  if (call.sub) {
    const s = opts.find((o) => o.name === call.sub && o.type === T.Subcommand);
    assert.ok(s, `no ${call.sub} in ${describeCall(call)}`);
    opts = s.options ?? [];
  } else {
    assert.ok(!opts.some((o) => o.type === T.Subcommand || o.type === T.SubcommandGroup), `${describeCall(call)} needs a subcommand`);
  }
  for (const [k, v] of Object.entries(call.options ?? {})) {
    const o = opts.find((x) => x.name === k);
    assert.ok(o, `${describeCall(call)}: no option ${k}`);
    const want = typeof v === "boolean" ? T.Boolean : typeof v === "number" ? T.Integer : T.String;
    assert.equal(o.type, want, `${describeCall(call)}: ${k} has the wrong type`);
    if (o.choices) assert.ok(o.choices.some((c) => c.value === v), `${describeCall(call)}: ${v} isn't a choice for ${k}`);
  }
  for (const o of opts.filter((x) => x.required)) assert.ok(call.options && o.name in call.options, `${describeCall(call)}: missing ${o.name}`);
}

test("14 commands, none over Discord's limits", () => {
  assert.equal(cmds.length, 14);
  assert.equal(new Set(cmds.map((c) => c.name)).size, 14);
  const walk = (opts: Opt[] = [], where: string) => {
    assert.ok(opts.length <= 25, `${where} has more than 25 options`);
    for (const o of opts) walk(o.options, `${where} ${o.name}`);
  };
  for (const c of cmds) {
    assert.ok(c.description.length <= 100, c.name);
    walk(c.options, c.name);
  }
});

test("every subcommand lands on a handler the bot has", () => {
  const bot = readFileSync(new URL("../src/bot.ts", import.meta.url), "utf8");
  const handled = new Set([...bot.matchAll(/case "([a-z]+)":/g)].map((m) => m[1]));
  for (const c of cmds) {
    const subs = (c.options ?? []).flatMap((o) =>
      o.type === T.SubcommandGroup ? (o.options ?? []).map((s) => ({ group: o.name, sub: s.name })) : o.type === T.Subcommand ? [{ group: undefined, sub: o.name }] : [],
    );
    for (const s of subs.length ? subs : [{ group: undefined, sub: undefined }]) {
      const name = legacyName({ command: c.name, ...s });
      assert.ok(handled.has(name), `/${c.name} ${s.group ?? ""} ${s.sub ?? ""} → ${name} has no handler`);
    }
  }
  assert.equal(legacyName({ command: "guide", hasQuestion: true }), "help");
  assert.equal(legacyName({ command: "server", group: "tidy", sub: "pin" }), "tidy");
  assert.equal(legacyName({ command: "printout", sub: "edition" }), "paper");
  assert.equal(legacyName({ command: "checkin", group: "life", sub: "on" }), "life");
});

test("server changes need the same permission they always did, even from plain words", () => {
  assert.equal(permissionFor("tidy"), "ManageChannels");
  assert.equal(permissionFor("setup"), "ManageChannels");
  assert.equal(permissionFor("roles"), "ManageRoles");
  assert.equal(permissionFor("printout"), null);
  for (const c of cmds.find((c) => c.name === "server")!.options!) {
    assert.ok(permissionFor(legacyName({ command: "server", ...(c.type === T.SubcommandGroup ? { group: c.name } : { sub: c.name }) })), c.name);
  }
});

const SAYS: [string, CommandCall][] = [
  ["print my paper", { command: "printout", sub: "now" }],
  ["Dodo, print yesterday's paper please", { command: "printout", sub: "now", options: { day: "yesterday" } }],
  ["printout", { command: "printout", sub: "now" }],
  ["send me my paper every morning", { command: "printout", sub: "schedule", options: { every_day: "morning" } }],
  ["stop the daily paper", { command: "printout", sub: "schedule", options: { every_day: "off" } }],
  ["preview my paper", { command: "printout", sub: "preview" }],
  ["switch my paper to the classic one sheet", { command: "printout", sub: "edition", options: { style: "classic" } }],
  ["what did I eat yesterday?", { command: "macro", options: { day: "yesterday" } }],
  ["what did i eat on 12.19", { command: "macro", options: { day: "12.19" } }],
  ["how much protein did I have today", { command: "macro", options: { day: "today" } }],
  ["macros", { command: "macro" }],
  ["turn on screen time", { command: "screentime", sub: "on" }],
  ["stop screen time reminders", { command: "screentime", sub: "off" }],
  ["my screen time this week", { command: "screentime", sub: "week", options: { days: 7 } }],
  ["screen time last 30 days", { command: "screentime", sub: "week", options: { days: 30 } }],
  ["set my screen time goal to 2h 30m", { command: "screentime", sub: "goal", options: { hours: 2, minutes: 30 } }],
  ["how do I send the screen time screenshot", { command: "screentime", sub: "guide" }],
  ["start tracking my games", { command: "games", sub: "on" }],
  ["screen time guide", { command: "screentime", sub: "guide" }],
  ["how long did I play this week", { command: "games", sub: "week", options: { days: 7 } }],
  ["my game time today", { command: "games", sub: "week", options: { days: 1 } }],
  ["game limit 90 minutes", { command: "games", sub: "limit", options: { minutes: 90 } }],
  ["log weight 178.6 at 7:10am", { command: "checkin", sub: "log", options: { what: "weight", value: "178.6", time: "7:10am" } }],
  ["log sleep 7.5", { command: "checkin", sub: "log", options: { what: "sleep", value: "7.5" } }],
  ["log gym done", { command: "checkin", sub: "log", options: { what: "workout", value: "done" } }],
  ["start a water check-in", { command: "checkin", sub: "on", options: { what: "water" } }],
  ["stop the mood check-in", { command: "checkin", sub: "off", options: { what: "mood" } }],
  ["ask my weight check-in at 7:30am", { command: "checkin", sub: "time", options: { what: "weight", at: "7:30am" } }],
  ["my check-ins", { command: "checkin", sub: "list" }],
  ["make my own check-in", { command: "checkin", sub: "new" }],
  ["chart my weight", { command: "checkin", sub: "history", options: { what: "weight", days: 30 } }],
  ["show my sleep history", { command: "checkin", sub: "history", options: { what: "sleep", days: 30 } }],
  ["chart my skin score", { command: "checkin", sub: "chart", options: { days: 30 } }],
  ["my life systems", { command: "checkin", group: "life", sub: "board" }],
  ["what did I do yesterday", { command: "timeline", options: { day: "yesterday" } }],
  ["show me my day", { command: "timeline" }],
  ["how was my week", { command: "recap", sub: "now" }],
  ["upcoming birthdays", { command: "birthdays", sub: "list" }],
  ["what's on my calendar this week", { command: "calendar", sub: "week" }],
  ["tidy up the server", { command: "server", group: "tidy", sub: "now" }],
  ["organize the server", { command: "server", sub: "plan" }],
  ["refresh the welcome channel", { command: "server", sub: "welcome" }],
  ["show me around", { command: "guide" }],
  ["walk me through birthdays", { command: "guide", options: { step: "birthdays" } }],
  ["what can you do?", { command: "dodo" }],
  ["status", { command: "status" }],
  ["export everything", { command: "export" }],
  ["my instagram saves", { command: "saves" }],
  ["search my saves for pasta reel", { command: "saves", options: { find: "pasta reel" } }],
];

test("plain words become the command a person would have typed", () => {
  for (const [say, want] of SAYS) {
    const got = matchIntent(say, { checkins: ["weight", "sleep", "water", "mood", "skin care"] });
    assert.deepEqual(got, want, say);
    assertTypable(got!);
  }
});

test("how-to questions go to help with the person's own words", () => {
  const got = matchIntent("How do I fix a wrong filing?");
  assert.deepEqual(got, { command: "guide", options: { question: "How do I fix a wrong filing?" } });
  assert.equal(legacyName({ ...got!, hasQuestion: true }), "help");
});

test("notes, questions about saves and reminders are left alone", () => {
  for (const say of [
    "what was that serum I saved?",
    "find the video I saved about macros",
    "remind me to call mom at 5",
    "Mom's birthday is March 3",
    "skin 6/10 today",
    "had a great day at the beach",
    "lol",
    "ok",
    "the paper towels are out",
    "182.4 at 7am",
    "delete my screen time",
    "forget my game time",
    "undo the tidy",
  ]) {
    assert.equal(matchIntent(say), null, say);
  }
  assert.equal(matchIntent("log zorbles 4"), null, "unknown check-ins aren't guessed");
});

test("Dodo's name in front means the words are for it", () => {
  assert.deepEqual(addressedText("dodo, print my paper"), { text: "print my paper", addressed: true });
  assert.deepEqual(addressedText("<@123> hey dodo turn on screen time"), { text: "turn on screen time", addressed: true });
  assert.equal(addressedText("the dodo bird is extinct").addressed, false);
});

test("durations read the ways people write them", () => {
  assert.deepEqual(durationIn("3h"), { hours: 3, minutes: 0 });
  assert.deepEqual(durationIn("1.5 hours"), { hours: 1, minutes: 30 });
  assert.deepEqual(durationIn("90 minutes"), { hours: 1, minutes: 30 });
  assert.deepEqual(durationIn("2 hours 15 min"), { hours: 2, minutes: 15 });
});

test("the AI is only asked when words sound like an order, and can't pick anything that deletes", async () => {
  assert.equal(looksLikeCommand("show my stuff from the gym"), true);
  assert.equal(looksLikeCommand("what was that serum I saved"), false);
  assert.equal(looksLikeCommand("had a nice walk"), false);
  assert.ok(!Object.keys(AI_ACTIONS).some((k) => /forget|delete|undo|remove/.test(k)));
  for (const [k, a] of Object.entries(AI_ACTIONS)) {
    const call = a.call({ action: k, day: "yesterday", when: "morning", what: "weight", value: "180", time: "7am", days: 10, minutes: 120 });
    if (call) assertTypable(call);
  }
  const brain = new FakeBrain(() => JSON.stringify({ action: "checkin_on", day: "", when: "", what: "Water", value: "", time: "", days: 0, minutes: 0 }));
  assert.deepEqual(await classifyIntent(brain, "begin asking me about water daily"), { command: "checkin", sub: "on", options: { what: "water" } });
  assert.equal(callFromAi({ action: "none" }), null);
  assert.equal(callFromAi({ action: "made_up" }), null);
  assert.deepEqual(callFromAi({ action: "food", day: "next tuesday" }), { command: "macro" }, "odd days are dropped, not passed on");
});

test("every /dodo button runs a real command", () => {
  assert.ok(PANEL.length <= 25);
  assert.equal(new Set(PANEL.map((p) => p.key)).size, PANEL.length);
  for (const p of PANEL) {
    assertTypable(p.call);
    assert.ok(`dd:p:${p.key}:123456789012345678`.length <= 100);
    if (p.admin) assert.ok(permissionFor(legacyName(p.call)), `${p.key} is admin-only, so its command should need a permission`);
  }
});

const fakeGuild = { id: "g", client: {}, channels: { cache: new Map([["42", { id: "42", type: 0 }]]) } } as never;

test("a call reads back exactly like Discord's own options", () => {
  const o = optionsFor({ command: "server", group: "tidy", sub: "pin", options: { channel: "<#42>" } }, fakeGuild);
  assert.equal(o.getSubcommandGroup(false), "tidy");
  assert.equal(o.getSubcommand(), "pin");
  assert.equal((o.getChannel("channel") as { id: string }).id, "42");
  const p = optionsFor({ command: "checkin", sub: "log", options: { what: "weight", value: "180" } }, fakeGuild);
  assert.equal(p.getString("what", true), "weight");
  assert.equal(p.getString("time"), null);
  const g = optionsFor({ command: "games", sub: "week", options: { days: 7 } }, fakeGuild);
  assert.equal(g.getInteger("days"), 7);
  assert.equal(optionsFor({ command: "timeline" }, fakeGuild).getSubcommand(false), null);
});

test("words in a DM get the answer as a reply, and a form asks for a tap", async () => {
  const sent: unknown[] = [];
  const edits: unknown[] = [];
  const reply = { edit: async (o: unknown) => (edits.push(o), reply), delete: async () => {} };
  const m = {
    id: "m1",
    author: { id: "u1" },
    channelId: "dm",
    channel: { sendTyping: async () => {}, send: async (o: unknown) => (sent.push(o), reply) },
    client: {},
    createdTimestamp: 0,
    reply: async (o: unknown) => (sent.push(o), reply),
  } as never;
  const member = { permissions: { has: () => false } } as never;
  const i = messageCommand(m, fakeGuild, member, "printout", optionsFor({ command: "printout", sub: "now" }, fakeGuild));
  assert.equal(i.commandName, "printout");
  assert.equal(i.guild, fakeGuild);
  await i.deferReply({ ephemeral: true });
  assert.equal(i.deferred, true);
  await i.editReply({ content: "here", files: [] });
  await i.editReply("done");
  assert.equal(sent.length, 1);
  assert.equal(edits.length, 1);
  assert.ok(!("ephemeral" in (sent[0] as object)), "ephemeral is dropped: a DM is already private");
  await assert.rejects(() => i.showModal({} as never), NeedsTap);
});
