import { createServer, type IncomingMessage, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { COLLECTIONS } from "./collections.js";

/**
 * A "connector" lets an AI app you already pay for (the Gemini app, Claude) read and add to Commonplace.
 * It speaks MCP, the standard plug for AI apps. It acts as one person (the owner) and sees only what
 * they can see in Discord, minus save-only channels.
 */
export interface ConnectorBackend {
  connectorSearch(ownerId: string, query: string): Promise<string>;
  connectorRecent(ownerId: string, collection: string | null, days: number): Promise<string>;
  connectorReminders(ownerId: string): Promise<string>;
  connectorSave(ownerId: string, title: string, content: string, channel: string | null): Promise<string>;
  connectorRemind(ownerId: string, text: string, whenIso: string, repeat: string | null): Promise<string>;
}

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

export function buildMcpServer(backend: ConnectorBackend, ownerId: string): McpServer {
  const server = new McpServer({ name: "commonplace", version: "1.0.0" });

  server.registerTool(
    "search_saved",
    {
      title: "Search my saved stuff",
      description: "Search everything saved in the Commonplace Discord server (quotes, videos, gift ideas, skin and health notes, plans, projects). Returns matches with links to the original messages.",
      inputSchema: { query: z.string().describe("Words to look for") },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => text(await backend.connectorSearch(ownerId, query)),
  );

  server.registerTool(
    "recent_saved",
    {
      title: "What did I save lately?",
      description: "List recently saved items, optionally from one bucket.",
      inputSchema: {
        collection: z.enum(COLLECTIONS.map((c) => c.key) as [string, ...string[]]).optional().describe("Only this bucket"),
        days: z.number().int().min(1).max(365).optional().describe("How far back (default 7)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ collection, days }) => text(await backend.connectorRecent(ownerId, collection ?? null, days ?? 7)),
  );

  server.registerTool(
    "upcoming",
    {
      title: "What's coming up?",
      description: "Upcoming reminders and Google Calendar events.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => text(await backend.connectorReminders(ownerId)),
  );

  server.registerTool(
    "save_to_discord",
    {
      title: "Save to my Discord",
      description:
        "Save something to the Commonplace Discord server, where it gets sorted automatically. Use when the user says things like 'log this', 'save this conversation', 'add this to my notes'. Write a plain, jargon-free summary: key points and decisions, no filler.",
      inputSchema: {
        title: z.string().describe("Short plain title"),
        content: z.string().describe("The summary or note to save"),
        channel: z.string().optional().describe("Channel name to post in (default: inbox)"),
      },
    },
    async ({ title, content, channel }) => text(await backend.connectorSave(ownerId, title, content, channel ?? null)),
  );

  server.registerTool(
    "add_reminder",
    {
      title: "Remind me",
      description: "Set a reminder that pings the user in Discord.",
      inputSchema: {
        text: z.string().describe("What to remind about"),
        when: z.string().describe("ISO 8601 date-time with time zone offset"),
        repeat: z.enum(["daily", "weekdays", "weekly", "monthly"]).optional(),
      },
    },
    async ({ text: t, when, repeat }) => text(await backend.connectorRemind(ownerId, t, when, repeat ?? null)),
  );

  return server;
}

/** True if the request path carries the secret, e.g. /mcp/<secret>. Constant-time compare. */
export function authorized(url: string | undefined, secret: string): boolean {
  const m = (url ?? "").split("?")[0]!.match(/^\/mcp\/([^/]+)\/?$/);
  if (!m) return false;
  const a = Buffer.from(m[1]!);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 1_000_000) throw new Error("Request too large");
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : undefined;
}

/** Start the connector on localhost. A web server in front (Caddy) adds HTTPS. */
export function startConnector(backend: ConnectorBackend, opts: { port: number; secret: string; ownerId: string }): Server {
  const http = createServer(async (req, res) => {
    if (req.url === "/health") return void res.writeHead(200).end("ok");
    if (!authorized(req.url, opts.secret)) return void res.writeHead(404).end();
    try {
      const body = req.method === "POST" ? await readJson(req) : undefined;
      // Stateless: a fresh server per request keeps things simple and safe.
      const server = buildMcpServer(backend, opts.ownerId);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (err) {
      console.error("connector error:", err);
      if (!res.headersSent) res.writeHead(500).end();
    }
  });
  http.listen(opts.port, "127.0.0.1");
  return http;
}
