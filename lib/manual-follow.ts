import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { seedBaselines } from "@/lib/db/schema";
import { SEEDED_SECTIONS, sectionHash } from "@/lib/manual-sections";

/*
 * The Manual's sections the app holds the working copy of — the runway, the
 * event-day checks, the risk calls, the shifts, the summer and handover steps —
 * hashed on every sync and compared with their baseline. Sync review raises a
 * changed one (`lib/sync.ts`); the banner shows only a section that could not
 * be read. (The mirrored datasets are the sync engine's.)
 *
 * Every outcome is a `seed_baseline` row.
 */


/**
 * Records what the Manual says now for one key. The first time, the baseline
 * is `seededFrom` — the section as the repository mirror has it, which is what
 * the seed code was written against — so a change made before this ever ran is
 * still caught.
 */
async function observe(key: string, hash: string | null, error: string | null, seededFrom: string | null = hash) {
  const row = await db.query.seedBaselines.findFirst({ where: eq(seedBaselines.key, key) });
  if (!row) {
    if (hash) await db.insert(seedBaselines).values({ key, hash: seededFrom ?? hash, currentHash: hash, changedAt: seededFrom && seededFrom !== hash ? new Date() : null, error });
    else await db.insert(seedBaselines).values({ key, hash: "", currentHash: null, error });
    return;
  }
  const moved = hash !== null && hash !== row.currentHash;
  await db
    .update(seedBaselines)
    .set({ ...(moved ? { currentHash: hash, changedAt: new Date() } : {}), error })
    .where(eq(seedBaselines.key, key));
}

/**
 * The sections still seeded from code, hashed against the mirror they were
 * written from. Job posts, the calendar, the tariff and the other mirrored
 * datasets belong to the sync engine (`lib/sync.ts`) and its review screen.
 */
export async function followManual(content: string) {
  const mirror = readFileSync(join(process.cwd(), "context", "the-manual.md"), "utf8");
  for (const section of SEEDED_SECTIONS) {
    const hash = sectionHash(content, section);
    await observe(
      section.key,
      hash,
      hash === null ? `The Manual's ${section.label} section was not found under its heading, so a change to it cannot be detected.` : null,
      sectionHash(mirror, section),
    );
  }
}

/**
 * Each part of the Manual that could not be read, for the ADMIN banner. A
 * section that changed is Sync review's, not the banner's.
 */
export async function loadManualNotices() {
  const rows = await db.query.seedBaselines.findMany();
  // A key no longer followed is never written again: its old error must not stay on the banner.
  const followed = new Set(SEEDED_SECTIONS.map((section) => section.key));
  return rows.flatMap((row) => (row.error && followed.has(row.key) ? [{ key: row.key, text: row.error }] : []));
}
