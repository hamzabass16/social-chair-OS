import { NextResponse, type NextRequest } from "next/server";

import { SELECTION_COOKIE_OPTIONS, VIEWED_EVENT_COOKIE, VIEWED_TERM_COOKIE } from "@/lib/selection-cookies";

const ID = /^[a-z0-9]{20,32}$/;

/**
 * **The URL's selection wins.** A page opened with `?event=` — the timeline
 * task links — or `?term=` — the summer checklist's links into last year —
 * makes that the selection before anything renders, so the sidebar selectors
 * and the page agree from the first paint. A page showing one event under a
 * selector naming another is how the wrong numbers get trusted.
 *
 * Only cookies change here; nothing is read or authorised. An id that names
 * nothing falls back to the default in `loadTermContext` / `loadEventContext`,
 * as any stale cookie does.
 */
export function proxy(request: NextRequest) {
  // A prefetch is not a visit. Next prefetches every link on screen, so without
  // this, showing a link to last year's Analytics switched the term.
  if (request.headers.get("next-router-prefetch") || request.headers.get("purpose") === "prefetch") {
    return NextResponse.next();
  }
  const wanted = [
    [VIEWED_TERM_COOKIE, request.nextUrl.searchParams.get("term")],
    [VIEWED_EVENT_COOKIE, request.nextUrl.searchParams.get("event")],
  ].filter(([name, id]) => id && ID.test(id) && request.cookies.get(name!)?.value !== id) as [string, string][];
  if (wanted.length === 0) return NextResponse.next();

  // The render of this same request must see them, and so must the next one.
  for (const [name, id] of wanted) request.cookies.set(name, id);
  const response = NextResponse.next({ request: { headers: request.headers } });
  for (const [name, id] of wanted) response.cookies.set(name, id, SELECTION_COOKIE_OPTIONS);
  return response;
}

export const config = { matcher: ["/beverage", "/equipment", "/analytics", "/timeline/:path*", "/roster", "/doors", "/guests/:path*"] };
