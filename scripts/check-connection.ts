/**
 * A bad connection string never reaches a log or an error message: the check
 * says what is wrong and where the right value comes from, and the host is the
 * only part of a good one ever printed.
 *
 *   npm run check:connection
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { neon } from "@neondatabase/serverless";

import { connectionHost, connectionProblem } from "../lib/connection-string";

let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};

const HINT = "DATABASE_URL isn't a valid connection string. It should start with postgresql://. Copy it from Neon → Connect, not from Reset password.";
const password = "npg_Secret1234567890"; // gitleaks:allow (a test fixture, not a credential)

// What a chair has pasted by mistake: the password alone, a string missing its colon, the wrong scheme, nothing;
// and what a copy out of a PDF or a chat produces, which the driver's stricter parse refuses and would quote.
const refused = [
  password,
  `postgresql//neondb_owner:${password}@db.example.net/neondb`,
  `http://neondb_owner:${password}@db.example.net/neondb`,
  " ",
  "postgresql://",
  `postgresql://neondb_owner:${password}@db%pooler.example.net/neondb`,
  `postgresql://neondb_owner:${password}%zz@db.example.net/neondb`,
  `postgresql://neondb_owner:${password}@db.example\u00a0.net/neondb`,
];
for (const value of refused) {
  const problem = connectionProblem(value, "DATABASE_URL");
  is(problem, HINT, `refused: ${JSON.stringify(value.slice(0, 14))}`);
  is(problem?.includes(password) ?? false, false, "and the message never carries the value");
  is(connectionHost(value).includes(password), false, "nor does the host");
}
is(connectionProblem(undefined, "DATABASE_URL_PREVIEW"), "DATABASE_URL_PREVIEW is not set.", "an unset variable is said plainly, by name");

// A real string passes, and only its host is ever printed.
const good = `postgresql://neondb_owner:${password}@db-pooler.example.net/neondb?sslmode=require&channel_binding=require`;
is(connectionProblem(good), null, "a connection string passes");
is(connectionHost(good), "db-pooler.example.net", "and the host is all that is printed");
is(connectionHost(good).includes(password), false, "never the password");
is(connectionProblem(`postgres://u:${password}@h/db`), null, "postgres:// passes too");

// The driver is the oracle: every value the rule passes, the driver's constructor accepts (it connects to nothing),
// so the driver's own error, which quotes the value, can never be reached through a value the rule let past.
for (const value of [good, `postgres://u:${password}@h/db`, `postgresql://neondb_owner:${password}@db.example.net/neondb`]) {
  checks++;
  assert.doesNotThrow(() => neon(value), `the driver accepts what the rule passes: ${connectionHost(value)}`);
}
for (const value of refused) {
  checks++;
  assert.throws(() => neon(value), `the driver would have refused this too, quoting it: ${JSON.stringify(value.slice(0, 14))}`);
}

// Every script that opens a connection, and the client, goes through the rule: a script that handed the raw value to the driver again would fail here.
const scriptsDir = join(__dirname);
for (const name of readdirSync(scriptsDir).filter((file) => file.endsWith(".ts") && file !== "check-connection.ts")) {
  const text = readFileSync(join(scriptsDir, name), "utf8");
  if (/\bneon\(/.test(text) || text.includes("new URL(process.env.DATABASE_URL")) {
    is(text.includes("connectionProblem("), true, `scripts/${name} opens a connection, so it checks the string with connectionProblem first`);
    is(/new URL\(url\)/.test(text), false, `scripts/${name} prints the host through connectionHost, never new URL(url)`);
  }
}
is(readFileSync(join(__dirname, "..", "lib", "db", "index.ts"), "utf8").includes("connectionProblem("), true, "the client checks the string before the driver sees it");

// A string the driver would still refuse (no user, no database) is refused here first, so nothing throws at module scope.
is(connectionProblem("postgresql://db.example.net/neondb"), HINT, "a host alone is not a connection string");
is(connectionProblem(`postgresql://neondb_owner:${password}@db.example.net`), HINT, "nor one without its database");

// The client itself, loaded as a build loads it: unset is allowed and said; set but malformed fails the load, so a
// build fails and the last working deployment stays live, with the message and never the value.
const loadClient = (value: string | undefined) => {
  const env = {} as NodeJS.ProcessEnv;
  for (const [key, val] of Object.entries(process.env)) if (val !== undefined && key !== "DATABASE_URL") env[key] = val;
  if (value !== undefined) env.DATABASE_URL = value;
  const result = spawnSync(process.execPath, [join(__dirname, "..", "node_modules", "tsx", "dist", "cli.mjs"), "--conditions=react-server", join(__dirname, "load-db.ts")], {
    cwd: join(__dirname, ".."),
    env,
    encoding: "utf8",
  });
  // A spawn that never ran says why, rather than failing the assertion with an empty tail.
  return { status: result.status, out: `${result.stdout ?? ""}\n${result.stderr ?? ""}\n${result.error?.message ?? ""}` };
};
const unset = loadClient(undefined);
is(unset.status, 0, `unset: the client loads, as a build needs it to (${unset.out.trim().slice(-120)})`);
is(unset.out.includes("DATABASE_URL is not set"), true, "and says so");
const empty = loadClient("");
is(empty.status, 0, `empty: unset too, so the client loads (${empty.out.trim().slice(-120)})`);
is(empty.out.includes("DATABASE_URL is not set"), true, "and says so");
const malformed = loadClient(password);
is(malformed.status === 0, false, `set but malformed: loading the client fails, so the build fails and the last deployment stays live (${malformed.out.trim().slice(-200)})`);
is(malformed.out.includes(HINT), true, `with the message (${malformed.out.trim().slice(-200)})`);
is(malformed.out.includes(password), false, "and never the value");

console.log(`check:connection: all passed (${checks} assertions)`);
