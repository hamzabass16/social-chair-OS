/**
 * Every page has its section in the guide, so the ? beside its title always
 * opens something. Fails when a page in the navigation, a Settings link or any
 * page file resolves to no section, or a section lacks what the guide promises.
 *
 *   npm run check:guide
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { CHANGELOG_FILE, entriesSince, parseChangelog } from "../lib/changelog";
import { seenTourVersion, TOUR_VERSION } from "../lib/tour";
import { GUIDE_FILE, GUIDE_PAGES, guideAnchorFor } from "../lib/guide";
import { splitRunbook } from "../lib/runbook";

let checks = 0;
let failures = 0;
function is(actual: unknown, expected: unknown, what: string) {
  checks++;
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures++;
    console.log(`FAIL ${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const { sections } = splitRunbook(readFileSync(GUIDE_FILE, "utf8"));
const anchors = new Set(sections.map((section) => section.anchor));

// ── Every mapped route names a section that exists ──
for (const page of GUIDE_PAGES) is(anchors.has(page.anchor), true, `${page.route} has its section "${page.anchor}"`);

// ── Every section says what a page is for, when, what you do, what feeds it, and the mistakes ──
for (const section of sections) {
  const parts = ["**What it's for.**", "**When.**", "**What you can do here.**", "**What feeds it.**", "**Common mistakes.**"];
  is(parts.filter((part) => !section.markdown.includes(part)), [], `the "${section.title}" section has all five parts`);
}

// ── The navigation, both layouts ──
const nav = readFileSync("components/app/nav-items.ts", "utf8");
const navRoutes = [...nav.matchAll(/href: "([^"]+)"/g)].map((match) => match[1]).concat(nav.includes("href: DASHBOARD") ? ["/"] : []);
for (const route of new Set(navRoutes)) is(guideAnchorFor(route) !== null, true, `the tab ${route} opens a section`);

// ── Every Settings link ──
const settings = readFileSync("app/(app)/more/page.tsx", "utf8");
for (const route of new Set([...settings.matchAll(/href="([^"]+)"/g)].map((match) => match[1]))) {
  is(guideAnchorFor(route) !== null, true, `the Settings link ${route} opens a section`);
}

// ── Every page file in the app ──
function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name === "page.tsx" ? [path] : [];
  });
}
for (const file of pages("app/(app)")) {
  const route =
    "/" +
    file
      .replace(/\\/g, "/")
      .replace(/^app\/\(app\)\/?/, "")
      .replace(/\/?page\.tsx$/, "")
      .replace(/\[[^\]]+\]/g, "x");
  is(guideAnchorFor(route) !== null, true, `the page ${route} opens a section`);
  // The ? itself: AppHeader carries it; a page with its own header must add GuideLink.
  const dir = file.replace(/[\\/]page\.tsx$/, "");
  const own = readdirSync(dir)
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => readFileSync(join(dir, name), "utf8"))
    .join("\n");
  is(own.includes("AppHeader") || own.includes("GuideLink"), true, `the page ${route} shows the ?`);
}

// ── The longest route wins ──
is(guideAnchorFor("/"), "dashboard", "the root is the dashboard");
is(guideAnchorFor("/events"), "events", "the events list");
is(guideAnchorFor("/events/new"), "create-an-event", "creating an event, not the event page");
is(guideAnchorFor("/events/abc123"), "the-event-page", "an event's own page");
is(guideAnchorFor("/more/standards/runway"), "standards", "a standard's page is under Standards");
is(guideAnchorFor("/guests/unpaid"), "guests", "the unpaid list is under Guests");
is(guideAnchorFor("/more"), "settings", "Settings itself");
is(guideAnchorFor("/moreover"), null, "a route is matched whole, never as a prefix of a word");

// ── The changelog a returning chair reads ──
{
  const entries = parseChangelog(readFileSync(CHANGELOG_FILE, "utf8"));
  is(entries.length > 0, true, "the changelog has entries");
  is(entries.every((entry, index) => index === 0 || entries[index - 1].date >= entry.date), true, "the changelog is newest first");
  is(entries.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && entry.text.length > 10), true, "every line has a day and says something");
  const md = "## 2031-01-02\n\n- Two\n\n## 2031-01-01\n\n- One";
  is(entriesSince(parseChangelog(md), "2031-01-02").map((entry) => entry.text), ["Two"], "a returning chair sees what shipped from his last day on");
  is(entriesSince(parseChangelog(md), "2031-01-01").map((entry) => entry.text), ["Two", "One"], "the day of the last visit counts: a line added later that day is not missed");
  is(parseChangelog("## 2031-01-01\n\n- A line that\n  wraps.\n- Next").map((entry) => entry.text), ["A line that wraps.", "Next"], "a wrapped bullet is one entry");
  is(entries.every((entry) => /[.!?)]$/.test(entry.text)), true, "every entry ends as a sentence, not cut off");
}

// ── The tour: anyone behind the current version takes it once ──
is(seenTourVersion(null), 0, "a first sign-in has seen no tour");
is(seenTourVersion({ onboardedAt: new Date(), tourVersion: null }), 1, "onboarded before versions were kept: the first tour");
is(seenTourVersion({ onboardedAt: new Date(), tourVersion: TOUR_VERSION }) >= TOUR_VERSION, true, "the current tour taken: what changed, not the tour");
is(seenTourVersion({ onboardedAt: new Date(), tourVersion: null }) < TOUR_VERSION, true, "the old six screens: the new tour, once");

if (failures) {
  console.log(`\nguide: ${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`guide: all checks passed (${checks} assertions, ${sections.length} sections)`);
