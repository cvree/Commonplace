// The AI behind the bot. Swappable: anything that implements Brain works.

export type Tier = "fast" | "smart";

export type Part =
  | { text: string }
  | { fileData: { fileUri: string; mimeType?: string } }
  | { inlineData: { mimeType: string; data: string } }; // base64, e.g. a photo

export interface GenerateRequest {
  tier: Tier;
  /** Extra instructions added after the bot's voice rules. */
  system?: string;
  /** Text and/or media parts. A plain string is shorthand for one text part. */
  input: string | Part[];
  /** JSON schema: when set, the reply is guaranteed JSON matching it. */
  json?: Record<string, unknown>;
  /** Background work gives up early to save quota for live requests. */
  background?: boolean;
  /** Ask for a cheaper look at video (fewer frames). */
  lowMediaDetail?: boolean;
}

export interface Brain {
  generate(req: GenerateRequest): Promise<string>;
  /** Upload a local file (e.g. a reel) so it can be passed as a fileData part. */
  uploadFile(path: string, mimeType: string): Promise<{ fileUri: string; mimeType: string }>;
  /** Requests left today for a tier. */
  remaining(tier: Tier): number;
  /**
   * Meaning vectors for up to 100 texts (search by meaning). "query" is a search, "document" is a thing being searched.
   * Optional: without it, search falls back to words.
   */
  embed?(texts: string[], task: "document" | "query"): Promise<number[][]>;
}

/** Parse JSON from a model reply, tolerating stray code fences. */
export function parseJson<T>(text: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "");
  return JSON.parse(cleaned) as T;
}
