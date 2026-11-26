/**
 * `cn` must keep a type-scale size and a text colour side by side. Unextended,
 * tailwind-merge dropped one silently — a size, or a ghost button's accent.
 *
 *   npm run check:cn
 */
import { cn } from "../lib/utils";

const cases: [string[], string, string][] = [
  [["text-body", "text-text-secondary"], "text-body text-text-secondary", "a size survives a colour"],
  [["text-accent-text", "text-subhead"], "text-accent-text text-subhead", "a colour survives a size"],
  [["text-caption", "text-ok"], "text-caption text-ok", "caption with a status colour"],
  [["text-body", "text-title-3"], "text-title-3", "the later size still wins"],
  [["text-text", "text-accent-text"], "text-accent-text", "the later colour still wins"],
];
let failed = 0;
for (const [input, expected, what] of cases) {
  const actual = cn(...input);
  if (actual !== expected) {
    failed++;
    console.error(`FAIL ${what}: cn(${input.join(", ")}) gave "${actual}", expected "${expected}"`);
  }
}
if (failed > 0) process.exit(1);
console.log(`check:cn: all passed (${cases.length})`);
