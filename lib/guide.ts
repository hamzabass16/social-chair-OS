/*
 * The guide, `docs/guide.md`: one section per page, and the route each page
 * lives at. The ? beside every page title opens its section; `npm run
 * check:guide` fails when a page in the navigation or in Settings has none.
 * Pure, so the check and the client link share it.
 */

export const GUIDE_FILE = "docs/guide.md";

/** Each route prefix and its section's anchor. The longest prefix that matches a path wins. */
export const GUIDE_PAGES: { route: string; anchor: string }[] = [
  { route: "/", anchor: "dashboard" },
  { route: "/events", anchor: "events" },
  { route: "/events/new", anchor: "create-an-event" },
  { route: "/events/", anchor: "the-event-page" },
  { route: "/timeline", anchor: "timeline" },
  { route: "/roster", anchor: "roster" },
  { route: "/guests", anchor: "guests" },
  { route: "/beverage", anchor: "beverage" },
  { route: "/stock", anchor: "stock" },
  { route: "/equipment", anchor: "equipment" },
  { route: "/doors", anchor: "pre-doors" },
  { route: "/analytics", anchor: "analytics" },
  { route: "/analytics/metrics", anchor: "custom-metrics" },
  { route: "/analytics/tactics", anchor: "tactics-log" },
  { route: "/summer", anchor: "summer" },
  { route: "/summer/ideas", anchor: "ideas-board" },
  { route: "/summer/plan", anchor: "the-plan" },
  { route: "/reference", anchor: "reference" },
  { route: "/more", anchor: "settings" },
  { route: "/more/guide", anchor: "how-to-use-this-guide" },
  { route: "/more/brothers", anchor: "brothers" },
  { route: "/more/banned", anchor: "banned-list" },
  { route: "/more/access", anchor: "access" },
  { route: "/more/sync", anchor: "sync-review" },
  { route: "/more/standards", anchor: "standards" },
  { route: "/more/documents", anchor: "documents" },
  { route: "/more/terms", anchor: "terms" },
  { route: "/more/accounts", anchor: "accounts" },
  { route: "/more/integrations", anchor: "integrations" },
  { route: "/more/code", anchor: "working-on-the-code" },
  { route: "/more/greens", anchor: "the-greens" },
  { route: "/more/notifications", anchor: "notifications" },
  { route: "/more/backup", anchor: "backup" },
  { route: "/more/handover", anchor: "handover" },
];

/** The section for a path: "/" alone is the dashboard; otherwise the longest route that prefixes it. */
export function guideAnchorFor(pathname: string): string | null {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path === "/") return "dashboard";
  let best: { route: string; anchor: string } | null = null;
  for (const page of GUIDE_PAGES) {
    if (page.route === "/") continue;
    // "/events/" stands for any page under /events; "/events" for itself and what is under it.
    const hit = page.route.endsWith("/") ? path.startsWith(page.route) : path === page.route || path.startsWith(`${page.route}/`);
    if (hit && (!best || page.route.length > best.route.length)) best = page;
  }
  return best?.anchor ?? null;
}

/** Where a section lives in the app: the guide page, opened at it. */
export const guideHref = (anchor: string) => `/more/guide?open=${anchor}#${anchor}`;

/** The route a section is about, for its "Open" link: the route that names it, if it is a page you can open. */
export function routeForAnchor(anchor: string): string | null {
  const page = GUIDE_PAGES.find((entry) => entry.anchor === anchor);
  if (!page || page.route.endsWith("/")) return null;
  return page.route === "/" ? "/?dashboard=1" : page.route;
}
