/**
 * No invisible characters in tracked text.
 *
 * A character that renders differently in a diff than in an editor is a defect
 * wherever it sits, and on a security boundary it is how a payload hides. This
 * exists because it happened three times in one day, each while writing *about*
 * the problem: an escape sequence meant as prose was interpreted, and SPEC.md
 * gained literal NUL bytes. A NUL also makes git treat the file as binary, which
 * silently switches off `text=auto` — so the same byte both hid itself and
 * turned a 57-line change into a 2,181-line diff. See SPEC section 9a-i.
 *
 * The first run found a fourth, older one: `lib/ingest/csv.ts` stripped the
 * byte-order mark with a regex holding a literal U+FEFF, which reads as `/^/` —
 * a no-op that a reviewer would reasonably delete. Written as an escape now.
 *
 * If an invisible character is genuinely needed, write it as an escape.
 *
 *   npm run check:text
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BINARY = /\.(png|webp|woff2?|jpe?g|gif|ico|pdf)$/i;

const RULES: { pattern: RegExp; what: string }[] = [
  { pattern: /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/, what: "control character" },
  { pattern: /[\u202A-\u202E\u2066-\u2069]/, what: "bidirectional override" },
  { pattern: /[\u200B-\u200D\u2060\uFEFF]/, what: "zero-width character" },
];

// Untracked files too: a new file is exactly where a fresh mistake lives, and
// it should fail before it is committed rather than after.
const files = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter((file) => file && !BINARY.test(file));

const findings: string[] = [];

for (const file of files) {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue; // deleted in the working tree but still in the index
  }
  text.split("\n").forEach((line, index) => {
    for (const { pattern, what } of RULES) {
      const match = pattern.exec(line);
      if (!match) continue;
      const code = match[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
      findings.push(`${file}:${index + 1}:${match.index + 1}  ${what} U+${code}`);
    }
  });
}

if (findings.length > 0) {
  console.error(
    `Invisible characters in tracked text. Write each as an escape:\n\n  ${findings.join("\n  ")}\n`,
  );
  process.exit(1);
}

console.log(`text: all checks passed (${files.length} files)`);
