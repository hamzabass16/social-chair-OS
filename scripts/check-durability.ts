/**
 * Nothing in the app may go stale because a person left, a year passed, or an
 * account moved. This fails when application code or UI copy — `app/`,
 * `components/`, `lib/` outside the seeds, and the guide the app renders — contains:
 *
 *   - a four-digit year;
 *   - a person's name: a brother on the roster (the guest-list summary the
 *     roster is seeded from), a chair in the Manual's Footprints table;
 *   - a specific account, team, project or domain: the handles and ids in the
 *     account seeds, a *.vercel.app address, a Neon endpoint.
 *
 * Tests, seeds, fixtures, scripts and `context/` are out of scope: they are
 * data, or they run against a moment on purpose. Anything that must stay is on
 * the allowlist below, each with a one-line reason.
 *
 *   npm run check:durability
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { parseFootprints } from "../lib/footprints";
import { ACCOUNT_SEEDS } from "../lib/seed-data/accounts";

type Allow = { file: string; match: string; reason: string };

/** Every entry says why it stays. An entry that no longer matches fails too. */
export const ALLOWLIST: Allow[] = [
  { file: "lib/term-rules.ts", match: `"2026-27" → "2027-28"`, reason: "A worked example of the label arithmetic; nothing depends on the year." },
  { file: "docs/vercel-handover.md", match: "your-app.vercel.app", reason: "The app's own address, which the runbook exists to keep." },
  { file: "docs/vercel-handover.md", match: "your-app-new.vercel.app", reason: "The temporary address the runbook has the incoming chair use." },
  { file: "docs/vercel-handover.md", match: "chapter@example.com", reason: "The chapter's own address, chosen so it outlives every chair." },
  { file: "components/app/access-screen.tsx", match: 'placeholder="name@gmail.com"', reason: "A placeholder showing the shape of an address, not an account." },
  { file: "docs/ai-assistants.md", match: "git@github.com:<owner>/social-os.git", reason: "GitHub's SSH clone address: git is the protocol's user, not a person's account." },
  { file: "docs/ai-assistants.md", match: "ssh -T git@github.com", reason: "The same SSH user, in the command that tests the key." },];

const ROOTS = ["app", "components", "lib"];
/** Copy the app renders from the repository: the guide and the runbooks are UI text too. */
const FILES = ["docs/guide.md", "docs/vercel-handover.md", "docs/ai-assistants.md"];
const SKIP = [/^lib[\\/]seed-data[\\/]/];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx|css)$/.test(name) ? [path] : [];
  });
}

// ── What counts as a hit ──
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function roster(): string[] {
  const csv = readFileSync("context/guestlists/summary-total.csv", "utf8").split(/\r?\n/).slice(1);
  return csv
    .map((line) => line.split(",")[0]?.replace(/"/g, "").trim() ?? "")
    .filter((name) => /^[A-Z][a-z]+(?: [A-Z][A-Za-z'-]+)+$/.test(name));
}

const chairs = (() => {
  const parsed = parseFootprints(readFileSync("context/the-manual.md", "utf8"));
  return parsed.ok ? parsed.chairs.map((chair) => chair.name.replace(/^Br\.?\s*/, "").trim()) : [];
})();

const people = [...new Set([...roster(), ...chairs])].filter((name) => name.includes(" "));

const identifiers = ACCOUNT_SEEDS.flatMap((seed) => {
  if (!seed.url) return [];
  const url = new URL(seed.url);
  const out: string[] = [];
  if (url.hostname === "github.com") out.push(url.pathname.split("/")[1]);
  // The chapter's Instagram handle: the party account's profile is its URL.
  if (/(^|\.)instagram\.com$/.test(url.hostname)) out.push(url.pathname.split("/").filter(Boolean)[0]);
  const folder = url.pathname.match(/folders\/([A-Za-z0-9_-]{20,})/);
  if (folder) out.push(folder[1]);
  return out.filter((id) => id && id !== "accounts");
});

const PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: "year", re: /(?<![\d_.:/-])20[1-6]\d(?![\d_])/g },
  ...people.map((name) => ({ kind: "person", re: new RegExp(escape(name).replace(/ /g, "\\s+"), "gi") })),
  // "Br. Surname" or "Br. First": a brother named any way copy names one.
  ...[...new Set(people.flatMap((name) => [name.split(" ")[0], name.split(" ").slice(-1)[0]]))].map((part) => ({
    kind: "person",
    re: new RegExp(`\\bBr\\.?\\s+${escape(part)}\\b`, "g"),
  })),
  ...[...new Set(identifiers)].map((id) => ({ kind: "account", re: new RegExp(escape(id), "g") })),
  { kind: "domain", re: /\b[a-z0-9-]+\.vercel\.app\b/gi },
  { kind: "database", re: /\bep-[a-z]+-[a-z]+-[a-z0-9]{6,}\b/g },
  // A street address: the house is data in the settings row, not copy.
  { kind: "address", re: /\b\d{1,5} [A-Z][a-z]+(?: [A-Z][a-z]+)* (?:Ave|Avenue|St|Street|Rd|Road|Blvd|Crescent|Cres)\b/g },
  // An email address: an account is data in Settings → Accounts.
  { kind: "email", re: /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi },
];

type Hit = { file: string; line: number; kind: string; match: string; text: string };

const hits: Hit[] = [];
for (const root of [...ROOTS, ...FILES]) {
  for (const path of FILES.includes(root) ? [root] : walk(root)) {
    const file = relative(".", path).replace(/\\/g, "/");
    if (SKIP.some((re) => re.test(file))) continue;
    readFileSync(path, "utf8")
      .split(/\r?\n/)
      .forEach((text, index) => {
        for (const { kind, re } of PATTERNS) {
          for (const found of text.matchAll(re)) {
            hits.push({ file, line: index + 1, kind, match: found[0], text: text.trim().slice(0, 140) });
          }
        }
      });
  }
}

const allowed = (hit: Hit) => ALLOWLIST.some((entry) => entry.file === hit.file && hit.text.includes(entry.match));
const failing = hits.filter((hit) => !allowed(hit));
const unused = ALLOWLIST.filter((entry) => !hits.some((hit) => hit.file === entry.file && hit.text.includes(entry.match)));

if (process.argv.includes("--list")) {
  for (const hit of hits) console.log(`${allowed(hit) ? "allowed" : "HIT    "} ${hit.kind.padEnd(8)} ${hit.file}:${hit.line}  ${hit.match}  |  ${hit.text}`);
}

if (failing.length > 0 || unused.length > 0) {
  for (const hit of failing) console.error(`${hit.file}:${hit.line}  ${hit.kind}: ${hit.match}\n    ${hit.text}`);
  for (const entry of unused) console.error(`allowlist entry no longer matches anything: ${entry.file} "${entry.match}" — remove it`);
  console.error(`\ndurability: ${failing.length} hit(s)${unused.length ? `, ${unused.length} stale allowlist entr${unused.length === 1 ? "y" : "ies"}` : ""}. Make it data, or add it to the allowlist with a reason.`);
  process.exit(1);
}
console.log(`durability: clean (${people.length} names, ${identifiers.length} account ids checked; ${ALLOWLIST.length} allowlisted)`);
