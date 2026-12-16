// Turn the errors people hit while setting up into plain instructions.

/** A plain-English fix for a startup error, or null when we don't recognize it. */
/**
 * Discord refused the login because a privileged intent is switched off in the Developer Portal.
 * Older discord.js tags this with a code; newer versions (via @discordjs/ws) throw a plain
 * Error("Used disallowed intents"), so check the message too.
 */
export function isDisallowedIntents(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null;
  return e?.code === "DisallowedIntents" || e?.code === 4014 || (typeof e?.message === "string" && /disallowed intents/i.test(e.message));
}

export function explainStartupError(err: unknown): string | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === "TokenInvalid") {
    return (
      "Discord says the bot token is wrong. In the Discord Developer Portal, open your app → Bot → Reset Token, " +
      "copy the new token into DISCORD_TOKEN in .env, then restart."
    );
  }
  if (isDisallowedIntents(err)) {
    return (
      "Discord blocked the login because two switches are off. In the Discord Developer Portal, open your app → Bot → " +
      "Privileged Gateway Intents, turn on both Server Members Intent and Message Content Intent, click Save Changes, then restart."
    );
  }
  if (code === "ENOTFOUND" || code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "EAI_AGAIN") {
    return "Couldn't reach Discord. Check the server's internet connection; it will keep retrying.";
  }
  return null;
}
