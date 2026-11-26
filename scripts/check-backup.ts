/**
 * Every table in the schema is backed up, or left out on purpose. Fails if:
 *
 * - a table is in neither `BACKUP_TABLES` nor `NOT_BACKED_UP`: a new table is
 *   never missed silently again, as the event's posts and shifts once were;
 * - a table is in both lists, or a list names something that is not a table;
 * - a backed-up table comes before a backed-up table it references, so the
 *   restore would reject its rows on a foreign key;
 * - a backed-up column naming an operator cannot be null, so the restore could
 *   not clear an operator the target lacks;
 * - `planOperatorIds` keeps, moves or clears an operator id wrongly.
 *
 *   npm run check:backup
 */
import { is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";

import { BACKUP_RESPONSE_CAP_BYTES, BACKUP_TABLES, BACKUP_WINS, NOT_BACKED_UP, PHOTO_TABLES, photoFromFile, photoToFile, planOperatorIds, planReplacements, VERSION_TABLES, withinResponseCap } from "../lib/backup-tables";
import * as schema from "../lib/db/schema";

let failed = 0;
function ok(condition: boolean, what: string) {
  if (condition) return;
  failed++;
  console.error(`FAIL ${what}`);
}

const tables = new Map(
  Object.entries(schema).filter(([, value]) => is(value, PgTable)) as [string, PgTable][],
);
const names = new Map([...tables].map(([name, table]) => [table, name]));
const backedUp: readonly string[] = BACKUP_TABLES;
const photos: readonly string[] = PHOTO_TABLES;
const versions: readonly string[] = VERSION_TABLES;

for (const name of tables.keys()) {
  ok(
    backedUp.includes(name) || photos.includes(name) || versions.includes(name) || name in NOT_BACKED_UP,
    `${name} is neither backed up nor left out with a reason: add it to a list in lib/backup-tables.ts`,
  );
}
for (const name of [...backedUp, ...photos, ...versions, ...Object.keys(NOT_BACKED_UP)]) {
  ok(tables.has(name), `lib/backup-tables.ts names ${name}, which is not a table in the schema`);
}
for (const name of [...backedUp, ...photos, ...versions]) ok(!(name in NOT_BACKED_UP), `${name} is both backed up and left out`);
for (const name of photos) ok(!backedUp.includes(name), `${name} is in both the main backup and the photo file`);
for (const name of versions) ok(!backedUp.includes(name) && !photos.includes(name), `${name} is in the version file and another file`);
// A version depends on nothing: it can restore last, or alone.
for (const name of versions) {
  const table = tables.get(name);
  if (table) ok(getTableConfig(table).foreignKeys.length === 0, `${name} references another table, so the version file cannot restore alone`);
}
ok(new Set(backedUp).size === backedUp.length, "BACKUP_TABLES names a table twice");
for (const [name, reason] of Object.entries(NOT_BACKED_UP)) {
  ok(reason.trim().length > 0, `${name} is left out without a reason`);
}

// Restore order: a backed-up table comes after every backed-up table it references.
backedUp.forEach((name, position) => {
  const table = tables.get(name);
  if (!table) return;
  for (const key of getTableConfig(table).foreignKeys) {
    const target = names.get(key.reference().foreignTable);
    if (!target || target === name) continue;
    const at = backedUp.indexOf(target);
    ok(at === -1 || at < position, `${name} is restored before ${target}, which it references`);
  }
  for (const key of getTableConfig(table).foreignKeys) {
    const [column] = key.reference().columns;
    if (key.reference().foreignTable !== schema.users) continue;
    ok(!column.notNull, `${name}.${column.name} names an operator and cannot be null: a restore could not clear it`);
  }
});

// Photos are restored after the main file: everything they reference is in it.
for (const name of photos) {
  const table = tables.get(name);
  if (!table) continue;
  for (const key of getTableConfig(table).foreignKeys) {
    const target = names.get(key.reference().foreignTable);
    if (!target || target === "users") continue;
    ok(backedUp.includes(target), `${name} references ${target}, which the main backup does not hold`);
  }
  for (const key of getTableConfig(table).foreignKeys) {
    const [column] = key.reference().columns;
    if (key.reference().foreignTable !== schema.users) continue;
    ok(!column.notNull, `${name}.${column.name} names an operator and cannot be null: a restore could not clear it`);
  }
}

// Where a migration seeds a default, the backup's choice wins, and the plan names every value it replaces.
for (const name of Object.keys(BACKUP_WINS)) ok(backedUp.includes(name), `${name} wins on restore but is not backed up`);
{
  const rule = BACKUP_WINS.documentSettings!;
  const seeded = [{ slug: "equipment-reports", driveFileId: "seededDefaultFolderId00000", updatedAt: "2026-09-28" }];
  const saved = [
    { slug: "equipment-reports", driveFileId: "theChairsMovedFolderId0000", updatedAt: "2026-10-02" },
    { slug: "manual", driveFileId: "aReplacedManualDocId000000", updatedAt: "2026-10-01" },
  ];
  ok(
    JSON.stringify(planReplacements(saved, seeded, rule)) ===
      JSON.stringify([{ key: "equipment-reports", field: "driveFileId", from: "seededDefaultFolderId00000", to: "theChairsMovedFolderId0000" }]),
    "a chair's changed reports-folder link replaces the seeded default, and is listed; a row not here is inserted, not listed",
  );
  ok(planReplacements(saved.slice(0, 1), saved.slice(0, 1), rule).length === 0, "the same value is no replacement");
}

// A photo comes back from its file byte for byte.
{
  const image = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0, 255, 128, 7]);
  const thumb = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const row = { id: "p1", equipmentItemId: "e1", stockItemId: null, image, thumb, mime: "image/jpeg", width: 1280, height: 960, bytes: 14, isMain: true, createdByUserId: null, createdAt: new Date("2026-09-28T02:30:00.000Z") };
  const back = photoFromFile(JSON.parse(JSON.stringify(photoToFile(row))));
  ok(Buffer.compare(back.image, Buffer.from(image)) === 0 && Buffer.compare(back.thumb, Buffer.from(thumb)) === 0, "a photo's bytes come back from its file unchanged");
  ok(back.createdAt.getTime() === row.createdAt.getTime() && back.isMain && back.equipmentItemId === "e1", "and everything else about it");
}

// A decade fits in one download only because the documents' history is not in it.
{
  const manual = (year: number) => `# The Manual, year ${year}\n${"| 2027-09-01 | Br. Chair | Runway: Task reworded | Because. | CL-AAAAAA |\n".repeat(1400)}`; // ~115 KB, a Manual with a decade of Change Log
  const task = (i: number) => ({ id: `task${String(i).padStart(20, "0")}`, eventId: `event${String(i % 50).padStart(19, "0")}`, dayOffset: -(i % 15), timeOfDay: "17:00", title: "Confirm date and theme with the house, then the exec, then post it", detail: "A line of detail the runway carries for every task of every party, kept on the event.", dueAt: "2027-10-01T21:00:00.000Z", isHardDeadline: i % 7 === 0, isProvisional: false, link: null, isPost: false, sortOrder: i, done: true, ownerBrotherId: null, doneAt: "2027-10-01T21:00:00.000Z" });
  const decade = {
    tasks: Array.from({ length: 3000 }, (_, i) => task(i)),
    eventJobPosts: Array.from({ length: 650 }, (_, i) => ({ id: `post${String(i).padStart(20, "0")}`, eventId: `event${String(i % 50).padStart(19, "0")}`, area: "Door", name: "Standing outside door", brothersRequired: 2, brothersMax: 3, brothersNote: "4 at close", description: "Stand outside the door, count, and keep the line to the fence. Never let anyone in without a wristband.", sortOrder: i })),
    syncChanges: Array.from({ length: 220 }, (_, i) => ({ id: `change${String(i).padStart(18, "0")}`, dataset: "runway", itemKey: `t-${i}`, action: "AMEND", summary: "Runway: Task reworded (year, change)", reason: "Because the runway moved.", code: `CL-${String(i).padStart(6, "0")}`, operatorName: "Br. Chair", section: "runway", paste: "Paste this line into the Manual under the runway.", createdAt: "2027-09-01T00:00:00.000Z", loggedAt: "2027-09-02T00:00:00.000Z", closedAs: "LOGGED" })),
  };
  const withoutVersions = JSON.stringify(decade).length;
  // The sync keeps a version for every text the Manual has had: every pasted Change Log line is one. Six a year is a quiet decade.
  const withVersions = JSON.stringify({ ...decade, syncedDocumentVersions: Array.from({ length: 60 }, (_, i) => ({ id: `v${i}`, slug: "manual", content: manual(i), contentHash: "x", syncedAt: "2027-09-01T00:00:00.000Z" })) }).length;
  ok(withinResponseCap(withoutVersions), `ten years of events, posts and changes fit one download: ${(withoutVersions / 1_048_576).toFixed(2)} MB of ${(BACKUP_RESPONSE_CAP_BYTES / 1_048_576).toFixed(1)}`);
  ok(!withinResponseCap(withVersions), `with the Manual's versions in the file, six a year, they would not: ${(withVersions / 1_048_576).toFixed(2)} MB, which is why the history has a file of its own`);
  ok(withinResponseCap(JSON.stringify(Array.from({ length: 8 }, (_, i) => ({ id: `v${i}`, slug: "manual", content: manual(i) }))).length), "a page of eight Manual versions fits one response");
}

// Operators: kept when here, moved by email when signed in again, else cleared.
{
  const data = {
    events: [{ by: "same" }, { by: "old" }, { by: "gone" }, { by: null }],
  } as Record<string, Record<string, unknown>[]>;
  const plan = planOperatorIds(
    data,
    { events: ["by"] },
    [
      { id: "old", email: "Chair@Example.com" },
      { id: "gone", email: "former@example.com" },
    ],
    [
      { id: "same", email: "viewer@example.com" },
      { id: "new", email: "chair@example.com" },
    ],
  );
  ok(
    JSON.stringify(data.events.map((row) => row.by)) === JSON.stringify(["same", "new", null, null]),
    "planOperatorIds keeps an id that is here, moves one by email, clears the rest",
  );
  ok(
    JSON.stringify(plan) ===
      JSON.stringify({ changes: [{ column: "events.by", moved: 1, cleared: 1 }], clearedFor: ["former@example.com"] }),
    "planOperatorIds reports each moved and cleared reference",
  );
}

if (failed > 0) {
  console.error(`\n${failed} backup check${failed === 1 ? "" : "s"} failed.`);
  process.exit(1);
}
console.log(
  `check:backup: all passed (${backedUp.length} tables backed up in restore order, ${photos.length} in the photo file, ${versions.length} in the version file, ${Object.keys(NOT_BACKED_UP).length} left out with a reason)`,
);
