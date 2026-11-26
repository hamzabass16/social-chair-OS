/**
 * Every check, one command, one exit code.
 *
 *   npm run verify
 *
 * This replaced an `&&` chain for two reasons, both of them false greens.
 *
 * **Nobody should need to pipe it.** The chain was correct on its own, but its
 * output is long, so people ran the steps by hand and piped them through
 * `tail` — and a pipeline's status is its *last* command's, so `lint | tail`
 * reports success while lint fails. That happened, and an `&&` chain carried on
 * past a failed step believing it had passed. This prints one line per step and
 * the failing step's own output, so there is nothing to trim.
 *
 * **Smoke needs a server the chain never started.** With none running, verify
 * was always red. With one running, Windows refused the rebuild with `EPERM` —
 * and macOS does not lock the directory, so the build succeeded underneath a
 * server still serving the *previous* build, and smoke passed against old code.
 * This starts its own server from the build it just made, and **refuses to run
 * if something is already serving the smoke port**, because a server it did not
 * start is a server whose build it cannot vouch for.
 *
 * The smoke fixture is written to `DATABASE_URL` — the preview branch locally —
 * and always dropped, pass or fail. A failed drop fails the run.
 *
 * **Parallel sessions queue for the smoke phase.** Two checkouts share port
 * 3100 and the same `SMOKE` fixture on the preview branch, so two smoke runs at
 * once drop each other's test event mid-walk. The phase — fixture, server,
 * smoke, drop — runs under a Postgres advisory lock on that database, and a
 * second run waits for it instead of breaking the first. The lock is a
 * session's, so it dies with a crashed run rather than wedging the next.
 */
import "./env";
import { connectionProblem } from "@/lib/connection-string";

import { spawn, spawnSync } from "node:child_process";
import { join } from "node:path";

import { Client } from "@neondatabase/serverless";

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

const STATIC_STEPS = [
  "check:text",
  "typecheck",
  "lint",
  "check:score",
  "check:ingest",
  "check:sanitize",
  "check:beverage",
  "check:stock",
  "check:risk",
  "check:equipment",
  "check:banned",
  "check:ideas",
  "check:cn",
  "check:time",
  "check:calendar",
  "check:manual",
  "check:durability",
  "check:arrival",
  "check:insights",
  "check:formula",
  "check:tactics",
  "check:sync",
  "check:guide",
  "check:roster",
  "check:photos",
  "check:backup",
  "check:handover",
  "check:connection",
  "build",
];

/** The smoke phase's advisory lock. Any fixed number; this is the port's. */
const SMOKE_LOCK = 3100;

/**
 * A session on the database the fixture is written to. Straight to the
 * endpoint, not through `-pooler`: PgBouncer in transaction mode hands each
 * statement to whichever server connection is free, and a session lock taken
 * on one is not held by the next.
 */
async function lockSession() {
  const url = new URL(process.env.DATABASE_URL!);
  url.hostname = url.hostname.replace("-pooler", "");
  const client = new Client(url.toString());
  await client.connect();
  return client;
}

async function smokeLockHeld(client: Client) {
  const { rows } = await client.query(
    "select count(*)::int as n from pg_locks where locktype = 'advisory' and classid = 0 and objid = $1 and granted",
    [SMOKE_LOCK],
  );
  return (rows[0] as { n: number }).n > 0;
}

type Step = { ok: boolean; status: number | null; output: string; seconds: string };

function npm(
  script: string,
  args: string[] = [],
  env: NodeJS.ProcessEnv = process.env,
): Step {
  const started = Date.now();
  // Arguments stay separate. Joined into one string they only work where the
  // shell happens to re-split them — Windows — and break on macOS.
  const argv = ["run", script, ...(args.length ? ["--", ...args] : [])];
  const result = spawnSync("npm", argv, {
    env,
    encoding: "utf8",
    // npm is a .cmd on Windows, which Node will not spawn without a shell.
    shell: process.platform === "win32",
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    seconds: ((Date.now() - started) / 1000).toFixed(1),
  };
}

function report(name: string, step: Step): boolean {
  console.log(`${step.ok ? "PASS" : "FAIL"}  ${name.padEnd(16)} ${step.seconds}s`);
  if (!step.ok) {
    const tail = step.output.trimEnd().split("\n").slice(-40).join("\n");
    console.log(`\n── ${name} exited ${step.status} ──\n${tail}\n`);
  }
  return step.ok;
}

async function serving(): Promise<boolean> {
  try {
    await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(2000) });
    return true;
  } catch {
    return false;
  }
}

async function smokeAgainstFreshServer(operator: string, pastEvent: string | null): Promise<boolean> {
  // Node straight onto next's own entry point, not `npx`: npx forks a child
  // that survives killing its parent, which is how a smoke server outlives the
  // run and holds `.next` against the next build.
  const server = spawn(
    process.execPath,
    [join(process.cwd(), "node_modules/next/dist/bin/next"), "start", "-p", String(PORT)],
    { env: { ...process.env, SMOKE_OPERATOR_EMAIL: operator }, stdio: "ignore" },
  );
  try {
    let up = false;
    for (let i = 0; i < 60 && server.exitCode === null && !up; i++) {
      up = await serving();
      if (!up) await new Promise((r) => setTimeout(r, 1000));
    }
    if (!up) {
      console.log(`FAIL  smoke            the server did not come up on ${BASE}.`);
      return false;
    }

    const smoke = npm("smoke", [], { ...process.env, SMOKE_BASE: BASE, ...(pastEvent ? { SMOKE_PAST_EVENT: pastEvent } : {}) });
    if (!report("smoke", smoke)) return false;
    const summary = smoke.output.match(/^\d+ checks\.$/m)?.[0];
    if (summary) console.log(`      ${summary}`);
    // SMOKE_PUSH's steps, so a pass says which browser actually received one.
    for (const line of smoke.output.match(/^ok +push .*$/gm) ?? []) console.log(`      ${line}`);
    return true;
  } finally {
    server.kill();
  }
}

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.log("FAIL  smoke            DATABASE_URL is not set, so there is no fixture database to lock.");
    return 1;
  }
  // Before the lock parses it: a value that is not a connection string is said without being repeated.
  const problem = connectionProblem(process.env.DATABASE_URL);
  if (problem) {
    console.log(`FAIL  smoke            ${problem}`);
    return 1;
  }
  return run();
}

/** Whether another session holds the smoke lock right now. */
async function anotherSmokeRun() {
  const peek = await lockSession();
  try {
    return await smokeLockHeld(peek);
  } finally {
    await peek.end().catch(() => {});
  }
}

async function run(): Promise<number> {
  // Checked first, not just before smoke: a server already on the port also
  // holds `.next`, so on Windows the build would die with a bare `EPERM`
  // three minutes in instead of saying what is actually wrong. Unless the lock
  // is held: then the port is another session's smoke run, from its own
  // checkout's `.next`, and this one queues behind it below.
  if ((await serving()) && !(await anotherSmokeRun())) {
    console.log(
      `FAIL  smoke            something is already serving ${BASE}.\n\n` +
        "Stop it and re-run. Verify only tests a server it started from the\n" +
        "build it just made; anything else may be serving an older build.\n",
    );
    return 1;
  }

  const operator =
    process.env.SMOKE_OPERATOR_EMAIL ?? process.env.BOOTSTRAP_ADMIN_EMAIL;
  if (!operator) {
    console.log(
      "FAIL  smoke            no operator to sign in as.\n\n" +
        "Set SMOKE_OPERATOR_EMAIL, or BOOTSTRAP_ADMIN_EMAIL in .env.local.\n",
    );
    return 1;
  }

  for (const step of STATIC_STEPS) {
    if (!report(step, npm(step))) return 1;
  }

  // Taken only now, not held through the build: an idle session can be dropped.
  const lock = await lockSession();
  const { rows } = await lock.query("select pg_try_advisory_lock($1) as ok", [SMOKE_LOCK]);
  if (!(rows[0] as { ok: boolean }).ok) {
    const since = Date.now();
    console.log("WAIT  smoke            another session's smoke run holds the lock; queued behind it.");
    await lock.query("select pg_advisory_lock($1)", [SMOKE_LOCK]);
    console.log(`      smoke            lock taken after ${((Date.now() - since) / 1000).toFixed(0)}s.`);
  }
  try {
    // The run ahead kills its server as it lets go; give the port a moment.
    for (let i = 0; i < 10 && (await serving()); i++) await new Promise((r) => setTimeout(r, 1000));
    if (await serving()) {
      console.log(`FAIL  smoke            something is still serving ${BASE} with the lock free — not a verify run. Stop it.`);
      return 1;
    }
    const fixture = npm("smoke:fixture", ["create"]);
    if (!report("smoke:fixture", fixture)) return 1;
    // The ended term's event the fixture made, for the read-only checks; a database with one term has none.
    const pastEvent = fixture.output.match(/^past event: (\S+)$/m)?.[1] ?? null;

    let passed = false;
    let dropped = false;
    try {
      // Signed in as the operator, like the server: every write on an ended term's event must refuse.
      passed =
        report("check:past-term", npm("check:past-term", [], { ...process.env, SMOKE_OPERATOR_EMAIL: operator, ...(pastEvent ? { SMOKE_PAST_EVENT: pastEvent } : {}) })) &&
        (await smokeAgainstFreshServer(operator, pastEvent));
    } finally {
      // The drop's result is read after `finally`, not folded into a `return`
      // inside the try: a `return` evaluates its value before `finally` runs, so
      // a failure recorded there would never reach the caller.
      dropped = report("smoke:fixture", npm("smoke:fixture", ["drop"]));
    }
    return passed && dropped ? 0 : 1;
  } finally {
    await lock.query("select pg_advisory_unlock($1)", [SMOKE_LOCK]).catch(() => {});
    await lock.end().catch(() => {});
  }
}

main().then(
  (code) => {
    console.log(code === 0 ? "\nverify: all passed" : "\nverify: FAILED");
    process.exit(code);
  },
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
