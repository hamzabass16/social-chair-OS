import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/lib/db";

/**
 * A fixed-window rate limiter in one statement.
 *
 * The whole check is a single `insert ... on conflict do update ... returning`,
 * so it is atomic without a transaction — which matters because the Neon HTTP
 * driver has none. A fixed window over-admits slightly at a boundary; against a
 * person retrying a sign-in that is irrelevant, and the alternative costs a
 * round trip per check.
 *
 * Fails **open** on a database error. A limiter that takes the sign-in flow down
 * with it when the database hiccups is worse than one that occasionally lets a
 * request through: nothing behind it grants access on its own.
 */
/** Gives a key back, so work that did not happen can be tried again. */
export async function releaseRateLimit(key: string) {
  await db.execute(sql`delete from rate_limit where key = ${key}`);
}

export async function consumeRateLimit({
  key,
  limit,
  windowSeconds,
}: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<{ allowed: boolean; count: number }> {
  try {
    const rows = await db.execute<{ count: number }>(sql`
      insert into rate_limit (key, window_start, count)
      values (${key}, now(), 1)
      on conflict (key) do update set
        count = case
          when rate_limit.window_start < now() - (${windowSeconds} * interval '1 second')
          then 1 else rate_limit.count + 1 end,
        window_start = case
          when rate_limit.window_start < now() - (${windowSeconds} * interval '1 second')
          then now() else rate_limit.window_start end
      returning count
    `);

    const count = Number(rows.rows?.[0]?.count ?? 0);
    return { allowed: count <= limit, count };
  } catch (error) {
    /*
     * Failing open stays the right call — a limiter outage should not lock
     * everybody out of sign-in — but failing open *silently* means nobody ever
     * learns it is happening. A dropped `rate_limit` table or a permission
     * change would disable rate limiting on the app's only publicly reachable
     * write surface, permanently and invisibly.
     *
     * One line, so it shows up in Vercel's runtime logs. The key is not
     * included: it is derived from an email address and a caller IP.
     */
    console.error(
      "Rate limiter unavailable — allowing the request. Rate limiting is OFF until this is fixed.",
      error,
    );
    return { allowed: true, count: 0 };
  }
}
