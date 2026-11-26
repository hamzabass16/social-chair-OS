/**
 * Rebuilds the job post templates from `lib/seed-data/job-posts.ts`.
 *
 * Post structure is Manual-canonical: the app never edits it. Until the Drive
 * sync parses the job list, that leaves a gap — a post added to the Manual does
 * not reach the app on its own. This is the command that closes it.
 *
 * `db:seed` cannot: it fills the template tables only when they are empty, which
 * is what makes it safe to re-run and useless for an update.
 *
 *   npm run db:reseed-job-posts -- --env=preview
 *   npm run db:reseed-job-posts -- --env=production --yes
 *   npm run db:reseed-job-posts -- --env=production --yes --resnapshot
 *
 * **Templates alone do not change any existing event.** Events carry a snapshot
 * taken at creation, deliberately, so a template edit never rewrites how a past
 * event was staffed. `--resnapshot` rebuilds the snapshot for events that have
 * not happened yet, and refuses to touch one with assignments on it unless
 * `--force` is given, because rebuilding posts deletes the assignments hanging
 * off them.
 */
import "./env";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { neon } from "@neondatabase/serverless";
import { and, eq, gte, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "@/lib/db/schema";
import {
  assignments,
  eventJobPosts,
  events,
  jobPostTemplates,
} from "@/lib/db/schema";
import { DARTY_JOB_POSTS, PARTY_JOB_POSTS } from "@/lib/seed-data/job-posts";
import { houseDay } from "@/lib/timeline";

const ENVIRONMENTS = {
  production: "DATABASE_URL_PRODUCTION",
  preview: "DATABASE_URL_PREVIEW",
} as const;

type EnvName = keyof typeof ENVIRONMENTS;

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

function parseTarget(): EnvName {
  const value = process.argv
    .find((arg) => arg.startsWith("--env="))
    ?.split("=")[1];
  if (!value) {
    fail(
      [
        "No target given. This rewrites the job post templates.",
        "",
        "  npm run db:reseed-job-posts -- --env=preview",
        "  npm run db:reseed-job-posts -- --env=production --yes",
      ].join("\n"),
    );
  }
  if (!(value in ENVIRONMENTS)) {
    fail(`Unknown target "${value}". Expected: production, preview.`);
  }
  return value as EnvName;
}

function describe(url: string) {
  return connectionHost(url);
}

async function main() {
  const target = parseTarget();
  const url = process.env[ENVIRONMENTS[target]];
  if (!url) fail(`${ENVIRONMENTS[target]} is not set. See .env.example.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target]);
  if (problem) fail(problem);

  const resnapshot = process.argv.includes("--resnapshot");
  const force = process.argv.includes("--force");

  console.log(`\ntarget:  ${target}`);
  console.log(`host:    ${describe(url)}`);

  if (target === "production" && !process.argv.includes("--yes")) {
    fail(
      [
        "Refusing to write to production without --yes.",
        "",
        "  npm run db:reseed-job-posts -- --env=production --yes",
      ].join("\n"),
    );
  }

  const db = drizzle(neon(url), { schema });
  // Once the job posts have been synced with the Manual, Sync review owns them.
  if (await db.query.syncStates.findFirst({ where: eq(schema.syncStates.dataset, "job-posts"), columns: { dataset: true } })) {
    fail("Refused: the job posts are kept in sync with the Manual. Review differences in Settings → Sync review.");
  }
  const all = [...PARTY_JOB_POSTS, ...DARTY_JOB_POSTS];

  await db.delete(jobPostTemplates);
  await db.insert(jobPostTemplates).values(
    all.map((post, index) => ({
      area: post.area,
      name: post.name,
      brothersRequired: post.brothersRequired,
      brothersMax: post.brothersMax ?? post.brothersRequired,
      brothersNote: post.brothersNote ?? "",
      description: post.description,
      appliesTo: post.appliesTo,
      sortOrder: index,
    })),
  );
  console.log(
    `\ntemplates rebuilt: ${PARTY_JOB_POSTS.length} party, ${DARTY_JOB_POSTS.length} darty`,
  );

  if (!resnapshot) {
    console.log(
      [
        "",
        "Existing events keep the posts they were created with — that snapshot is",
        "deliberate, so a template edit never rewrites how a past event was staffed.",
        "New events pick this up automatically.",
        "",
        "To rebuild upcoming events too:",
        "  npm run db:reseed-job-posts -- --env=" +
          target +
          " --yes --resnapshot",
        "",
      ].join("\n"),
    );
    return;
  }

  // Only events that have not happened. A completed event's roster is history.
  // The house day: the UTC date says tonight's event is past from 8:00 PM.
  const today = houseDay();
  const upcoming = await db.query.events.findMany({
    where: and(gte(events.date, today), eq(events.status, "PLANNED")),
    columns: { id: true, name: true, date: true, type: true },
  });

  if (upcoming.length === 0) {
    console.log("\nno upcoming events to rebuild.\n");
    return;
  }

  const ids = upcoming.map((event) => event.id);
  const existing = await db.query.assignments.findMany({
    where: inArray(assignments.eventId, ids),
    columns: { id: true, eventId: true },
  });

  if (existing.length > 0 && !force) {
    const perEvent = new Map<string, number>();
    for (const row of existing) {
      perEvent.set(row.eventId, (perEvent.get(row.eventId) ?? 0) + 1);
    }
    fail(
      [
        `Refusing: ${existing.length} assignment(s) would be deleted.`,
        "",
        ...upcoming
          .filter((event) => perEvent.has(event.id))
          .map((event) => {
            const n = perEvent.get(event.id) ?? 0;
            return `  ${event.name} (${event.date}) — ${n} assignment${n === 1 ? "" : "s"}`;
          }),
        "",
        "Rebuilding an event's posts deletes the assignments on them. Export the",
        "roster first if you need it, then re-run with --force.",
      ].join("\n"),
    );
  }

  for (const event of upcoming) {
    const applicable = all.filter(
      (post) => post.appliesTo === event.type || post.appliesTo === "BOTH",
    );
    await db.delete(eventJobPosts).where(eq(eventJobPosts.eventId, event.id));
    await db.insert(eventJobPosts).values(
      applicable.map((post, index) => ({
        eventId: event.id,
        area: post.area,
        name: post.name,
        brothersRequired: post.brothersRequired,
        brothersMax: post.brothersMax ?? post.brothersRequired,
        brothersNote: post.brothersNote ?? "",
        description: post.description,
        sortOrder: index,
      })),
    );
    console.log(
      `rebuilt ${event.name} (${event.date}) — ${applicable.length} posts`,
    );
  }

  console.log(
    `\ndone. ${upcoming.length} upcoming event(s) rebuilt; past events untouched.\n`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
