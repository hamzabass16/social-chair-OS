/**
 * Brings the 2025-26 history's data-quality flags into line with
 * `scripts/history-notes.ts`, on a database imported before they changed:
 * Masquerade's names the copied column, and Halloween Night's states both figures —
 * the column's and the summary sheet's — until the chair decides.
 *
 *   npm run db:repair-quality-flags -- --env=preview
 *   npm run db:repair-quality-flags -- --env=production          # the plan
 *   npm run db:repair-quality-flags -- --env=production --yes    # apply
 *
 * Touches those events' `event_metrics` rows and nothing else. Safe to run twice.
 */
import "./env";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "@/lib/db/schema";
import { eventMetrics, events, terms } from "@/lib/db/schema";

import { HISTORY_FLAGS } from "./history-notes";

const ENVIRONMENTS = { production: "DATABASE_URL_PRODUCTION", preview: "DATABASE_URL_PREVIEW" } as const;

async function main() {
  const target = process.argv.find((arg) => arg.startsWith("--env="))?.split("=")[1] as keyof typeof ENVIRONMENTS | undefined;
  if (!target || !(target in ENVIRONMENTS)) throw new Error("Usage: npm run db:repair-quality-flags -- --env=preview|production [--yes]");
  const url = process.env[ENVIRONMENTS[target]];
  if (!url) throw new Error(`${ENVIRONMENTS[target]} is not set.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target]);
  if (problem) throw new Error(problem);
  console.log(`\ntarget:  ${target}\nhost:    ${connectionHost(url)}\n`);

  const db = drizzle(neon(url), { schema });
  const rows = await db
    .select({ eventId: events.id, name: events.name, note: eventMetrics.dataQualityNote, affects: eventMetrics.dataQualityAffects })
    .from(events)
    .innerJoin(terms, eq(terms.id, events.termId))
    .innerJoin(eventMetrics, eq(eventMetrics.eventId, events.id))
    .where(eq(terms.label, "2025-26"));

  const changes = Object.entries(HISTORY_FLAGS).map(([name, flag]) => {
    const row = rows.find((candidate) => candidate.name === name);
    if (!row) throw new Error(`${name} (2025-26) has no metrics row here. Nothing to repair.`);
    const current = row.note === flag.note && JSON.stringify(row.affects ?? []) === JSON.stringify(flag.affects);
    console.log(`  ${name}: ${current ? "already current" : `note on ${flag.affects.length} figures — "${flag.note}"`}`);
    return { row, flag, current };
  });

  if (target === "production" && !process.argv.includes("--yes")) {
    console.log("\nnothing written. Re-run with --yes to apply.\n");
    return;
  }
  for (const { row, flag, current } of changes) {
    if (current) continue;
    await db
      .update(eventMetrics)
      .set({ dataQualityNote: flag.note, dataQualityAffects: flag.affects })
      .where(eq(eventMetrics.eventId, row.eventId));
  }
  console.log("\ndone.\n");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
