import { GoogleGenAI, ApiError, FileState, MediaResolution } from "@google/genai";
import type { Config, ModelLimits } from "../config.js";
import { VOICE } from "../personality.js";
import type { Brain, GenerateRequest, Tier } from "./brain.js";
import { Limiter, QuotaError } from "./limiter.js";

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
