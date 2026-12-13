import type { Store } from "../db.js";
import type { ModelLimits } from "../config.js";

export class QuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuotaError";
  }
}

/** Google's free quota resets at midnight Pacific time, so count days there. */
export function quotaDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Keeps us inside the free tier: a per-minute pace and a per-day cap per model.
 * Background work (filing old history) stops early so live requests always have room.
 */
export class Limiter {
  private recent = new Map<string, number[]>();

  constructor(
    private store: Store,
    private reserve: number,
    private now: () => number = Date.now,
    private wait: (ms: number) => Promise<void> = sleep,
  ) {}

  remaining(limits: ModelLimits): number {
    return Math.max(0, limits.perDay - this.store.usage(quotaDay(new Date(this.now())), limits.model));
  }

  async acquire(limits: ModelLimits, opts: { background?: boolean } = {}): Promise<void> {
    const left = this.remaining(limits);
    if (left <= 0) throw new QuotaError(`Daily limit reached for ${limits.model}`);
    if (opts.background && left <= this.reserve) {
      throw new QuotaError(`Saving the last ${this.reserve} requests today for live use`);
    }
    // Per-minute pacing: wait until fewer than perMinute calls happened in the last 60s.
    for (;;) {
      const t = this.now();
      const window = (this.recent.get(limits.model) ?? []).filter((x) => t - x < 60_000);
      this.recent.set(limits.model, window);
      if (window.length < limits.perMinute) {
        window.push(t);
        this.store.addUsage(quotaDay(new Date(t)), limits.model);
        return;
      }
      await this.wait(60_000 - (t - window[0]!) + 50);
    }
  }
}
