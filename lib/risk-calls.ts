import "server-only";

import { asc } from "drizzle-orm";

import { db } from "@/lib/db";
import { riskCalls } from "@/lib/db/schema";
import { RISK_CALLS } from "@/lib/seed-data/risk-calls";

export type RiskCall = { key: string; call: string; meaning: string; action: string };

/**
 * The risk calls, in the Manual's order. Before the table is seeded the app's
 * copy stands in: a briefing with no calls on it is worse than one read from
 * the repository.
 */
export async function loadRiskCalls(): Promise<RiskCall[]> {
  const rows = await db.query.riskCalls.findMany({ orderBy: [asc(riskCalls.sortOrder)] });
  if (rows.length === 0) return RISK_CALLS;
  return rows.filter((row) => row.retiredAt === null);
}
