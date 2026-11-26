"use server";

import { eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/lib/db";
import { customMetrics } from "@/lib/db/schema";
import { compile, FORMATS } from "@/lib/formula";
import { requireAdmin } from "@/lib/session";

export type MetricResult = { ok: true } | { ok: false; error: string };

const Metric = z.object({
  name: z.string().trim().min(1, "Name the metric.").max(60),
  formula: z.string().trim().min(1, "Write a formula.").max(300),
  format: z.enum(FORMATS),
});
export type MetricInput = z.input<typeof Metric>;

const Id = z.string().min(1).max(64);
const stamp = (admin: { id: string }) => ({ updatedAt: new Date(), updatedByUserId: admin.id === "preview" ? null : admin.id });

function refresh() {
  revalidatePath("/analytics", "layout");
  revalidatePath("/events", "layout");
}

/** Saved only if it parses: an unknown variable or bad syntax is refused with the reason. */
export async function saveMetric(id: string | null, input: MetricInput): Promise<MetricResult> {
  const admin = await requireAdmin();
  const parsed = Metric.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const compiled = compile(parsed.data.formula);
  if (!compiled.ok) return { ok: false, error: `Not saved: ${compiled.reason}` };
  if (id) {
    if (!Id.safeParse(id).success) return { ok: false, error: "No such metric." };
    const updated = await db.update(customMetrics).set({ ...parsed.data, ...stamp(admin) }).where(eq(customMetrics.id, id)).returning({ id: customMetrics.id });
    if (updated.length === 0) return { ok: false, error: "That metric no longer exists. Reload the page." };
  } else {
    const live = await db.query.customMetrics.findMany({ where: isNull(customMetrics.retiredAt), columns: { sortOrder: true } });
    await db.insert(customMetrics).values({ ...parsed.data, sortOrder: Math.max(-1, ...live.map((row) => row.sortOrder)) + 1, ...stamp(admin) });
  }
  refresh();
  return { ok: true };
}

/** Moves a metric one place up or down among the live ones. */
export async function moveMetric(id: string, direction: "up" | "down"): Promise<MetricResult> {
  const admin = await requireAdmin();
  if (!Id.safeParse(id).success || !["up", "down"].includes(direction)) return { ok: false, error: "No such metric." };
  const live = await db.query.customMetrics.findMany({ where: isNull(customMetrics.retiredAt) });
  live.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime());
  const at = live.findIndex((row) => row.id === id);
  const to = direction === "up" ? at - 1 : at + 1;
  if (at < 0) return { ok: false, error: "No such metric." };
  if (to < 0 || to >= live.length) return { ok: true };
  [live[at], live[to]] = [live[to], live[at]];
  const writes: BatchItem<"pg">[] = live.map((row, index) => db.update(customMetrics).set({ sortOrder: index, ...(row.id === id ? stamp(admin) : {}) }).where(eq(customMetrics.id, row.id)));
  await db.batch(writes as [BatchItem<"pg">, ...BatchItem<"pg">[]]);
  refresh();
  return { ok: true };
}

/** Retired, not deleted: a metric a past term reported on stays readable. */
export async function retireMetric(id: string, retired: boolean): Promise<MetricResult> {
  const admin = await requireAdmin();
  if (!Id.safeParse(id).success || typeof retired !== "boolean") return { ok: false, error: "No such metric." };
  const changed = await db.update(customMetrics).set({ retiredAt: retired ? new Date() : null, ...stamp(admin) }).where(eq(customMetrics.id, id)).returning({ id: customMetrics.id });
  if (changed.length === 0) return { ok: false, error: "No such metric." };
  refresh();
  return { ok: true };
}
