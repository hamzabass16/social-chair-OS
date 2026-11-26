/**
 * The one ban rule, shared by triage and the door scanner's check.
 *
 *   npm run check:banned
 */
import { findBan } from "../lib/triage/flags";

let failed = 0;
function is(actual: unknown, expected: unknown, what: string) {
  if (actual === expected) return;
  failed++;
  console.error(`FAIL ${what}: expected ${String(expected)}, got ${String(actual)}`);
}

const list = [
  { name: "Jordan  Smith", email: "Jordan.Smith@Example.com" },
  { name: "Alex Doe", email: null },
];
const hit = (name: string, email: string | null) => findBan(list, { name, email })?.name ?? null;

is(hit("Someone Else", "jordan.smith@example.com "), "Jordan  Smith", "email matches, case and spaces ignored");
is(hit(" jordan smith ", null), "Jordan  Smith", "name matches, case and inner spacing ignored");
is(hit("Alex Doe", "alex@else.com"), "Alex Doe", "name alone matches when the ban has no email");
is(hit("Alex", null), null, "a first name alone does not match");
is(hit("", "nobody@example.com"), null, "an empty name never matches");
is(hit("", null), null, "nothing given, nothing matched");

if (failed > 0) {
  console.error(`\n${failed} banned check${failed === 1 ? "" : "s"} failed.`);
  process.exit(1);
}
console.log("check:banned: all passed");
