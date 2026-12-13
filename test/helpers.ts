import type { Brain, GenerateRequest } from "../src/brain/brain.js";
import { Store } from "../src/db.js";

/** A fake AI that records what it was sent and replies with whatever the test supplies. */
export class FakeBrain implements Brain {
  calls: GenerateRequest[] = [];
  constructor(private reply: (req: GenerateRequest) => string) {}
  async generate(req: GenerateRequest): Promise<string> {
    this.calls.push(req);
    return this.reply(req);
  }
  async uploadFile(): Promise<{ fileUri: string; mimeType: string }> {
    return { fileUri: "files/fake", mimeType: "video/mp4" };
  }
  remaining(): number {
    return 100;
  }
  /** Everything ever sent to the AI, as one string. */
  sentText(): string {
    return this.calls
      .map((c) => (typeof c.input === "string" ? c.input : c.input.map((p) => ("text" in p ? p.text : p.fileData.fileUri)).join("\n")))
      .join("\n");
  }
}

let n = 1000;
export function addMessage(store: Store, channel: string, content: string, extra: Partial<{ author: string; at: number; guild: string }> = {}): string {
  const id = String(n++);
  store.saveMessage({
    id,
    guild_id: extra.guild ?? "g",
    channel_id: channel,
    author_id: "u1",
    author_name: extra.author ?? "Sam",
    content,
    attachments: "[]",
    created_at: extra.at ?? Date.now(),
    reply_to: null,
  });
  return id;
}

export function freshStore(): Store {
  const s = new Store(":memory:");
  s.upsertChannel("c-full", "g", "inbox", "full");
  s.upsertChannel("c-save", "g", "journal", "save");
  s.upsertChannel("c-off", "g", "secret-stuff", "full");
  s.setChannelMode("c-off", "off");
  return s;
}
