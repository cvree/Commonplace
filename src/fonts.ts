// Fonts for everything Dodo draws (the printout, charts). They ship inside the repo, in assets/fonts, so text
// can't vanish on a server that's missing a system font. That happened once: the printout came out as boxes
// with no words because the server had no DejaVu. System fonts are only a fallback now.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIR = fileURLToPath(new URL("../assets/fonts/", import.meta.url)); // same path from src/ (tests) and dist/ (the bot)

export const BUNDLED_FONTS = ["Inter-Regular.ttf", "Inter-Italic.ttf", "Inter-SemiBold.ttf", "Inter-Bold.ttf", "Fredoka-Bold.ttf"];

/** The bundled font files that are really there. */
export function fontFiles(): string[] {
  return BUNDLED_FONTS.map((f) => DIR + f).filter((f) => existsSync(f));
}

/** Font options for resvg. Bundled fonts first; system fonts are loaded only if some bundled file is missing. */
export function resvgFonts(): { fontFiles: string[]; loadSystemFonts: boolean; defaultFontFamily: string; sansSerifFamily: string } {
  const files = fontFiles();
  return { fontFiles: files, loadSystemFonts: files.length < BUNDLED_FONTS.length, defaultFontFamily: "Inter", sansSerifFamily: "Inter" };
}
