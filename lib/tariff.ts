/*
 * The standard ticket tariff, read from the Manual's Party Info: one bullet
 * per tier, "Girls: $5 CAD". New events copy it; each event keeps its own copy.
 * Pure; `npm run check:manual` covers it.
 */

export type Tier = { field: "girls" | "guys"; label: string; unitPrice: number };
export type TariffParse = { ok: true; tiers: Tier[] } | { ok: false; reason: string };

const plain = (text: string) => text.replace(/\\/g, "").replace(/\*\*/g, "").replace(/[*_]/g, "");

export function parseTariff(markdown: string): TariffParse {
  const lines = markdown.split(/\r?\n/).map(plain);
  const start = lines.findIndex((line) => /^\s*#*\s*party info\s*$/i.test(line.trim()));
  if (start === -1) return { ok: false, reason: "The Manual has no Party Info section, so the ticket tariff could not be read." };
  const tiers: Tier[] = [];
  for (const line of lines.slice(start + 1, start + 40)) {
    if (/^#{1,6}\s/.test(line)) break;
    const match = line.match(/^\s*[-•]?\s*(Girls?|Guys?)\s*:\s*\$\s?(\d+(?:\.\d{1,2})?)/i);
    if (!match) continue;
    const field = /^girl/i.test(match[1]) ? "girls" : "guys";
    if (tiers.some((tier) => tier.field === field)) continue;
    tiers.push({ field, label: field === "girls" ? "Girls" : "Guys", unitPrice: Number(match[2]) });
  }
  const missing = (["girls", "guys"] as const).filter((field) => !tiers.some((tier) => tier.field === field));
  if (missing.length) return { ok: false, reason: `Party Info no longer gives a price for ${missing.join(" or ")} (a line like "Girls: $5 CAD").` };
  if (tiers.some((tier) => !(tier.unitPrice >= 0 && tier.unitPrice < 500))) return { ok: false, reason: "A ticket price in Party Info is outside any plausible range." };
  return { ok: true, tiers };
}
