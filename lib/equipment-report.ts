import { alcoholNeededMl, DEFAULTS, mixerBottles, MIXER_BOTTLE_ML, PRODUCTS, type ProductId } from "@/lib/beverage";
import { CHANGE_LABEL, CONDITION_LABEL, type EquipmentChangeKind, type EquipmentCondition } from "@/lib/equipment";
import { formatStock } from "@/lib/stock";
import { houseDateOf, houseTime } from "@/lib/timeline";

/*
 * The equipment and stock report: what the house has, saved to the Drive
 * folder after every party so the Manual still has a list when the app is
 * down. Pure — the PDF only lays it out, and `npm run check:equipment` reads
 * the same contents.
 */

export type ReportStock = {
  name: string;
  category: "SPIRIT" | "MIXER" | "SUPPLY";
  unit: "ML" | "COUNT";
  purchaseUnit: string;
  unitSize: number;
  product: string | null;
  onHand: number;
  lastCountAt: string | null;
};

export type ReportEquipment = {
  name: string;
  theme: string;
  quantity: number | null;
  location: string | null;
  condition: EquipmentCondition;
  /** The main photo, for the report's thumbnail; null when there is none. */
  photoId: string | null;
  /** The latest change that moved the count, for a partial breakage or loss. */
  lastChange: { kind: EquipmentChangeKind; quantity: number | null; at: string } | null;
};

export type ReportRental = { name: string; qtyOneFloor: number | null; qtyTwoFloor: number | null };

export type ReportInput = {
  generatedAt: string;
  generatedBy: string;
  stock: ReportStock[];
  equipment: ReportEquipment[];
  rentals: ReportRental[];
};

const CATEGORY: Record<ReportStock["category"], string> = { SPIRIT: "Spirit", MIXER: "Mixer", SUPPLY: "Supply" };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const day = (iso: string) => houseTime(iso, "d MMM yyyy");

/**
 * What needs attention, first on the page: equipment broken or lost, the house
 * short of a two-floor party's need, and stock that would not cover one.
 */
export function reportFlags(input: Pick<ReportInput, "stock" | "equipment" | "rentals">): string[] {
  const flags: string[] = [];

  for (const item of input.equipment) {
    const label = item.theme === "General" ? item.name : `${item.name} (${item.theme})`;
    if (item.condition === "BROKEN" || item.condition === "LOST") {
      flags.push(`${label}: ${CONDITION_LABEL[item.condition].toLowerCase()}.`);
    } else if (item.lastChange && (item.lastChange.kind === "BROKEN" || item.lastChange.kind === "LOST")) {
      flags.push(`${label}: ${item.lastChange.quantity ?? "some"} ${CHANGE_LABEL[item.lastChange.kind].toLowerCase()} on ${day(item.lastChange.at)}; ${item.quantity ?? "an unknown number"} left.`);
    }
  }

  // Where the house keeps what a party also rents, it must cover a two-floor party or the rest is rented.
  const owned = new Map(input.equipment.map((item) => [item.name.toLowerCase(), item]));
  for (const rental of input.rentals) {
    const item = owned.get(rental.name.toLowerCase());
    if (!item || rental.qtyTwoFloor === null || (item.quantity ?? 0) >= rental.qtyTwoFloor) continue;
    flags.push(`${item.name}: the house has ${item.quantity ?? "an unknown number"}; a two-floor party needs ${rental.qtyTwoFloor}. Rent the difference.`);
  }

  const batches = DEFAULTS.TWO.batches;
  const spirits = input.stock.filter((s) => s.category === "SPIRIT" && s.product && s.product in PRODUCTS);
  if (spirits.length) {
    const alcohol = spirits.reduce((sum, s) => sum + Math.max(0, s.onHand) * PRODUCTS[s.product as ProductId].abv, 0);
    const short = alcoholNeededMl(batches) - alcohol;
    if (short > 0.5) {
      const grain = PRODUCTS["grain-750"];
      const bottles = Math.ceil(short / (grain.volumeMl * grain.abv) - 1e-9);
      flags.push(`Spirits: ${Math.round(short).toLocaleString("en-CA")} mL of alcohol short of a two-floor party (${batches} batches), about ${plural(bottles, "bottle")} of Grain spirit.`);
    }
  }
  const mixers = mixerBottles(batches);
  for (const [key, pattern, need] of [["Soda", /soda/i, mixers.soda], ["Fruit punch", /punch/i, mixers.punch]] as const) {
    const rows = input.stock.filter((s) => s.category === "MIXER" && pattern.test(s.name));
    if (!rows.length) continue;
    const have = Math.floor(rows.reduce((sum, s) => sum + Math.max(0, s.onHand), 0) / MIXER_BOTTLE_ML);
    if (have < need) flags.push(`${key}: ${plural(have, "bottle")}; a two-floor party needs ${need}.`);
  }
  for (const s of input.stock) {
    if (s.onHand < 0) flags.push(`${s.name}: the ledger is below zero. Recount it.`);
    else if (s.category === "SUPPLY" && s.onHand === 0) flags.push(`${s.name}: none left.`);
  }
  return flags;
}

/** `YYYY-MM-DD Equipment & Stock Report.pdf`: the house's date first, so the reports folder sorts by it. */
export const reportFilename = (generatedAt: string) => `${houseDateOf(new Date(generatedAt))} Equipment & Stock Report.pdf`;

/** The whole report, as text: the stamp, the flags, and the three tables. */
export function equipmentReport(input: ReportInput) {
  const byName = <T extends { name: string }>(rows: T[]) => [...rows].sort((a, b) => a.name.localeCompare(b.name));
  const equipment = [...input.equipment].sort(
    (a, b) => Number(b.theme === "General") - Number(a.theme === "General") || a.theme.localeCompare(b.theme) || a.name.localeCompare(b.name),
  );
  return {
    title: "Equipment & Stock Report",
    stamp: `Generated ${houseTime(input.generatedAt, "d MMMM yyyy, h:mm a")} by ${input.generatedBy}`,
    filename: reportFilename(input.generatedAt),
    flags: reportFlags(input),
    stock: {
      head: ["Item", "Kind", "On hand", "Last count"],
      rows: (["SPIRIT", "MIXER", "SUPPLY"] as const).flatMap((category) =>
        byName(input.stock.filter((s) => s.category === category)).map((s) => [s.name, CATEGORY[category], formatStock(s.onHand, s), s.lastCountAt ? day(s.lastCountAt) : "Never counted"]),
      ),
    },
    equipment: {
      head: ["Item", "Theme", "Quantity", "Location", "Condition"],
      rows: equipment.map((item) => [item.name, item.theme, item.quantity === null ? "Unknown" : String(item.quantity), item.location ?? "Not recorded", CONDITION_LABEL[item.condition]]),
      /** Each row's main photo, in the same order: the offline copy shows what the item looks like. */
      photos: equipment.map((item) => item.photoId),
    },
    rentals: {
      head: ["Item", "One floor", "Two floors"],
      rows: byName(input.rentals).map((r) => [r.name, r.qtyOneFloor === null ? "—" : String(r.qtyOneFloor), r.qtyTwoFloor === null ? "—" : String(r.qtyTwoFloor)]),
    },
  };
}

export type EquipmentReport = ReturnType<typeof equipmentReport>;
