import type { Brain, Part } from "./brain/brain.js";

export interface Attachment {
  name: string;
  url: string;
  type: string | null;
}

const MAX_BYTES = 8 * 1024 * 1024;

export function imageAttachments(json: string): Attachment[] {
  const all = JSON.parse(json) as Attachment[];
  return all.filter((a) => (a.type ?? "").startsWith("image/") || /\.(png|jpe?g|webp|heic|gif)$/i.test(a.name)).slice(0, 3);
}

/** Download images and turn them into parts the AI can look at. Skips anything too big or unreachable. */
export async function imageParts(images: Attachment[], fetchFn: typeof fetch = fetch): Promise<Part[]> {
  const parts: Part[] = [];
  for (const img of images) {
    try {
      const res = await fetchFn(img.url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) continue;
      const mimeType = res.headers.get("content-type")?.split(";")[0] || img.type || "image/jpeg";
      parts.push({ inlineData: { mimeType, data: buf.toString("base64") } });
    } catch {
      // unreachable image: ignore it
    }
  }
  return parts;
}

/** One short searchable description of a message's photos (text in screenshots is copied word for word). */
export async function describeImages(brain: Brain, images: Attachment[], caption: string, background: boolean, fetchFn: typeof fetch = fetch): Promise<string | null> {
  const parts = await imageParts(images, fetchFn);
  if (parts.length === 0) return null;
  const text = await brain.generate({
    tier: "fast",
    background,
    system: `Describe these photos so they can be found later by keyword.
- Screenshots or photos of text (quotes, notes, posts, receipts, recipes): copy the important text word for word.
- Skin or body photos: describe what's visible in neutral, plain words (e.g. "small red bumps on left cheek, less than before"). No diagnosis.
- Products: brand and product name if readable.
- Anything else: what it is in one line.
Plain text, under 80 words, no intro.`,
    input: [...parts, { text: caption ? `The person wrote: "${caption.slice(0, 300)}"` : "No caption." }],
  });
  return text.trim().slice(0, 1000) || null;
}
