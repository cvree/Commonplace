import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createVerify } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { chartPng, chartSvg, toSeries } from "../src/charts.js";
import { GoogleCalendar, eventLines, signJwt } from "../src/calendar.js";
import { authorized, buildMcpServer, type ConnectorBackend } from "../src/connector.js";
import { describeImages, imageAttachments, imageParts } from "../src/media.js";
import { planFor, type TriageItem } from "../src/triage.js";
import { FakeBrain, addMessage, freshStore } from "./helpers.js";

const base: TriageItem = {
  id: "1", kind: "note", collection: "skin", title: "Skin check", summary: "", tags: [], group: "",
  for_bot: false, remind_at: "", repeat: "", reminder_text: "", event_at: "", event_minutes: 60, metrics: [],
};

test("a logged number gets the 📈 reaction", () => {
  assert.equal(planFor({ ...base, metrics: [{ name: "skin score", value: 6, unit: "/10" }] }).react, "📈");
});

test("future events become calendar offers with the right length", () => {
  const now = Date.parse("2026-12-13T10:00:00-08:00");
  const p = planFor({ ...base, kind: "event", event_at: "2026-12-17T15:00:00-08:00", event_minutes: 30, title: "Dentist" }, now);
  assert.equal(p.event?.title, "Dentist");
  assert.equal(p.event!.end - p.event!.start, 30 * 60_000);
});

test("tracked numbers are stored, filtered by channel, and grouped into chart lines", () => {
  const s = freshStore();
  const day = 86_400_000;
  for (let i = 0; i < 4; i++) {
    const id = addMessage(s, "c-full", `skin ${5 + i}/10`, { at: 1_000_000 + i * day });
    s.saveMetrics(s.message(id)!, [{ name: "skin score", value: 5 + i, unit: "/10" }]);
  }
  const hidden = addMessage(s, "c-other", "skin 1/10", { at: 1_000_000 });
  s.saveMetrics(s.message(hidden)!, [{ name: "skin score", value: 1, unit: "/10" }]);
  const pts = s.metricsSince("g", 0, new Set(["c-full"]));
  assert.equal(pts.length, 4);
  const series = toSeries(pts);
  assert.equal(series.length, 1);
  assert.equal(series[0]!.label, "Sam · skin score (/10)");
  const svg = chartSvg(series, "Last 30 days", "UTC");
  assert.match(svg, /<path d="M/);
  const png = chartPng(series, "Last 30 days", "UTC");
  assert.equal(png.subarray(1, 4).toString(), "PNG");
});

test("calendar: signs a valid token request and reads events", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sa = { client_email: "robot@x.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
  const jwt = signJwt(sa, 1000);
  const [h, c, sig] = jwt.split(".");
  const v = createVerify("RSA-SHA256");
  v.update(`${h}.${c}`);
  assert.ok(v.verify(publicKey, Buffer.from(sig!, "base64url")), "signature checks out");
  assert.equal(JSON.parse(Buffer.from(c!, "base64url").toString()).exp, 4600);

  const calls: string[] = [];
  const fakeFetch = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }));
    return new Response(JSON.stringify({ items: [{ summary: "Dentist", start: { dateTime: "2026-12-17T15:00:00-08:00" }, end: { dateTime: "2026-12-17T16:00:00-08:00" } }] }));
  }) as typeof fetch;
  const cal = new GoogleCalendar(sa, fakeFetch);
  const evs = await cal.events("me@gmail.com", 0, 1);
  assert.equal(evs[0]!.summary, "Dentist");
  assert.match(calls[1]!, /calendars\/me%40gmail\.com\/events/);
  assert.equal(eventLines(evs, "America/Los_Angeles"), "- Thu, Dec 17 3:00 PM: Dentist");
});

test("calendar: a calendar that wasn't shared gives a how-to-fix message", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const sa = { client_email: "robot@x", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() };
  const fakeFetch = (async (url: string) =>
    String(url).includes("oauth2") ? new Response(JSON.stringify({ access_token: "t" })) : new Response("{}", { status: 404 })) as typeof fetch;
  await assert.rejects(new GoogleCalendar(sa, fakeFetch).events("x", 0, 1), /Share it with robot@x/);
});

test("photos: only images are picked, and they're sent to the AI", async () => {
  const atts = JSON.stringify([
    { name: "face.jpg", url: "https://cdn/face.jpg", type: "image/jpeg" },
    { name: "notes.pdf", url: "https://cdn/notes.pdf", type: "application/pdf" },
  ]);
  const imgs = imageAttachments(atts);
  assert.equal(imgs.length, 1);
  const fakeFetch = (async () => new Response(Buffer.from("fakejpeg"), { headers: { "content-type": "image/jpeg" } })) as unknown as typeof fetch;
  const parts = await imageParts(imgs, fakeFetch);
  assert.deepEqual(parts, [{ inlineData: { mimeType: "image/jpeg", data: Buffer.from("fakejpeg").toString("base64") } }]);
  const brain = new FakeBrain(() => "Red bumps on left cheek, fewer than before.");
  const d = await describeImages(brain, imgs, "skin day 3", false, fakeFetch);
  assert.equal(d, "Red bumps on left cheek, fewer than before.");
});

test("connector: the secret path is required", () => {
  assert.equal(authorized("/mcp/abc123", "abc123"), true);
  assert.equal(authorized("/mcp/abc123/", "abc123"), true);
  assert.equal(authorized("/mcp/wrong", "abc123"), false);
  assert.equal(authorized("/mcp/abc1234", "abc123"), false);
  assert.equal(authorized("/", "abc123"), false);
});

test("connector: AI apps can list and call the tools as the owner", async () => {
  const seen: unknown[] = [];
  const backend: ConnectorBackend = {
    connectorSearch: async (o, q) => (seen.push([o, q]), `found ${q}`),
    connectorRecent: async () => "recent",
    connectorReminders: async () => "upcoming",
    connectorSave: async (o, t) => (seen.push([o, t]), "saved"),
    connectorRemind: async () => "ok",
  };
  const server = buildMcpServer(backend, "owner-1");
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(tools, ["add_reminder", "recent_saved", "save_to_discord", "search_saved", "upcoming"]);
  const res = await client.callTool({ name: "search_saved", arguments: { query: "retinol" } });
  assert.deepEqual(res.content, [{ type: "text", text: "found retinol" }]);
  await client.callTool({ name: "save_to_discord", arguments: { title: "Trip plan", content: "Book by Friday" } });
  assert.deepEqual(seen, [["owner-1", "retinol"], ["owner-1", "Trip plan"]]);
  await client.close();
});
