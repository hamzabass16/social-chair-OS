/*
 * Equipment and decorations, kept in the app like stock. Pure, so the actions,
 * the page, the report and `npm run check:equipment` share one set of rules.
 *
 * `quantity` is how many are usable now; null is unknown, never zero. It moves
 * only by a recorded change, and `applyChange` is the one place that says how.
 */

export type EquipmentCondition = "GOOD" | "WORN" | "BROKEN" | "LOST";
export type EquipmentChangeKind = "ADDED" | "USED" | "BROKEN" | "LOST" | "RECOUNTED" | "EDITED" | "RETIRED" | "RESTORED";

export const CONDITION_LABEL: Record<EquipmentCondition, string> = {
  GOOD: "Good",
  WORN: "Worn",
  BROKEN: "Broken",
  LOST: "Lost",
};

export const CHANGE_LABEL: Record<EquipmentChangeKind, string> = {
  ADDED: "Added",
  USED: "Used up",
  BROKEN: "Broken",
  LOST: "Lost",
  RECOUNTED: "Recounted",
  EDITED: "Edited",
  RETIRED: "Retired",
  RESTORED: "Restored",
};

/** The changes that move the count, as the item sheet offers them. */
export const COUNT_CHANGES = ["ADDED", "USED", "BROKEN", "LOST", "RECOUNTED"] as const;
export type CountChange = (typeof COUNT_CHANGES)[number];

type State = { quantity: number | null; condition: EquipmentCondition };

/**
 * What one change leaves the item at. Broken and lost take the number out of
 * the usable count; when none are left, or the count was never known, the item
 * as a whole is broken or lost. Adding or recounting some back makes a broken
 * or lost item good again: those are the ones in hand.
 */
export function applyChange(item: State, change: { kind: CountChange; quantity: number }): { ok: true; state: State } | { ok: false; error: string } {
  const n = change.quantity;
  if (!Number.isInteger(n) || n < 0) return { ok: false, error: "Enter a whole number." };
  const lostOrBroken = item.condition === "BROKEN" || item.condition === "LOST";
  switch (change.kind) {
    case "RECOUNTED":
      return { ok: true, state: { quantity: n, condition: n > 0 && lostOrBroken ? "GOOD" : item.condition } };
    case "ADDED":
      if (n === 0) return { ok: false, error: "Enter how many were added." };
      return { ok: true, state: { quantity: (item.quantity ?? 0) + n, condition: lostOrBroken ? "GOOD" : item.condition } };
    case "USED":
      if (n === 0) return { ok: false, error: "Enter how many were used up." };
      if (item.quantity === null) return { ok: false, error: "The count is not known. Recount it first." };
      if (n > item.quantity) return { ok: false, error: `Only ${item.quantity} recorded. Recount it if there were more.` };
      return { ok: true, state: { quantity: item.quantity - n, condition: item.condition } };
    case "BROKEN":
    case "LOST": {
      if (item.quantity === null) return { ok: true, state: { quantity: null, condition: change.kind } };
      if (n === 0) return { ok: false, error: `Enter how many were ${change.kind === "BROKEN" ? "broken" : "lost"}.` };
      if (n > item.quantity) return { ok: false, error: `Only ${item.quantity} recorded. Recount it if there were more.` };
      const left = item.quantity - n;
      return { ok: true, state: { quantity: left, condition: left === 0 ? change.kind : item.condition } };
    }
  }
}

/* ── The pull list ───────────────────────────────────────────────────────── */

/** An in-house item or a rental line, as the pull list reads them. */
export type EquipmentItem = {
  source: "IN_HOUSE" | "RENTAL";
  /** In-house: the item's id, so a pull-list line can show its photo. */
  id?: string;
  name: string;
  /** In-house: "General" or the theme it was bought for. */
  theme: string | null;
  storageLocation: string | null;
  /** In-house: how many the house has. Null is unknown, never zero. */
  quantity: number | null;
  /** Rental: how many to rent at each scale. Null is not needed. */
  qtyOneFloor: number | null;
  qtyTwoFloor: number | null;
};

export type PullLine = {
  /** In-house lines: the item's id. */
  id?: string;
  name: string;
  where: string | null;
  owned: number | null;
  need: number | null;
  rent: number | null;
  /** In-house: used at every party rather than bought for this theme. */
  general: boolean;
};

/**
 * The pull list for one event. In-house items are those marked General or the
 * event's own theme. Rentals are those needed at the event's scale; where the
 * house owns some of the same item, only the difference is rented.
 */
export function pullList(items: EquipmentItem[], event: { floors: "ONE" | "TWO"; theme: string | null }) {
  const theme = event.theme?.trim().toLowerCase() ?? "";
  const inHouse = items.filter((item) => item.source === "IN_HOUSE");
  const matchesTheme = (item: EquipmentItem) => {
    const tag = item.theme?.trim().toLowerCase() ?? "";
    return tag === "general" || tag === "" || (theme !== "" && (tag.includes(theme) || theme.includes(tag)));
  };
  const owned = new Map(inHouse.map((item) => [item.name.toLowerCase(), item.quantity]));

  const fromHouse: PullLine[] = inHouse.filter(matchesTheme).map((item) => ({
    id: item.id,
    name: item.name,
    where: item.storageLocation,
    owned: item.quantity,
    need: null,
    rent: null,
    general: (item.theme?.trim().toLowerCase() ?? "general") === "general" || !item.theme,
  }));

  const toRent: PullLine[] = items
    .filter((item) => item.source === "RENTAL")
    .map((item) => {
      const need = event.floors === "ONE" ? item.qtyOneFloor : item.qtyTwoFloor;
      const have = owned.get(item.name.toLowerCase()) ?? null;
      return {
        name: item.name,
        where: "the rental shop",
        owned: have,
        need,
        rent: need === null ? null : Math.max(0, need - (have ?? 0)),
        general: true,
      };
    })
    .filter((line) => line.need !== null && line.need > 0);

  return { fromHouse, toRent };
}
