import "server-only";

import { neon, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import { connectionProblem } from "@/lib/connection-string";

import * as schema from "./schema";

/**
 * Next evaluates every module a route reaches when it collects page data at
 * build time, so throwing here on a missing DATABASE_URL failed the whole
 * build rather than the one request that needed a database. That is how a
 * preview deploy with no DATABASE_URL broke the deployment even though
 * migrations no longer run during the build.
 *
 * The client is therefore always constructed — the Auth.js Drizzle adapter
 * inspects it at module scope and will not accept a lazy proxy — and a missing
 * URL is reported loudly instead. Queries then fail at request time, which is
 * the only time they could have worked anyway.
 */
const url = process.env.DATABASE_URL;

/*
 * Unset is allowed here: a build needs no database, and a deployment without
 * the variable says so on every query (below). Set but not a connection string
 * (a password pasted on its own, say) fails right here, so `next build` fails
 * and the last working deployment stays live, rather than being replaced by
 * one whose every query fails. The message never repeats the value; the neon
 * driver's own error would have quoted it into the build log.
 */
const problem = connectionProblem(url);

if (url && problem) throw new Error(problem);

if (!url) {
  console.warn(
    "DATABASE_URL is not set. Database calls will fail. Expected during a build; a bug at runtime.",
  );
}

/**
 * Neon's free tier scales the compute to zero after a few minutes idle, and the
 * first query after that has to wait for it to wake. Over the HTTP driver that
 * surfaces as `TypeError: fetch failed` rather than a slow response, so the
 * request 500s instead of pausing — which in practice means the first person to
 * open the app each day sees an error page.
 *
 * Retries are limited to genuine connection failures. An HTTP response of any
 * status, including a database error, is returned untouched: only the transport
 * is retried, never a query the server actually saw.
 */
const RETRY_DELAYS_MS = [250, 1000, 2500];

async function fetchWithWakeRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  let lastError: unknown;

  /*
   * Say the real reason rather than retrying a placeholder for 3.75 seconds.
   *
   * With no DATABASE_URL the client is built against `postgresql://unset:...`,
   * so every query walked the full retry ladder and then threw
   * `TypeError: fetch failed` — which the error boundary faithfully displayed
   * as a network problem. The `console.warn` at module load is invisible among
   * build output. This is the one place that knows what actually happened.
   */
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set, so there is nothing to connect to. Set it in .env.local, or in the Vercel project's environment for this deployment.",
    );
  }

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fetch(input, init);
    } catch (error) {
      lastError = error;
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}

neonConfig.fetchFunction = fetchWithWakeRetry;

// `||`, not `??`: an empty value is unset too, and must never reach the driver.
export const db = drizzle(neon(url || "postgresql://unset:unset@unset/unset"), {
  schema,
});

export { schema };
