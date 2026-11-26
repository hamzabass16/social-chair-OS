/**
 * Rebuilds the task templates from `lib/seed-data/task-templates.ts`, and
 * merges the change into events that have not happened yet.
 *
 *   npm run db:reseed-tasks -- --env=preview
 *   npm run db:reseed-tasks -- --env=production          (prints the plan)
 *   npm run db:reseed-tasks -- --env=production --yes    (writes it)
 *
 * `db:seed` cannot do this: it fills the template table only when it is empty.
 *
 * **Upcoming events are merged, never rebuilt.** Unlike job posts, a task
 * carries a done state and an owner someone set by hand, so rebuilding would
 * throw work away. For each upcoming event, a task the template list renames
 * (`RENAMED_TASKS`) is renamed in place; a template the event lacks is added; a
 * task that matches a template gets its link. Nothing is deleted, and past
 * events are not touched.
 */
import "./env";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { neon } from "@neondatabase/serverless";
import { and, eq, gte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "@/lib/db/schema";
import { events, taskTemplates, tasks } from "@/lib/db/schema";
import { RENAMED_TASKS, taskTemplateRows } from "@/lib/seed-data/task-templates";
import { houseDay, resolveDueAt } from "@/lib/timeline";

const ENVIRONMENTS = {
  production: "DATABASE_URL_PRODUCTION",
  preview: "DATABASE_URL_PREVIEW",
} as const;

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

async function main() {
  const target = process.argv.find((arg) => arg.startsWith("--env="))?.split("=")[1];
  if (!target || !(target in ENVIRONMENTS)) {
    fail("Usage: npm run db:reseed-tasks -- --env=preview|production [--yes]");
  }
  const url = process.env[ENVIRONMENTS[target as keyof typeof ENVIRONMENTS]];
  if (!url) fail(`${ENVIRONMENTS[target as keyof typeof ENVIRONMENTS]} is not set.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target as keyof typeof ENVIRONMENTS]);
  if (problem) fail(problem);
  const write = target === "preview" || process.argv.includes("--yes");

  console.log(`\ntarget:  ${target}`);
  console.log(`host:    ${connectionHost(url)}`);
  console.log(`mode:    ${write ? "write" : "plan only — add --yes to write"}\n`);

  const db = drizzle(neon(url), { schema });
  // Code seeds a fresh install only. Once the runway has been changed in the
  // app, the app holds the working copy and this command must not overwrite it.
  if (await db.query.syncChanges.findFirst({ where: eq(schema.syncChanges.dataset, "runway"), columns: { id: true } })) {
    fail("Refused: the runway has been edited in the app, which now holds the working copy. Change it in Settings → Standards.");
  }
  const rows = taskTemplateRows();

  const upcoming = await db.query.events.findMany({
    // The house day: from 8:00 PM the UTC date calls tonight's event past.
    where: and(gte(events.date, houseDay()), eq(events.status, "PLANNED")),
    columns: { id: true, name: true, date: true, type: true },
    with: { tasks: true },
  });

  type Change =
    | { kind: "rename"; id: string; from: string; to: string; link: string | null; detail: string | null }
    | { kind: "link"; id: string; title: string; link: string }
    | { kind: "add"; event: (typeof upcoming)[number]; row: (typeof rows)[number] };
  const changes: { event: string; change: Change }[] = [];

  for (const event of upcoming) {
    const templates = rows.filter((row) => row.appliesTo === event.type);
    const titles = new Set(event.tasks.map((task) => `${task.dayOffset}|${task.title}`));

    for (const task of event.tasks) {
      const renamed = RENAMED_TASKS[task.title];
      if (!renamed) continue;
      const template = templates.find((row) => row.title === renamed);
      changes.push({
        event: event.name,
        change: { kind: "rename", id: task.id, from: task.title, to: renamed, link: template?.link ?? null, detail: template?.detail ?? task.detail },
      });
      titles.add(`${task.dayOffset}|${renamed}`);
    }

    for (const row of templates) {
      const existing = event.tasks.find((task) => task.dayOffset === row.dayOffset && task.title === row.title);
      if (existing) {
        if (row.link && existing.link !== row.link) {
          changes.push({ event: event.name, change: { kind: "link", id: existing.id, title: row.title, link: row.link } });
        }
      } else if (!titles.has(`${row.dayOffset}|${row.title}`)) {
        changes.push({ event: event.name, change: { kind: "add", event, row } });
      }
    }
  }

  console.log(`templates: ${rows.length} (${rows.filter((r) => r.appliesTo === "PARTY").length} party, ${rows.filter((r) => r.appliesTo === "DARTY").length} darty)`);
  console.log(`upcoming events: ${upcoming.length}`);
  for (const { event, change } of changes) {
    if (change.kind === "rename") console.log(`  ${event}: rename "${change.from}" → "${change.to}"`);
    if (change.kind === "link") console.log(`  ${event}: link "${change.title}" → ${change.link}`);
    if (change.kind === "add") console.log(`  ${event}: add ${change.row.dayOffset > 0 ? "T+" : "T−"}${Math.abs(change.row.dayOffset)} "${change.row.title}"`);
  }
  if (changes.length === 0) console.log("  no changes to upcoming events");

  if (!write) {
    console.log("\nnothing written. Re-run with --yes to apply.\n");
    return;
  }

  await db.delete(taskTemplates);
  await db.insert(taskTemplates).values(rows);

  for (const { change } of changes) {
    if (change.kind === "rename") {
      await db.update(tasks).set({ title: change.to, link: change.link, detail: change.detail }).where(eq(tasks.id, change.id));
    } else if (change.kind === "link") {
      await db.update(tasks).set({ link: change.link }).where(eq(tasks.id, change.id));
    } else {
      const { event, row } = change;
      await db.insert(tasks).values({
        eventId: event.id,
        dayOffset: row.dayOffset,
        timeOfDay: row.timeOfDay,
        title: row.title,
        detail: row.detail,
        dueAt: resolveDueAt(event.date, row.dayOffset, row.timeOfDay),
        isHardDeadline: row.isHardDeadline,
        isProvisional: row.isProvisional,
        link: row.link,
        isPost: row.isPost,
        // After the event's existing tasks on that day.
        sortOrder: 1_000 + row.sortOrder,
      });
    }
  }
  console.log(`\ndone. templates rebuilt; ${changes.length} change(s) to upcoming events; past events untouched.\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
