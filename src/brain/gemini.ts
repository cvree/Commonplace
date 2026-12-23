import { GoogleGenAI, ApiError, FileState, MediaResolution } from "@google/genai";
import type { Config, ModelLimits } from "../config.js";
import { VOICE } from "../personality.js";
import type { Brain, GenerateRequest, Tier } from "./brain.js";
import { Limiter, QuotaError } from "./limiter.js";
import { EMBED_DIMS } from "../library.js";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Gemini on Google's free API tier. */
export class GeminiBrain implements Brain {
  private ai: GoogleGenAI;

  constructor(
    private config: Config,
    private limiter: Limiter,
  ) {
    this.ai = new GoogleGenAI({ apiKey: config.geminiKey });
  }

  private limits(tier: Tier): ModelLimits {
    return tier === "smart" ? this.config.smart : this.config.fast;
  }

  remaining(tier: Tier): number {
    return this.limiter.remaining(this.limits(tier));
  }

  async generate(req: GenerateRequest): Promise<string> {
    // "smart" falls back to "fast" when its (small) daily quota is used up.
    let tier = req.tier;
    if (tier === "smart" && this.remaining("smart") <= 0) tier = "fast";
    const limits = this.limits(tier);

    const parts = typeof req.input === "string" ? [{ text: req.input }] : req.input;
    for (let attempt = 0; ; attempt++) {
      await this.limiter.acquire(limits, { background: req.background });
      try {
        const res = await this.ai.models.generateContent({
          model: limits.model,
          contents: [{ role: "user", parts }],
          config: {
            systemInstruction: req.system ? `${VOICE}\n\n${req.system}` : VOICE,
            ...(req.json ? { responseMimeType: "application/json", responseJsonSchema: req.json } : {}),
            ...(req.lowMediaDetail ? { mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW } : {}),
          },
        });
        const text = res.text;
        if (!text) throw new Error("The AI sent back an empty reply");
        return text;
      } catch (err) {
        const status = err instanceof ApiError ? err.status : 0;
        const retryable = status === 429 || status === 500 || status === 503;
        if (!retryable || attempt >= 2) {
          if (status === 429) throw new QuotaError(`Google says slow down (${limits.model})`);
          throw err;
        }
        await sleep(5_000 * (attempt + 1) ** 2);
      }
    }
  }

  /**
   * Check that the key works and both model names exist, without using any daily quota.
   * Returns a plain-English problem per bad setting (empty when all is well).
   */
  async checkSetup(): Promise<string[]> {
    const problems: string[] = [];
    const settings = [
      ["GEMINI_FAST_MODEL", this.config.fast.model],
      ["GEMINI_SMART_MODEL", this.config.smart.model],
      ...(this.config.embed ? ([["GEMINI_EMBED_MODEL", this.config.embed.model]] as const) : []),
    ] as const;
    for (const [name, model] of settings) {
      try {
        await this.ai.models.get({ model });
      } catch (err) {
        const status = err instanceof ApiError ? err.status : 0;
        if (status === 400 || status === 401 || status === 403) {
          problems.push("Google rejected GEMINI_API_KEY. Make a new key at https://aistudio.google.com/apikey and put it in .env.");
          break;
        }
        if (status === 404) {
          problems.push(
            `${name}=${model} isn't a Gemini model your key can use. Pick one from https://ai.google.dev/gemini-api/docs/models and update .env.`,
          );
        } else {
          problems.push(`Couldn't check ${name} (${model}): ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    return problems;
  }

  async embed(texts: string[], task: "document" | "query"): Promise<number[][]> {
    const limits = this.config.embed ?? { model: "gemini-embedding-001", perMinute: 30, perDay: 900 };
    await this.limiter.acquire(limits, { background: task === "document" });
    try {
      const res = await this.ai.models.embedContent({
        model: limits.model,
        contents: texts.slice(0, 100),
        config: { taskType: task === "query" ? "RETRIEVAL_QUERY" : "RETRIEVAL_DOCUMENT", outputDimensionality: EMBED_DIMS },
      });
      const out = (res.embeddings ?? []).map((e) => e.values ?? []);
      if (out.length !== Math.min(texts.length, 100) || out.some((v) => !v.length)) throw new Error("The AI sent back no search vectors");
      return out;
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) throw new QuotaError(`Google says slow down (${limits.model})`);
      throw err;
    }
  }

  async uploadFile(path: string, mimeType: string): Promise<{ fileUri: string; mimeType: string }> {
    let file = await this.ai.files.upload({ file: path, config: { mimeType } });
    // Videos need a moment to process before they can be used.
    for (let i = 0; i < 30 && file.state === FileState.PROCESSING; i++) {
      await sleep(2_000);
      file = await this.ai.files.get({ name: file.name! });
    }
    if (file.state !== FileState.ACTIVE || !file.uri) throw new Error("Google couldn't process that video");
    return { fileUri: file.uri, mimeType: file.mimeType ?? mimeType };
  }
}
