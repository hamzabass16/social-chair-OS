/**
 * Equipment kept in the app: how each recorded change moves an item, the pull
 * list, the equipment and stock report's contents, and the two Drive docs gone
 * without an alert.
 *
 *   npm run check:equipment
 */
import { applyChange, pullList, type EquipmentItem } from "../lib/equipment";
import { equipmentReport, reportFilename, type ReportInput } from "../lib/equipment-report";
import { pdfSafe } from "../lib/plan-pdf";
import { DRIVE_FOLDERS, driveFolderUrl, liveReplacements, REFERENCE_DOCS } from "../lib/reference/documents";
import { TASK_LINKS } from "../lib/seed-data/task-templates";
import { COVERED } from "../lib/sync-coverage";
import { SYNC_NOTES } from "../lib/sync-notes";

let failed = 0;
let checks = 0;
function is(actual: unknown, expected: unknown, what: string) {
  checks++;
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  failed++;
  console.error(`FAIL ${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
const state = (r: ReturnType<typeof applyChange>) => (r.ok ? r.state : r.error);

/* ── The history: what each change leaves an item at ─────────────────────── */
const stages = { quantity: 2, condition: "GOOD" as const };
is(state(applyChange(stages, { kind: "ADDED", quantity: 1 })), { quantity: 3, condition: "GOOD" }, "added: the count goes up");
is(state(applyChange(stages, { kind: "USED", quantity: 2 })), { quantity: 0, condition: "GOOD" }, "used up: the count goes down, the item is still good");
is(state(applyChange(stages, { kind: "BROKEN", quantity: 1 })), { quantity: 1, condition: "GOOD" }, "one of two broken: one usable left, still good");
is(state(applyChange(stages, { kind: "BROKEN", quantity: 2 })), { quantity: 0, condition: "BROKEN" }, "every one broken: the item is broken");
is(state(applyChange(stages, { kind: "LOST", quantity: 2 })), { quantity: 0, condition: "LOST" }, "every one lost: the item is lost");
is(state(applyChange(stages, { kind: "RECOUNTED", quantity: 5 })), { quantity: 5, condition: "GOOD" }, "recounted: the count is what was found");
is(state(applyChange({ quantity: 0, condition: "LOST" }, { kind: "ADDED", quantity: 2 })), { quantity: 2, condition: "GOOD" }, "new ones added to a lost item: good again");
is(state(applyChange({ quantity: 0, condition: "BROKEN" }, { kind: "RECOUNTED", quantity: 1 })), { quantity: 1, condition: "GOOD" }, "one found working at a recount: good again");
is(state(applyChange({ quantity: 0, condition: "BROKEN" }, { kind: "RECOUNTED", quantity: 0 })), { quantity: 0, condition: "BROKEN" }, "a recount of none keeps it broken");
is(state(applyChange({ quantity: null, condition: "GOOD" }, { kind: "BROKEN", quantity: 0 })), { quantity: null, condition: "BROKEN" }, "never counted, reported broken: the item is broken, the count still unknown");
is(state(applyChange({ quantity: null, condition: "GOOD" }, { kind: "ADDED", quantity: 3 })), { quantity: 3, condition: "GOOD" }, "never counted, three added: three");
is(applyChange({ quantity: null, condition: "GOOD" }, { kind: "USED", quantity: 1 }).ok, false, "used from an unknown count: refused, recount first");
is(applyChange(stages, { kind: "USED", quantity: 3 }).ok, false, "more used than recorded: refused");
is(applyChange(stages, { kind: "LOST", quantity: 3 }).ok, false, "more lost than recorded: refused");
is(applyChange(stages, { kind: "ADDED", quantity: 0 }).ok, false, "nothing added: refused");
is(applyChange(stages, { kind: "RECOUNTED", quantity: -1 }).ok, false, "a negative count: refused");
is(applyChange(stages, { kind: "RECOUNTED", quantity: 1.5 }).ok, false, "a fraction: refused");

/* ── The pull list: General plus the theme; rent only what the house lacks ── */
const house = (name: string, theme: string, quantity: number | null, location: string | null = "Basement"): EquipmentItem => ({ source: "IN_HOUSE", name, theme, storageLocation: location, quantity, qtyOneFloor: null, qtyTwoFloor: null });
const rent = (name: string, one: number | null, two: number | null): EquipmentItem => ({ source: "RENTAL", name, theme: null, storageLocation: null, quantity: null, qtyOneFloor: one, qtyTwoFloor: two });
const all = [house("Curved Stages", "General", 2), house("Foam Cannons", "Masquerade", 1), house("Party Lights", "General", null, null), rent("Subwoofer", 1, 1), rent("Speakers", null, 2)];
const masquerade = pullList(all, { floors: "TWO", theme: "Masquerade" });
is(masquerade.fromHouse.map((l) => l.name), ["Curved Stages", "Foam Cannons", "Party Lights"], "General and the theme's own items are pulled");
is(pullList(all, { floors: "TWO", theme: "Halloween Night" }).fromHouse.map((l) => l.name).includes("Foam Cannons"), false, "another theme's are not");
is(masquerade.toRent.map((l) => [l.name, l.need, l.rent]), [["Subwoofer", 1, 1], ["Speakers", 2, 2]], "two floors: both rented");
is(pullList(all, { floors: "ONE", theme: null }).toRent.map((l) => l.name), ["Subwoofer"], "one floor: only what one floor needs");
is(pullList([...all, house("Subwoofer", "General", 1)], { floors: "ONE", theme: null }).toRent.map((l) => l.rent), [0], "owned in the house: nothing to rent");

/* ── The report ──────────────────────────────────────────────────────────── */
const input: ReportInput = {
  // 10:30 PM at the house on the 27th: already the 28th in UTC.
  generatedAt: "2026-09-28T02:30:00.000Z",
  generatedBy: "Alex Example",
  stock: [
    { name: "House vodka, 1.75 L", category: "SPIRIT", unit: "ML", purchaseUnit: "bottle", unitSize: 1750, product: "vodka-1750", onHand: 1750 + 400, lastCountAt: "2026-09-20T03:00:00.000Z" },
    { name: "Soda, 2 L", category: "MIXER", unit: "ML", purchaseUnit: "bottle", unitSize: 2000, product: null, onHand: 4000, lastCountAt: null },
    { name: "Fruit punch, 2 L", category: "MIXER", unit: "ML", purchaseUnit: "bottle", unitSize: 2000, product: null, onHand: 40_000, lastCountAt: null },
    { name: "Cups", category: "SUPPLY", unit: "COUNT", purchaseUnit: "cup", unitSize: 1, product: null, onHand: 240, lastCountAt: null },
    { name: "Green tape", category: "SUPPLY", unit: "COUNT", purchaseUnit: "roll", unitSize: 1, product: null, onHand: 0, lastCountAt: null },
    { name: "Markers", category: "SUPPLY", unit: "COUNT", purchaseUnit: "marker", unitSize: 1, product: null, onHand: -2, lastCountAt: null },
  ],
  equipment: [
    { name: "Curved Stages", theme: "General", quantity: 2, location: "Basement", condition: "GOOD", photoId: null, lastChange: null },
    { name: "Party Lights", theme: "General", quantity: 0, location: null, condition: "BROKEN", photoId: null, lastChange: { kind: "BROKEN", quantity: 4, at: "2026-09-26T05:00:00.000Z" } },
    { name: "Metal Barriers", theme: "General", quantity: 1, location: "Attic", condition: "GOOD", photoId: null, lastChange: { kind: "LOST", quantity: 1, at: "2026-09-26T05:00:00.000Z" } },
    { name: "Foam Cannons", theme: "Masquerade", quantity: null, location: "Attic", condition: "LOST", photoId: null, lastChange: null },
    { name: "Speakers", theme: "General", quantity: 1, location: "Basement", condition: "WORN", photoId: null, lastChange: null },
  ],
  rentals: [
    { name: "Subwoofer", qtyOneFloor: 1, qtyTwoFloor: 1 },
    { name: "Speakers", qtyOneFloor: null, qtyTwoFloor: 2 },
  ],
};
const report = equipmentReport(input);
is(report.stamp, "Generated 27 September 2026, 10:30 PM by Alex Example", "stamped with the house's date and time, and who made it");
is(report.filename, "2026-09-27 Equipment & Stock Report.pdf", "the file name starts with the house's date, so the folder sorts by it");
is(reportFilename("2026-09-27T12:00:00.000Z"), "2026-09-27 Equipment & Stock Report.pdf", "midday: the same date");
is(report.flags, [
  "Party Lights: broken.",
  "Metal Barriers: 1 lost on 26 Sep 2026; 1 left.",
  "Foam Cannons (Masquerade): lost.",
  "Speakers: the house has 1; a two-floor party needs 2. Rent the difference.",
  // 5 batches × 600 mL of alcohol, against 2,150 mL of 45% on hand; Grain spirit holds 712.5 mL a bottle.
  "Spirits: 2,033 mL of alcohol short of a two-floor party (5 batches), about 3 bottles of Grain spirit.",
  // 6 batches × 4 L of Soda, in 2 L bottles.
  "Soda: 2 bottles; a two-floor party needs 10.",
  "Green tape: none left.",
  "Markers: the ledger is below zero. Recount it.",
], "broken, lost, and short of a two-floor party, flagged first");
is(report.stock.rows[0], ["House vodka, 1.75 L", "Spirit", "1 bottle + 400 mL", "19 Sep 2026"], "stock in natural units, with its last count on the house's date");
is(report.stock.rows.find((row) => row[0] === "Cups"), ["Cups", "Supply", "240 cups", "Never counted"], "a count never made says so");
is(report.stock.rows.map((row) => row[1]), ["Spirit", "Mixer", "Mixer", "Supply", "Supply", "Supply"], "spirits, then mixers, then supplies");
is(report.equipment.head, ["Item", "Theme", "Quantity", "Location", "Condition"], "equipment: quantity, location and condition");
is(report.equipment.rows[0], ["Curved Stages", "General", "2", "Basement", "Good"], "General first");
is(report.equipment.rows.find((row) => row[0] === "Party Lights"), ["Party Lights", "General", "0", "Not recorded", "Broken"], "a missing location says so");
is(report.equipment.rows.at(-1), ["Foam Cannons", "Masquerade", "Unknown", "Attic", "Lost"], "then each theme; an unknown count is not zero");
is(report.rentals.rows, [["Speakers", "—", "2"], ["Subwoofer", "1", "1"]], "the rental list by scale; not needed is a dash");
const covered = equipmentReport({ ...input, stock: [], equipment: [input.equipment[0]], rentals: [] });
is(covered.flags, [], "nothing wrong: nothing flagged");
// Greek letters and symbols print, as on the plan PDF.
is(pdfSafe("ΣΧ · T−14 → Hallway guard"), "SChi · T-14 -> Hallway guard", "Greek letters and symbols map to what Helvetica can print");

/* ── The Drive docs, gone ────────────────────────────────────────────────── */
const retired = ["equipment-in-house", "equipment-rental"];
is(REFERENCE_DOCS.filter((doc) => retired.includes(doc.slug)).map((doc) => doc.slug), [], "neither doc is read, synced or listed in Settings → Documents");
is((COVERED as readonly string[]).filter((key) => retired.includes(key)), [], "neither is a mirrored standard in Sync review");
is(Object.keys(SYNC_NOTES).filter((key) => retired.includes(key)), [], "no note to keep in either doc");
is((TASK_LINKS as readonly string[]).includes("equipment-doc"), false, "no task links to a Drive doc");
const rows = [
  { slug: "equipment-in-house", replacementReason: "In-house equipment is in the Drive trash." },
  { slug: "equipment-rental", replacementReason: "the rental shop rentals has been moved out of the Social Chair folder." },
  { slug: "manual", replacementReason: "The Manual is in the Drive trash." },
];
is(liveReplacements(rows).map((row) => row.slug), ["manual"], "a retired doc trashed raises no alert; a live one still does");

/* ── The reports folder: linked, never synced ────────────────────────────── */
is(DRIVE_FOLDERS.map((folder) => folder.slug), ["equipment-reports"], "the reports folder is a linked folder");
is(REFERENCE_DOCS.some((doc) => doc.slug === "equipment-reports"), false, "and never a synced document");
is(driveFolderUrl("YOUR_DRIVE_ID"), "https://drive.google.com/drive/folders/YOUR_DRIVE_ID", "a folder's link from its id");

if (failed > 0) {
  console.error(`\n${failed} of ${checks} equipment checks failed.`);
  process.exit(1);
}
console.log(`check:equipment: all passed (${checks} assertions)`);
