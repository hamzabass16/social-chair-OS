/**
 * Change Log bookkeeping from the command line. Every command that records or
 * re-credits a change names its operator: script changes are never credited to
 * the term's chair.
 *
 *   npm run sync:change-log -- --env=preview list
 *   npm run sync:change-log -- --env=production apply --dataset=job-posts --key=<item> --reason="…" --operator=<email> [--yes]
 *   npm run sync:change-log -- --env=production credit --code=CL-XXXXXX --summary="…" --reason="…" --operator=<email> [--yes]
 *   npm run sync:change-log -- --env=production baseline --codes=CL-AAAAAA,CL-BBBBBB --operator=<email> [--yes]
 *   npm run sync:change-log -- --env=production add-standard --dataset=handover --file=<items.json> --reason="…" --operator=<email> [--yes]
 *   npm run sync:change-log -- --env=production amend-standard --dataset=runway --key=<item> --file=<fields.json> --reason="…" --operator=<email> [--yes]
 *   npm run sync:change-log -- --env=production repaste --codes=CL-AAAAAA,CL-BBBBBB --operator=<email> [--yes]
 *
 * `add-standard` adds items to an app-owned standard exactly as Settings →
 * Standards does: each owes the reason, and hands back the sentence for the
 * Manual's section and its Change Log line, which then wait in Sync review.
 * The file is a JSON array of each item's fields. `amend-standard` changes
 * one item the same way: the file is a JSON object of the fields that change.
 *
 * `baseline` closes changes made by the first agreed sync, which adopted the
 * document's existing wording: they are the baseline, not amendments, and owe
 * no Change Log line. Without --yes, production prints the plan only.
 */
import "./env";
import { connectionHost, connectionProblem } from "@/lib/connection-string";

import { readFileSync } from "node:fs";

const ENVIRONMENTS = { production: "DATABASE_URL_PRODUCTION", preview: "DATABASE_URL_PREVIEW" } as const;

function fail(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

async function main() {
  const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const target = arg("env") as keyof typeof ENVIRONMENTS | undefined;
  if (!target || !(target in ENVIRONMENTS)) fail("Give --env=preview or --env=production.");
  const url = process.env[ENVIRONMENTS[target]];
  if (!url) fail(`${ENVIRONMENTS[target]} is not set.`);
  const problem = connectionProblem(url, ENVIRONMENTS[target]);
  if (problem) fail(problem);
  // lib/db reads DATABASE_URL on import: point it at the target first.
  process.env.DATABASE_URL = url;
  const write = target === "preview" || process.argv.includes("--yes");
  const command = process.argv.slice(2).find((a) => !a.startsWith("--"));

  const { and, eq, inArray, isNull } = await import("drizzle-orm");
  const { db } = await import("@/lib/db");
  const { syncChanges } = await import("@/lib/db/schema");
  const { operatorByEmail } = await import("@/lib/operator");
  const { applyDocument, closeAsBaseline, lineOf, ownedSentence, saveOwnedItem, sectionWhere } = await import("@/lib/sync");
  const { findOwned } = await import("@/lib/owned-standards");

  console.log(`\ntarget:  ${target}\nhost:    ${connectionHost(url)}\nmode:    ${write ? "write" : "plan only — add --yes to write"}\n`);
  const open = () => db.query.syncChanges.findMany({ where: isNull(syncChanges.closedAs), orderBy: (c, { asc }) => [asc(c.createdAt)] });

  if (command === "list") {
    for (const c of await open()) console.log(`${c.code}  ${c.operatorName || "(no operator)"}  ${c.summary}  ·  ${c.reason}`);
    return;
  }

  const operator = command === "list" ? null : await operatorByEmail(arg("operator")).catch((error: Error) => fail(error.message));

  if (command === "baseline") {
    const codes = (arg("codes") ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    if (!codes.length) fail("Give --codes=CL-…,CL-…");
    const rows = await db.query.syncChanges.findMany({ where: and(inArray(syncChanges.code, codes), isNull(syncChanges.closedAs)) });
    const missing = codes.filter((code) => !rows.some((row) => row.code === code));
    if (missing.length) fail(`Not open, or no such code: ${missing.join(", ")}`);
    for (const row of rows) console.log(`close as baseline  ${row.code}  ${row.summary}`);
    console.log(`\nby: ${operator!.name}`);
    if (write) console.log(`\nclosed ${await closeAsBaseline(codes)} as the baseline, by ${operator!.name}.`);
    return;
  }

  if (command === "credit") {
    const code = arg("code");
    const summary = arg("summary")?.trim();
    const reason = arg("reason")?.trim();
    if (!code || !summary || !reason) fail("Give --code, --summary and --reason.");
    const row = await db.query.syncChanges.findFirst({ where: eq(syncChanges.code, code) });
    if (!row) fail(`No change ${code}.`);
    if (row.closedAs) fail(`${code} is already closed (${row.closedAs}); its Change Log line cannot change now.`);
    console.log(`before:  ${lineOf(row)}`);
    console.log(`after:   ${lineOf({ ...row, summary, reason, operatorName: operator!.name })}`);
    if (write) {
      await db.update(syncChanges).set({ summary, reason, operatorName: operator!.name, createdByUserId: operator!.userId }).where(eq(syncChanges.id, row.id));
      console.log("\nre-credited.");
    }
    return;
  }

  if (command === "apply") {
    const dataset = arg("dataset");
    const key = arg("key");
    if (!dataset || !key) fail("Give --dataset and --key.");
    if (!write) {
      console.log(`would apply the document's ${dataset} ${key}, credited to ${operator!.name}.`);
      return;
    }
    const result = await applyDocument(dataset, key, arg("reason") ?? null, operator!);
    if (!result.ok) fail(result.error);
    console.log(result.changeLog ? `applied. Change Log line:\n${result.changeLog}` : "applied. Nothing owed to the Change Log.");
    return;
  }

  if (command === "add-standard") {
    const dataset = arg("dataset");
    const file = arg("file");
    const reason = arg("reason")?.trim();
    if (!dataset || !file || !reason) fail("Give --dataset, --file (a JSON array of items' fields) and --reason.");
    const owned = findOwned(dataset);
    if (!owned) fail(`${dataset} is not an app-owned standard.`);
    const items = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>[];
    const present = await owned.readApp();
    for (const fields of items) {
      const summary = `${owned.describe(fields)} added`;
      const taken = present.some((item) => owned.describe(item.fields) === owned.describe(fields));
      console.log(`${taken ? "ALREADY THERE — skipped: " : "add to "}${owned.label}: ${summary}`);
      if (taken) continue;
      console.log(`  paste in ${sectionWhere(owned.sectionOf(fields))}:`);
      console.log((await ownedSentence(owned, null, fields)).split("\n").map((line) => `    ${line}`).join("\n"));
      console.log(`  Change Log: ${lineOf({ createdAt: new Date(), operatorName: operator!.name, summary, reason, code: "CL-??????" })}\n`);
    }
    if (!write) return;
    for (const fields of items) {
      if (present.some((item) => owned.describe(item.fields) === owned.describe(fields))) continue;
      const result = await saveOwnedItem(dataset, null, fields, reason, operator!);
      if (!result.ok) fail(result.error);
      console.log(`recorded: ${result.changeLog}`);
    }
    return;
  }

  if (command === "amend-standard") {
    const dataset = arg("dataset");
    const key = arg("key");
    const file = arg("file");
    const reason = arg("reason")?.trim();
    if (!dataset || !key || !file || !reason) fail("Give --dataset, --key, --file (a JSON object of the fields that change) and --reason.");
    const owned = findOwned(dataset);
    if (!owned) fail(`${dataset} is not an app-owned standard.`);
    const fields = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
    const before = (await owned.readApp()).find((item) => item.key === key);
    if (!before) fail(`${owned.label} has no item ${key}.`);
    const after = { ...before.fields, ...fields };
    console.log(`change in ${owned.label}: ${owned.describe(before.fields)}`);
    console.log(`  paste in ${sectionWhere(owned.sectionOf(after))}:`);
    console.log((await ownedSentence(owned, before.fields, after)).split("\n").map((line) => `    ${line}`).join("\n"));
    console.log(`  reason: ${reason}\n  by: ${operator!.name}\n`);
    if (!write) return;
    const result = await saveOwnedItem(dataset, key, fields, reason, operator!);
    if (!result.ok) fail(result.error);
    console.log(`recorded: ${result.changeLog}`);
    return;
  }

  if (command === "repaste") {
    // The paste text, rewritten from the item as it is now, for open changes recorded before the generator
    // learned to say "add" for a line the Manual never had, and to leave out the app's task format.
    const codes = (arg("codes") ?? "").split(",").map((c) => c.trim()).filter(Boolean);
    if (!codes.length) fail("Give --codes=CL-…,CL-…");
    const { lineInManual } = await import("@/lib/manual-sections");
    const { loadSyncedDocument } = await import("@/lib/drive-sync");
    const manual = (await loadSyncedDocument("manual"))?.content ?? "";
    const { isLogged } = await import("@/lib/sync-engine");
    for (const code of codes) {
      // A logged record is history: what was pasted stays what it said, even before a sync closes it.
      const any = await db.query.syncChanges.findFirst({ where: eq(syncChanges.code, code) });
      if (!any) fail(`There is no change ${code}.`);
      if (any.closedAs) fail(`${code} is closed (${any.closedAs}): its record is history, and repaste leaves it as it is.`);
      if (isLogged(manual, code)) fail(`${code} is already in the Manual's Change Log: what was pasted is the record, and repaste leaves it as it is.`);
      const row = any;
      const owned = findOwned(row.dataset);
      if (!owned) fail(`${code} is not a change to an app-owned standard.`);
      const item = (await owned.readApp()).find((candidate) => candidate.key === row.itemKey);
      if (!item) fail(`${code}: its item is no longer in the standard.`);
      // The item as it is now is the text to paste. A line the Manual has with its title is replaced; otherwise it is added.
      const present = lineInManual(manual, owned.sectionOf(item.fields), owned.titleOf(item.fields));
      const paste = owned.sentence(present ? item.fields : null, item.fields, present);
      console.log(`${code}  ${row.summary}\n  before:\n${(row.paste ?? "").split("\n").map((line) => `    ${line}`).join("\n")}\n  after:\n${paste.split("\n").map((line) => `    ${line}`).join("\n")}\n`);
      if (write && paste !== row.paste) await db.update(syncChanges).set({ paste }).where(eq(syncChanges.id, row.id));
    }
    console.log(write ? `rewritten, by ${operator!.name}.` : "plan only: add --yes to rewrite.");
    return;
  }

  fail("Commands: list · apply · credit · baseline · add-standard · amend-standard · repaste");
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
