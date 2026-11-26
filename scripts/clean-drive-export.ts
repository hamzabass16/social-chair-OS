/**
 * CLI wrapper around the repair in lib/clean-drive-export.ts.
 *
 *   npm run clean:context            # rewrite context/*.md in place
 *   npm run clean:context -- --check # report what would change, exit 1 if any
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { MOJIBAKE, cleanDriveExport } from "@/lib/clean-drive-export";

/** Files that came out of Drive. Hand-written mirrors are left alone. */
const EXPORTS = ["the-manual.md"];

const CONTEXT = join(process.cwd(), "context");


function main() {
  const check = process.argv.includes("--check");
  let changed = 0;

  for (const name of EXPORTS) {
    const path = join(CONTEXT, name);
    const before = readFileSync(path, "utf8");
    const after = cleanDriveExport(before);

    if (before === after) {
      console.log(`${name}: already clean`);
      continue;
    }

    changed++;
    const removed = (label: string, pattern: RegExp) => {
      const was = (before.match(pattern) ?? []).length;
      const now = (after.match(pattern) ?? []).length;
      if (was !== now) console.log(`  ${label}: ${was} -> ${now}`);
    };

    console.log(`${name}: ${before.length} -> ${after.length} bytes`);
    removed("escaped punctuation", /\\[*[\]#_|<>`]/g);
    removed("&#10; entities", /&#10;/g);
    removed("mojibake runs", MOJIBAKE);

    if (!check) {
      writeFileSync(path, after, "utf8");
      // Repairing twice must be a no-op, or a re-mirror would drift.
      const twice = cleanDriveExport(after);
      if (twice !== after) {
        throw new Error(`${name}: clean is not idempotent`);
      }
    }
  }

  if (check && changed > 0) {
    console.error(
      `\n${changed} file(s) need cleaning. Run: npm run clean:context`,
    );
    process.exit(1);
  }
  console.log(changed === 0 ? "nothing to do" : "cleaned");
}

main();
