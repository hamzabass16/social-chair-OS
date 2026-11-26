import "server-only";

import { db } from "@/lib/db";

/**
 * The house, as the chapter settings name it. Copy that names the house reads
 * this rather than carrying the address, so a move is a settings change and
 * `check:durability` can refuse an address in code.
 */
export async function houseName() {
  const row = await db.query.settings.findFirst({ columns: { houseName: true } });
  return row?.houseName ?? "the house";
}
