/*
 * The tags the app suggests for a new idea from the Manual. Only a suggestion:
 * the board marks it "suggested" until a person confirms or edits it, and a
 * sync never changes tags a person has confirmed. Pure, so `npm run
 * check:ideas` reads the rules.
 *
 * Kind follows the Footprints advice — a spectacle makes a party look better, a
 * system makes it run better — by the words the idea uses. Areas are the
 * chair's list (`idea_area`), matched by each area's name and its keywords.
 */

export type AreaRule = { name: string; keywords: string[] };

/** Words that point to a spectacle: what guests see and hear. Anything else is a system. */
const SPECTACLE = ["decoration", "decorations", "decor", "lighting", "lights", "light show", "stage", "backdrop", "photo spot", "poster", "posters", "theme", "costume", "confetti", "fog", "visual", "simulate", "simulator", "look"];

const has = (text: string, word: string) => new RegExp(`(^|[^a-z])${word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(text);

export function suggestTags(title: string, description: string, areas: AreaRule[]) {
  const text = `${title} ${description}`.toLowerCase();
  const kind: "SPECTACLE" | "SYSTEM" = SPECTACLE.some((word) => has(text, word)) ? "SPECTACLE" : "SYSTEM";
  const matched = areas
    .map((area) => ({ name: area.name, hits: [area.name, ...area.keywords].filter((word) => has(text, word)).length }))
    .filter((area) => area.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3)
    .map((area) => area.name);
  return { kind, areas: matched };
}
