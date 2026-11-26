/**
 * Reconciles the ideas board with the Manual's Footprints table, for an
 * environment. Every Manual sync does this on its own; this is for the first
 * run after deploying the board, and for a board that needs rebuilding.
 *
 *   npm run db:reseed-ideas -- --env=preview
 *   npm run db:reseed-ideas -- --env=production          (prints the plan)
 *   npm run db:reseed-ideas -- --env=production --yes    (writes it)
 *
 * Reads the Manual that environment last synced, falling back to the
 * repository mirror. Never overwrites a status, tag or plan set in the app.
 */
import "./env";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { readFileSync } from "node:fs";

import { neon } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "@/lib/db/schema";
import { syncedDocuments } from "@/lib/db/schema";
import { parseFootprints } from "@/lib/footprints";
import { chainWithKnown, chairsFromIdeas, finishedFromChairs, ideasFromChairs, keysOfMissingChairs, planReconcile } from "@/lib/ideas-reconcile";
import { IDEA_SEED } from "@/lib/seed-data/idea-seed";
import { reconcileIdeas } from "@/lib/ideas";

const ENVIRONMENTS = { production: "DATABASE_URL_PRODUCTION", preview: "DATABASE_URL_PREVIEW" } as const;

async function main() {
  const target = process.argv.find((arg) => arg.startsWith("--env="))?.split("=")[1] as keyof typeof ENVIRONMENTS | undefined;
  if (!target || !(target in ENVIRONMENTS)) throw new Error("Usage: npm run db:reseed-ideas -- --env=preview|production [--yes]");
  const url = process.env[ENVIRONMENTS[target]];
  if (!url) throw new Error(`${ENVIRONMENTS[target]} is not set.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target]);
  if (problem) throw new Error(problem);
  const write = target === "preview" || process.argv.includes("--yes");
  const db = drizzle(neon(url), { schema });

  const synced = await db.query.syncedDocuments.findFirst({ where: eq(syncedDocuments.slug, "manual") });
  const markdown = synced?.content ?? readFileSync("context/the-manual.md", "utf8");
  console.log(`\ntarget:  ${target}\nhost:    ${connectionHost(url)}\nmanual:  ${synced?.content ? `synced ${synced.syncedAt?.toISOString()}` : "repository mirror"}`);

  const parsed = parseFootprints(markdown);
  if (!parsed.ok) throw new Error(parsed.reason);
  const existing = await db.query.ideas.findMany({
    columns: { key: true, source: true, inManual: true, status: true, mergedIntoKey: true, chair: true, chairClass: true, reign: true },
  });
  const plan = planReconcile(
    ideasFromChairs(parsed.chairs),
    existing,
    finishedFromChairs(parsed.chairs, (key) => IDEA_SEED[key]?.status === "DONE"),
  );
  // As reconcileIdeas does: a chair whose row is missing keeps his ideas until Sync review records the removal.
  const removals = await db.query.footprintChairRemovals.findMany({ columns: { chair: true } });
  const chain = chainWithKnown(parsed.chairs, chairsFromIdeas(existing.filter((idea) => idea.source === "MANUAL")), removals.map((row) => row.chair));
  const kept = keysOfMissingChairs(existing, chain.missing);
  const leave = plan.leave.filter((key) => !kept.has(key));
  console.log(`chairs:  ${parsed.chairs.map((c) => `${c.name} (${c.unfinished.length})`).join(", ")}`);
  if (chain.missing.length) console.log(`missing: ${chain.missing.map((c) => c.name).join(", ")} — row not in the table; ideas kept until Sync review records the removal`);
  console.log(`plan:    insert ${plan.insert.length + plan.insertDone.length}, refresh ${plan.refresh.length}, out of the Manual ${leave.length}${kept.size ? `, kept for a missing chair ${kept.size}` : ""}`);
  // Each with the status and credit it will land with, so the plan can be checked.
  for (const idea of plan.insert) {
    const seed = IDEA_SEED[idea.key];
    console.log(`  + ${idea.title} — ${seed?.status ?? "OPEN"}${seed?.doneTerm ? `, ${seed.doneTerm}` : ""}`);
  }
  for (const idea of plan.insertDone) {
    console.log(`  + ${idea.title} — DONE, ${IDEA_SEED[idea.key]?.doneTerm ?? "no term"}, credited to ${idea.chair}; already in his footprint, not Unfinished`);
  }
  for (const key of leave) console.log(`  − ${key}`);
  for (const key of kept) console.log(`  = ${key} (kept: his row is missing from the table)`);

  if (!write) {
    console.log("\nnothing written. Re-run with --yes to apply.\n");
    return;
  }
  const result = await reconcileIdeas(markdown, db);
  console.log(
    result.ok
      ? `\ndone. ${result.inserted} inserted, ${result.refreshed} refreshed, ${result.left.length} out of the Manual${result.missingChairs.length ? `; rows missing from the table, ideas kept: ${result.missingChairs.join(", ")}` : ""}.\n`
      : `\nrefused: ${result.reason}\n`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
