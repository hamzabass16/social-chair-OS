import { createHash, timingSafeEqual } from "node:crypto";

import { isNull } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/lib/db";
import { bannedPeople } from "@/lib/db/schema";
import { consumeRateLimit } from "@/lib/rate-limit";
import { findBan } from "@/lib/triage/flags";

export const dynamic = "force-dynamic";

const input = z
  .object({
    name: z.string().trim().max(200).default(""),
    email: z.string().trim().max(200).nullable().default(null),
  })
  .refine((body) => body.name !== "" || Boolean(body.email), "Give a name or an email.");

/**
 * The door scanner's question: is this person banned?
 *
 * The app's banned list is canonical, and this is how the ticketing system
 * asks it — the same rule triage uses (`findBan`), against active bans only.
 *
 * **Yes or no, nothing more.** Not the reason, not the list: a scanner that
 * could page through the banned list would be a copy of it somewhere else, and
 * the reason is for the chair, not the door. A match means "send them to the
 * Social Chair".
 *
 * Guarded like the cron route: a bearer token compared in constant time,
 * failing closed when `SCANNER_TOKEN` is unset, and rate limited — a door
 * scans a few hundred people a night, not thousands a minute.
 */
export async function POST(request: Request) {
  const token = process.env.SCANNER_TOKEN;
  if (!token) return new Response("Not configured.", { status: 503 });

  const header = request.headers.get("authorization") ?? "";
  const presented = header.startsWith("Bearer ") ? header.slice(7) : "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(presented), digest(token))) {
    return new Response("Unauthorized.", { status: 401 });
  }

  const limit = await consumeRateLimit({ key: "banned:check", limit: 600, windowSeconds: 60 });
  if (!limit.allowed) return Response.json({ error: "rate_limited" }, { status: 429 });

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });

  const active = await db.query.bannedPeople.findMany({
    where: isNull(bannedPeople.removedAt),
    columns: { name: true, email: true },
  });
  return Response.json({ banned: Boolean(findBan(active, parsed.data)) });
}
