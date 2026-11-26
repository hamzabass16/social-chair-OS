/**
 * Rebuilds the risk calls from `lib/seed-data/risk-calls.ts`, after the Manual's
 * Risk Management & Safety section changes and the file has been updated to
 * match. `npm run check:risk` confirms the two agree first.
 *
 *   npm run db:reseed-risk-calls -- --env=preview
 *   npm run db:reseed-risk-calls -- --env=production --yes
 *
 * Nothing references a risk call by id, so the rebuild is a clean replace.
 */
import "./env";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "@/lib/db/schema";
import { riskCalls } from "@/lib/db/schema";
import { RISK_CALLS } from "@/lib/seed-data/risk-calls";

const ENVIRONMENTS = { production: "DATABASE_URL_PRODUCTION", preview: "DATABASE_URL_PREVIEW" } as const;

function fail(message: string): never {
  console.error(`
${message}
`);
  process.exit(1);
}

async function main() {
  const target = process.argv.find((arg) => arg.startsWith("--env="))?.split("=")[1] as keyof typeof ENVIRONMENTS | undefined;
  if (!target || !(target in ENVIRONMENTS)) throw new Error("Usage: npm run db:reseed-risk-calls -- --env=preview|production [--yes]");
  const url = process.env[ENVIRONMENTS[target]];
  if (!url) throw new Error(`${ENVIRONMENTS[target]} is not set.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target]);
  if (problem) throw new Error(problem);
  console.log(`\ntarget:  ${target}\nhost:    ${connectionHost(url)}`);
  for (const call of RISK_CALLS) console.log(`  ${call.call} — ${call.meaning}`);
  if (target === "production" && !process.argv.includes("--yes")) {
    console.log("\nnothing written. Re-run with --yes to apply.\n");
    return;
  }
  const db = drizzle(neon(url), { schema });
  // Code seeds a fresh install only. Once the risk calls has been changed in the
  // app, the app holds the working copy and this command must not overwrite it.
  if (await db.query.syncChanges.findFirst({ where: eq(schema.syncChanges.dataset, "risk-calls"), columns: { id: true } })) {
    fail("Refused: the risk calls have been edited in the app, which now holds the working copy. Change it in Settings → Standards.");
  }
  await db.delete(riskCalls);
  await db.insert(riskCalls).values(RISK_CALLS.map((call, index) => ({ ...call, sortOrder: index })));
  console.log(`\ndone. ${RISK_CALLS.length} risk calls.\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
