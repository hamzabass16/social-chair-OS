/**
 * What a backup holds, in the order a restore writes it back.
 *
 * One list for both, so the export and the restore cannot drift: they were two
 * lists once, and the tables `assignment` points at were in neither, so a
 * restore into an empty database lost every assignment on a foreign key.
 *
 * **Order is the restore's:** a row is rejected when what it references is
 * missing, so every table comes after the backed-up tables it points at.
 * `check:backup` fails when a table is out of order, and when a table in the
 * schema is in neither this list nor `NOT_BACKED_UP`.
 *
 * Pure, with no database import, so the check can read it.
 */
export const BACKUP_TABLES = [
  "brothers",
  // Created in Settings → Terms; events, handovers and ideas name them.
  "terms",
  "allowedEmails",
  "accessRequests",
  // Events for their AP password history and status, which exist nowhere else.
  "events",
  // After events: a ban can name the event it followed.
  "bannedPeople",
  // The event's snapshots of the standard, edited per event: posts, pricing,
  // shifts. Posts and shifts before the assignments that point at them.
  "eventJobPosts",
  "eventPricingRules",
  // A party's tactics: the bet, the verdict and the reason. The log the next
  // chairs learn from, and nothing re-creates it. After events, which it names.
  "tactics",
  "shifts",
  "tasks",
  "assignments",
  "eventMetricOverrides",
  "handoverProgress",
  // Who walked the egress route and ran the drills, and when. Irreplaceable.
  "preDoorsChecks",
  "chaseOwners",
  // The stock ledger: purchases and counts nobody can reconstruct.
  "stockItems",
  "stockMovements",
  // The house's equipment and every change to it, and the rental shop
  // list: app-owned since the equipment docs were retired. Nothing re-syncs them.
  "equipmentItems",
  "equipmentChanges",
  "rentalRequirements",
  // The chair's list of idea areas: data he extends. Before the ideas tagged with them.
  "ideaAreas",
  // Summertime Planning. `db:reseed-ideas` rebuilds the board from the
  // Manual, but not a status, tag, owner or credited term set since.
  "ideas",
  "summerProgress",
  "meetingNotes",
  "termPlans",
  // Who holds each account, every handover and when each step was done, the
  // Greens an ADMIN approved or denied, and who runs each integration.
  // Accounts before the handover items that point at them.
  "externalAccounts",
  "handovers",
  "handoverItems",
  "greensEntries",
  "integrations",
  // When each promotion went out: what the post-effect measure learns from.
  // After events and tasks, which a post names.
  "eventPosts",
  // An event's own checklist, once edited: the standard re-seeds, this does not.
  "eventPreDoorsItems",
  // The chair's own metric definitions.
  "customMetrics",
  // The standards edited in Settings → Standards: the runway, the posts, the
  // risk calls, the tariff. The seed writes the Manual's version, not the
  // edits the Change Log records, so these are backed up, not re-seeded.
  "taskTemplates",
  "jobPostTemplates",
  "riskCalls",
  "pricingRuleTemplates",
  // The sync engine: the app's standards, the last agreed version of each,
  // every justified change, each Manual section acknowledged as needing no
  // app change, and any Drive id changed in Settings.
  "standardItems",
  "syncStates",
  "syncChanges",
  "seedBaselines",
  "documentSettings",
  // Chairs removed from the chain on purpose, with the reason. References users; nothing references it.
  "footprintChairRemovals",
] as const;

export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Every other table in the schema, and why it is left out. `check:backup` reads this. */
export const NOT_BACKED_UP: Record<string, string> = {
  settings:
    "a singleton, re-created at first sign-in; a restored copy would be a second row. Its chair's decisions travel as the file's `settings`, which restore fills in",
  syncedDocuments: "the current copy of each document re-syncs from Drive; its history is backed up",
  users:
    "operators are re-created at sign-in against the allowlist, which is backed up; a restored row without its Auth.js account would refuse Google sign-in (OAuthAccountNotLinked). Each operator's id and email travel as the file's `operators`: see `planOperatorIds`",
  accounts: "Auth.js sign-in links, holding OAuth tokens; re-created at sign-in",
  sessions: "Auth.js sessions: short-lived secrets",
  verificationTokens: "Auth.js tokens: short-lived secrets",
  rateLimits: "counters for a time window that has passed",
  pushSubscriptions: "bound to a device and holding push keys; re-created by turning notifications on",
  guests: "rebuilt from context/guestlists by db:import-history, and full of guests' emails",
  eventMetrics: "recomputed from the guests on import",
  triageDecisions: "throughput timings that point at guests, which rebuild under new ids",
};

export type Operator = { id: string; email: string };

/**
 * Points every operator reference in a backup at an operator the target has.
 *
 * Operators are not restored, so a row naming one who has not signed in to
 * the target would fail its foreign key and stop the restore partway. An id
 * the target has stays; an id whose email has signed in again under a new id
 * is moved to it; any other is cleared, and every such column is nullable
 * (`check:backup`). Rewrites `data` in place, and returns what it changed, per
 * column, so the plan can print it before anything is written.
 *
 * `columns` names, per table, the columns that reference an operator.
 */
export function planOperatorIds(
  data: Record<string, Record<string, unknown>[]>,
  columns: Record<string, string[]>,
  inFile: Operator[],
  here: Operator[],
) {
  const kept = new Set(here.map((operator) => operator.id));
  const byEmail = new Map(here.map((operator) => [operator.email.toLowerCase(), operator.id]));
  const moved = new Map<string, string>();
  const emails = new Map<string, string>();
  for (const operator of inFile) {
    emails.set(operator.id, operator.email);
    const id = byEmail.get(operator.email.toLowerCase());
    if (id) moved.set(operator.id, id);
  }

  const changes: { column: string; moved: number; cleared: number }[] = [];
  const clearedFor = new Set<string>();
  for (const [table, names] of Object.entries(columns)) {
    for (const name of names) {
      let movedHere = 0;
      let clearedHere = 0;
      for (const row of data[table] ?? []) {
        const id = row[name];
        if (typeof id !== "string" || kept.has(id)) continue;
        const to = moved.get(id);
        if (to) {
          row[name] = to;
          movedHere++;
        } else {
          row[name] = null;
          clearedHere++;
          clearedFor.add(emails.get(id) ?? `an operator missing from the file (${id})`);
        }
      }
      if (movedHere + clearedHere > 0) {
        changes.push({ column: `${table}.${name}`, moved: movedHere, cleared: clearedHere });
      }
    }
  }
  return { changes, clearedFor: [...clearedFor] };
}

/**
 * Photos travel in a file of their own, beside the main backup: hundreds of
 * kilobytes each, they would make the main file slow to take and to read. They
 * are restored after it, since each belongs to an equipment or stock item the
 * main file holds. `check:backup` counts them as covered, and holds that order.
 */
export const PHOTO_TABLES = ["itemPhotos"] as const;

/** Bumped when the photo file's shape changes, so restore can refuse politely. */
export const PHOTO_BACKUP_FORMAT = 1;

/**
 * What each Drive document said, version by version: the current copy re-syncs
 * from Drive, the history does not. A Manual version is the whole Manual, and
 * every pasted Change Log line makes one, so in the main file they took it past
 * what one download can carry within a few years. They travel in a third file,
 * paged like the photos, restored by `db:restore -- --versions=`. Keyed by
 * slug, no reference, so they restore last and depend on nothing.
 */
export const VERSION_TABLES = ["syncedDocumentVersions"] as const;

/** Bumped when the version file's shape changes, so restore can refuse politely. */
export const VERSION_BACKUP_FORMAT = 1;

/**
 * Vercel serves a function's response only up to 4.5 MB, and the main backup
 * is one response. Past this the download is refused with what to do instead,
 * rather than failing with Vercel's own page after the button has been pressed.
 * Under it by a margin, since the JSON is compact and the check is on the body.
 */
export const BACKUP_RESPONSE_CAP_BYTES = 4_000_000;

export function withinResponseCap(bytes: number) {
  return bytes <= BACKUP_RESPONSE_CAP_BYTES;
}

/** A photo as its file holds it: the bytes as base64, the time as ISO text. */
export type PhotoFileRow = {
  id: string;
  equipmentItemId: string | null;
  stockItemId: string | null;
  image: string;
  thumb: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  isMain: boolean;
  createdByUserId: string | null;
  createdAt: string;
};

type PhotoRow = Omit<PhotoFileRow, "image" | "thumb" | "createdAt"> & { image: Uint8Array; thumb: Uint8Array; createdAt: Date };

export function photoToFile(row: PhotoRow): PhotoFileRow {
  return { ...row, image: Buffer.from(row.image).toString("base64"), thumb: Buffer.from(row.thumb).toString("base64"), createdAt: row.createdAt.toISOString() };
}

export function photoFromFile(row: PhotoFileRow) {
  return { ...row, image: Buffer.from(row.image, "base64"), thumb: Buffer.from(row.thumb, "base64"), createdAt: new Date(row.createdAt) };
}

/**
 * Tables where the backup's row replaces the one already here under the same
 * key, rather than being skipped. A migration seeds defaults into these (the
 * reports folder's link, since 0036), so on a fresh database the default is
 * there first; a chair's changed link or Drive id must win over it. Each table
 * names its key and the fields that are the chair's choice.
 */
export const BACKUP_WINS: Partial<Record<(typeof BACKUP_TABLES)[number], { key: string; fields: string[] }>> = {
  documentSettings: { key: "slug", fields: ["driveFileId"] },
};

/** What the backup would change here: each row under the same key whose chosen fields differ. */
export function planReplacements(saved: Record<string, unknown>[], here: Record<string, unknown>[], rule: { key: string; fields: string[] }) {
  const current = new Map(here.map((row) => [String(row[rule.key]), row]));
  const changes: { key: string; field: string; from: unknown; to: unknown }[] = [];
  for (const row of saved) {
    const existing = current.get(String(row[rule.key]));
    if (!existing) continue; // not here: inserted, not replaced
    for (const field of rule.fields) {
      if (existing[field] !== row[field]) changes.push({ key: String(row[rule.key]), field, from: existing[field], to: row[field] });
    }
  }
  return changes;
}
