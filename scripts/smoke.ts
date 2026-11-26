/**
 * Loads every route in a real browser at both breakpoints and fails on any
 * page error, console error, or failed request.
 *
 * Server HTML being correct is no evidence that a page loads: a client
 * component that throws at module scope renders fine on the server and dies on
 * hydration. That shipped twice. This is the check that catches it.
 *
 *   npm run smoke                 # against http://localhost:3100
 *   SMOKE_BASE=https://… npm run smoke
 */
import "./env";

import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, type ConsoleMessage } from "playwright";

import { hasMetadata, imageInfo } from "@/lib/photo-bytes";

const BASE = process.env.SMOKE_BASE ?? "http://localhost:3100";

const ROUTES = [
  "/",
  // Inside the summer window "/" redirects an admin to /summer; this is the
  // Dashboard itself.
  "/?dashboard=1",
  "/events",
  "/events/new",
  "/timeline",
  "/roster",
  "/guests",
  "/guests/unpaid",
  "/beverage",
  "/stock",
  "/equipment",
  "/doors",
  "/analytics",
  "/analytics/metrics",
  "/analytics/tactics",
  "/summer",
  "/summer/ideas",
  "/summer/plan",
  "/more",
  "/more/brothers",
  "/more/access",
  "/more/banned",
  "/more/backup",
  "/more/notifications",
  "/more/handover",
  "/more/code",
  "/more/guide",
  "/more/terms",
  "/more/accounts",
  "/more/integrations",
  "/more/greens",
  "/more/sync",
  "/more/standards",
  "/more/standards/job-posts",
  "/more/standards/tariff",
  "/more/standards/beverage",
  "/more/standards/runway",
  "/more/standards/pre-doors",
  "/more/standards/risk-calls",
  "/more/standards/shifts",
  "/more/standards/summer-checklist",
  "/more/standards/handover",
  "/more/documents",
  "/reference",
  "/reference/manual",
  "/reference/beverage",
  "/reference/greens",
  "/reference/floorplans",
  "/sign-in",
  // Without a token this redirects to sign-in; the point is that it renders
  // rather than throwing on the missing search param.
  "/request-access",
];

const BREAKPOINTS = [
  { name: "mobile", width: 375, height: 812 },
  { name: "desktop", width: 1440, height: 900 },
];

/** Noise that says nothing about whether the page works. */
function ignorable(text: string) {
  return (
    text.includes("Download the React DevTools") ||
    text.includes("was preloaded using link preload") ||
    text.includes("Failed to load resource: the server responded with a status of 404") ||
    text.includes("/favicon.ico")
  );
}

type Failure = { route: string; breakpoint: string; kind: string; detail: string };

/**
 * Get past the first-run tour.
 *
 * It is a modal, so Radix marks everything behind it `aria-hidden` and no role
 * query resolves — which is exactly what a real operator's first visit looks
 * like, and what the walk below has to step through before it can drive
 * anything. Skipping is persisted against the operator, so this fires once.
 */
async function dismissTour(page: import("playwright").Page) {
  const skip = page.getByRole("button", { name: "Skip" });
  if ((await skip.count()) === 0) return false;
  await skip.first().click();
  await page.waitForTimeout(400);
  return true;
}

async function main() {
  const browser = await chromium.launch();
  const failures: Failure[] = [];
  let checked = 0;

  for (const breakpoint of BREAKPOINTS) {
    const context = await browser.newContext({
      viewport: { width: breakpoint.width, height: breakpoint.height },
    });

    for (const route of ROUTES) {
      const page = await context.newPage();
      const problems: Failure[] = [];

      page.on("pageerror", (error) =>
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "pageerror",
          detail: error.message,
        }),
      );
      page.on("console", (message: ConsoleMessage) => {
        if (message.type() !== "error") return;
        if (ignorable(message.text())) return;
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "console",
          detail: message.text().slice(0, 300),
        });
      });
      page.on("requestfailed", (request) => {
        // Next aborts in-flight <Link> prefetches when the page closes, and the
        // analytics script has no local endpoint. Neither says anything about
        // whether the page works.
        const url = request.url();
        // [?&]: a link that already carries a query — /?dashboard=1 — adds &_rsc=.
        if (/[?&]_rsc=/.test(url) || url.includes("/_vercel/insights/")) return;
        // A background server action — the Manual check on the ideas board, Sync review and the handover —
        // is cut off when the walk moves on. What it reports shows on the page; an abort is only leaving.
        if (request.method() === "POST" && request.headers()["next-action"] && request.failure()?.errorText === "net::ERR_ABORTED") return;
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "request",
          detail: `${request.method()} ${request.url()} — ${request.failure()?.errorText}`,
        });
      });

      const response = await page.goto(`${BASE}${route}`, {
        waitUntil: "networkidle",
        timeout: 45_000,
      });

      const status = response?.status() ?? 0;
      if (status >= 400) {
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "status",
          detail: `HTTP ${status}`,
        });
      }

      // A rendered error boundary is a failure even when the status is 200.
      const body = (await page.locator("body").innerText()).slice(0, 400);
      if (
        /Application error|couldn’t load|couldn't load|Something went wrong/i.test(
          body,
        )
      ) {
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "boundary",
          detail: body.replace(/\s+/g, " ").slice(0, 160),
        });
      }

      // Horizontal overflow is a layout bug at any width.
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      if (overflows) {
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "overflow",
          detail: "document scrolls horizontally",
        });
      }

      // Opt-in, for looking at a change: SMOKE_SHOTS=<dir> saves every page.
      if (process.env.SMOKE_SHOTS) {
        await page.screenshot({
          path: `${process.env.SMOKE_SHOTS}/${breakpoint.name}${route.replace(/[^a-z0-9]+/gi, "_")}.png`,
          fullPage: true,
        });
      }

      const heading = await page
        .locator("h1")
        .first()
        .innerText()
        .catch(() => "(no h1)");

      checked++;
      const mark = problems.length === 0 ? "ok  " : "FAIL";
      console.log(
        `${mark} ${breakpoint.name.padEnd(7)} ${route.padEnd(20)} ${status} · ${heading.replace(/\s+/g, " ").slice(0, 40)}`,
      );
      failures.push(...problems);
      await page.close();
    }

    await context.close();
  }

  // Interactive surfaces a plain page load never reaches: the wizard past step
  // one, and every generated T-date page.
  for (const breakpoint of BREAKPOINTS) {
    const context = await browser.newContext({
      viewport: { width: breakpoint.width, height: breakpoint.height },
    });
    const page = await context.newPage();
    const problems: Failure[] = [];

    page.on("pageerror", (error) =>
      problems.push({
        route: "flow",
        breakpoint: breakpoint.name,
        kind: "pageerror",
        detail: error.message,
      }),
    );
    page.on("console", (message) => {
      if (message.type() === "error" && !ignorable(message.text())) {
        problems.push({
          route: "flow",
          breakpoint: breakpoint.name,
          kind: "console",
          detail: message.text().slice(0, 300),
        });
      }
    });

    const broken = async (route: string) => {
      const body = await page.locator("body").innerText();
      if (/couldn.t load|Application error|Something went wrong/i.test(body)) {
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "boundary",
          detail: body.replace(/\s+/g, " ").slice(0, 140),
        });
        return true;
      }
      return false;
    };

    /**
     * Assert that the page under test is the page being named.
     *
     * `broken()` only asks whether *whatever is currently loaded* shows an
     * error boundary. On its own that is a false green waiting to happen: a
     * click that does not navigate, or a wizard step that refuses to advance,
     * leaves the previous page on screen — which has no error boundary — and
     * the run prints `ok` for a page it never opened.
     *
     * Every check in this flow now states what it expects to be looking at,
     * and a check that cannot fail is not a check.
     */
    const arrived = async (route: string, expectation: string, ok: boolean) => {
      if (ok) return false;
      problems.push({
        route,
        breakpoint: breakpoint.name,
        kind: "navigation",
        detail: `never got there — expected ${expectation}, still at ${new URL(page.url()).pathname}`,
      });
      return true;
    };

    await page.goto(`${BASE}/events/new`, { waitUntil: "networkidle" });
    if (await dismissTour(page)) {
      console.log(`     ${breakpoint.name.padEnd(7)} dismissed the first-run tour`);
    }
    await page.getByLabel("Name").fill("SMOKE Walkthrough");
    await page.getByLabel("Date").fill("2026-10-16");

    for (const [index, step] of ["Theme", "History", "Confirm"].entries()) {
      await page.getByRole("button", { name: "Continue" }).click();

      /*
       * Wait for the step to actually become current rather than sleeping and
       * hoping. Continue is disabled until Basics validates, so a broken field
       * lookup used to leave the wizard on step 1 while three checks printed
       * `ok wizard step …` for steps nobody reached.
       */
      const reached = await page
        .locator(`li[aria-current="step"]`)
        .filter({ hasText: `${index + 2}. ${step}` })
        .waitFor({ state: "visible", timeout: 5000 })
        .then(() => true)
        .catch(() => false);

      const label = `/events/new · ${step}`;
      const bad =
        (await arrived(label, `wizard step ${step}`, reached)) ||
        (await broken(label));
      console.log(
        `${bad ? "FAIL" : "ok  "} ${breakpoint.name.padEnd(7)} wizard step ${step}`,
      );
      checked++;
    }

    // The event detail page is only reachable by opening an event, so the walk
    // uses the same gesture a chair does rather than a URL it guessed.
    await page.goto(`${BASE}/events`, { waitUntil: "networkidle" });
    // Both layouts are in the DOM at every width and CSS hides one, so the
    // match has to be the visible one or the click waits on a hidden anchor.
    const opened = page
      .locator('a[href^="/events/"]:not([href="/events/new"]):visible')
      .first();
    if ((await opened.count()) > 0) {
      await opened.click();
      // A swallowed navigation failure here used to leave the run on /events,
      // re-check a page it had already checked, and print `ok` — a pass for
      // the event detail page without ever opening it.
      const reached = await page
        .waitForURL(/\/events\/[^/]+$/, { timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      await page.waitForLoadState("networkidle");
      const href = new URL(page.url()).pathname;
      let bad =
        (await arrived(href, "an event detail page", reached)) ||
        (await broken(href));
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        )
      ) {
        problems.push({
          route: href,
          breakpoint: breakpoint.name,
          kind: "overflow",
          detail: "scrolls horizontally",
        });
        bad = true;
      }
      console.log(
        `${bad ? "FAIL" : "ok  "} ${breakpoint.name.padEnd(7)} ${href}`,
      );
      checked++;
      if (process.env.SMOKE_SHOTS) {
        await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/${breakpoint.name}_event_detail.png`, fullPage: true });
      }
    } else {
      console.log(
        `     ${breakpoint.name.padEnd(7)} no events — run npm run smoke:fixture create`,
      );
    }

    await page.goto(`${BASE}/timeline`, { waitUntil: "networkidle" });
    const offsets = await page.evaluate(() =>
      [...document.querySelectorAll('a[href^="/timeline/"]')].map(
        (anchor) => (anchor as HTMLAnchorElement).getAttribute("href")!,
      ),
    );

    for (const href of offsets) {
      const response = await page.goto(`${BASE}${href}`, {
        waitUntil: "networkidle",
      });
      let bad = await broken(href);
      if ((response?.status() ?? 0) >= 400) {
        problems.push({
          route: href,
          breakpoint: breakpoint.name,
          kind: "status",
          detail: `HTTP ${response?.status()}`,
        });
        bad = true;
      }
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        )
      ) {
        problems.push({
          route: href,
          breakpoint: breakpoint.name,
          kind: "overflow",
          detail: "scrolls horizontally",
        });
        bad = true;
      }
      console.log(`${bad ? "FAIL" : "ok  "} ${breakpoint.name.padEnd(7)} ${href}`);
      checked++;
      if (process.env.SMOKE_SHOTS) {
        await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/${breakpoint.name}${href.replace(/[^a-z0-9]+/gi, "_")}.png`, fullPage: true });
      }
    }

    if (offsets.length === 0) {
      console.log(
        `     ${breakpoint.name.padEnd(7)} no T-date pages — run npm run smoke:fixture create`,
      );
    }

    /*
     * Opt-in, with the screenshots: the editors and sheets that open on a tap,
     * which a page load never shows. A missing control is reported, not failed:
     * these are pictures, not checks.
     */
    if (process.env.SMOKE_SHOTS) {
      const shoot = async (name: string, url: string, open: () => Promise<unknown>) => {
        try {
          await page.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
          await open();
          await page.waitForTimeout(500);
          await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/${breakpoint.name}_open_${name}.png`, fullPage: name === "dashboard" });
        } catch (error) {
          const why = `${breakpoint.name} picture ${name} skipped: ${(error as Error).message.split("\n")[0]}`;
          console.log(`     ${why}`);
          // Verify hides a passing step's output; the reason lands beside the pictures.
          appendFileSync(`${process.env.SMOKE_SHOTS}/skipped.txt`, `${why}\n`);
        }
      };
      await shoot("standard_editor", "/more/standards/job-posts", () => page.getByRole("button", { name: /^Edit / }).first().click());
      await shoot("metric_editor", "/analytics/metrics", () => page.getByRole("button", { name: "Add a metric" }).click());
      await shoot("predoors_editor", "/doors", () => page.getByText("Edit this event's checklist").click());
      await shoot("task_editor", offsets[0] ?? "/timeline", () => page.getByRole("button", { name: /^Edit / }).first().click());
      await shoot("post_log", offsets[0] ?? "/timeline", () => page.getByRole("button", { name: "Log a post" }).first().click());
      // The dashboard, not Summer: in the summer window "/" goes to Summertime Planning.
      await shoot("dashboard", "/?dashboard=1", async () => undefined);
      await shoot("day_popup", "/?dashboard=1", () => page.locator("button[aria-current=date]:visible, button:visible:has-text(' task')").first().click({ timeout: 5000 }));
      await shoot("handover_runbook", "/more/handover", () => page.locator("summary:visible", { hasText: "Part C" }).first().click());
      await shoot("handover_close", "/more/handover", () => page.locator("summary:visible", { hasText: "Part D" }).first().click());
      await shoot("working_on_code", "/more/code", () => page.locator("summary:visible", { hasText: "Fill in .env.local" }).first().click());
      // The tour and what changed, replayed as Settings does; and three sections of the guide.
      await shoot("tour_new_1", "/?dashboard=1&tour=new", async () => undefined);
      await shoot("tour_new_4", "/?dashboard=1&tour=new", async () => { for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next" }).click(); });
      await shoot("tour_viewer", "/?dashboard=1&tour=viewer", async () => undefined);
      await shoot("tour_returning", "/?dashboard=1&tour=returning", async () => undefined);
      await shoot("guide_event_page", "/more/guide?open=the-event-page#the-event-page", async () => undefined);
      await shoot("guide_sync_review", "/more/guide?open=sync-review#sync-review", async () => undefined);
      await shoot("guide_standards", "/more/guide?open=standards#standards", async () => undefined);
      await shoot("sync_review_notes", "/more/sync", () => page.getByText("Keeping the documents readable").click());
      await shoot("equipment_item", "/equipment", () => page.getByRole("button", { name: /Curved Stages/ }).first().click());
      await shoot("ideas_board", "/summer/ideas", async () => undefined);
      await shoot("ideas_settle", "/summer/ideas", () => page.getByRole("button", { name: "What became of it?" }).first().click());
      await shoot("equipment_add", "/equipment", () => page.getByRole("button", { name: "Add item" }).first().click());
      // Saves one throwaway pre-doors check on preview; smoke:fixture drop removes it and its change.
      await shoot("record_in_manual", "/more/standards/pre-doors", async () => {
        await page.getByRole("button", { name: "Add" }).first().click();
        const sheet = page.getByRole("dialog");
        await sheet.getByLabel("Check", { exact: true }).fill(`SMOKE check ${breakpoint.name}`);
        await sheet.getByLabel("What done looks like").fill("Seen at a glance.");
        await sheet.getByLabel("Why, in one line").fill("Smoke picture");
        await sheet.getByRole("button", { name: "Add to the standard" }).click();
        await page.getByText("Record this in the Manual").first().waitFor({ timeout: 10000 });
      });
    }

    /*
     * A party from a term that has ended, reached by its id while the active
     * term is selected in the header: the page says it is read-only and shows
     * no write control. The fixture prints the id; verify passes it here.
     */
    if (process.env.SMOKE_PAST_EVENT) {
      const route = `/events/${process.env.SMOKE_PAST_EVENT}`;
      await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 45_000 });
      const text = await page.locator("body").innerText();
      const writes = await page
        .getByRole("button", { name: /Import results|Import again|Discard import|Correct figures|Pick a password|Re-roll|^Clear$|Log a post/ })
        .count();
      const readOnly = /read-only/i.test(text);
      checked++;
      if (!readOnly || writes > 0) {
        problems.push({
          route,
          breakpoint: breakpoint.name,
          kind: "past-term",
          detail: writes > 0 ? `${writes} write control(s) shown on an ended term's event` : "the page does not say it is read-only",
        });
        console.log(`FAIL ${breakpoint.name.padEnd(7)} ${route.padEnd(20)} past term: ${writes} write control(s), read-only ${readOnly}`);
      } else {
        console.log(`ok   ${breakpoint.name.padEnd(7)} ${route.padEnd(20)} past term: read-only, no write control`);
      }
      if (process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/${breakpoint.name}_past_event.png`, fullPage: true });
    }

    failures.push(...problems);
    await page.close();
    await context.close();
  }

  // Schema drift is invisible until a page touches a missing column.
  const health = await fetch(`${BASE}/api/health`).catch(() => null);
  const healthBody = health ? await health.json() : null;
  checked++;
  if (!health || !health.ok) {
    failures.push({
      route: "/api/health",
      breakpoint: "server",
      kind: "health",
      detail: JSON.stringify(healthBody ?? "unreachable"),
    });
    console.log(`FAIL server  /api/health        ${health?.status ?? "—"}`);
  } else {
    console.log(
      `ok   server  /api/health        200 · schema ${healthBody.schema.applied}/${healthBody.schema.expected}`,
    );
  }

  // The equipment and stock report downloads, dated, from both pages; nothing is written.
  for (const route of ["/equipment", "/stock"]) {
    checked++;
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await context.newPage();
    const problem = await (async () => {
      await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
      await dismissTour(page);
      const [download] = await Promise.all([page.waitForEvent("download", { timeout: 20_000 }), page.getByRole("button", { name: "Export report" }).click()]);
      const name = download.suggestedFilename();
      if (!/^\d{4}-\d{2}-\d{2} Equipment & Stock Report\.pdf$/.test(name)) return `named ${name}`;
      const path = process.env.SMOKE_SHOTS ? `${process.env.SMOKE_SHOTS}/${name}` : await download.path();
      if (process.env.SMOKE_SHOTS) await download.saveAs(path);
      const head = readFileSync(path).subarray(0, 5).toString();
      if (head !== "%PDF-") return "not a PDF";
      // The app cannot write to Drive: the page says where the file goes, and links the folder.
      const status = page.getByRole("status").filter({ hasText: "Save this to the reports folder" });
      await status.waitFor({ timeout: 5_000 });
      // A fresh install has no folder yet: then the page points at Settings → Documents instead.
      const folder = await status.getByRole("link", { name: "Open the reports folder" }).getAttribute("href", { timeout: 2_000 }).catch(() => null);
      const settings = await status.getByRole("link", { name: "Set the reports folder in Settings → Documents" }).getAttribute("href", { timeout: 2_000 }).catch(() => null);
      if (!folder?.startsWith("https://drive.google.com/drive/folders/") && settings !== "/more/documents") return "no link to the reports folder, nor to where it is set";
      if (process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/desktop_report_saved${route.replace(/\W+/g, "_")}.png` });
      return null;
    })().catch((error: Error) => error.message.split("\n")[0]);
    console.log(`${problem ? "FAIL" : "ok  "} report  ${route.padEnd(16)} ${problem ?? "dated Equipment & Stock Report PDF"}`);
    if (problem) failures.push({ route, breakpoint: "desktop", kind: "report", detail: problem });
    await context.close();
  }

  /*
   * Photos, in a real browser at a phone's size, on the fixture's own item. A
   * phone photo — 3,000 × 2,000 pixels, EXIF saying "turn 90°", and GPS — goes
   * through the item sheet; what the server stored must be upright, no more
   * than 1,280 px, compressed, and free of location data. Then the item is
   * filled to three, and a fourth is refused by the server.
   */
  {
    checked++;
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, acceptDownloads: true });
    const page = await context.newPage();
    const problem = await (async () => {
      await page.goto(`${BASE}/equipment`, { waitUntil: "networkidle" });
      await dismissTour(page);
      await page.getByRole("button", { name: /SMOKE photo item/ }).first().click();
      const sheet = page.getByRole("dialog");
      await sheet.getByRole("button", { name: "Take a photo" }).waitFor();
      await page.waitForTimeout(600); // the sheet slides up
      if (process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/mobile_open_item_photo_empty.png` });
      const plain = Buffer.from(
        (await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.width = 3000;
          canvas.height = 2000;
          const context = canvas.getContext("2d")!;
          const gradient = context.createLinearGradient(0, 0, 3000, 2000);
          gradient.addColorStop(0, "#1e5b3e");
          gradient.addColorStop(1, "#d8d2c4");
          context.fillStyle = gradient;
          context.fillRect(0, 0, 3000, 2000);
          context.fillStyle = "#111";
          context.font = "bold 360px sans-serif";
          context.fillText("TOP ↑", 120, 420);
          return canvas.toDataURL("image/jpeg", 0.92);
        })).split(",")[1],
        "base64",
      );
      const upload = (buffer: Buffer, name: string) => sheet.getByTestId("choose-photo").setInputFiles({ name, mimeType: "image/jpeg", buffer });
      await upload(withPhoneExif(plain), "IMG_0001.jpg");
      const main = sheet.locator('img[alt="SMOKE photo item"]');
      await main.waitFor({ timeout: 20_000 });
      const stored = await (await page.request.get(`${BASE}${await main.getAttribute("src")}`)).body();
      const info = imageInfo(stored);
      if (!info) return "the stored photo is not a JPEG or WebP";
      if (info.width !== 853 || info.height !== 1280) return `stored ${info.width}×${info.height}, not 853×1280: not turned upright, or not redrawn to 1,280`;
      if (hasMetadata(stored) || stored.includes("GPS-SMOKE")) return "the stored photo still carries its location data";
      if (stored.length > 260_000) return `stored ${stored.length} bytes, well over the 200 KB the redraw aims for`;
      if (process.env.SMOKE_SHOTS) await page.screenshot({ path: `${process.env.SMOKE_SHOTS}/mobile_open_item_photo.png` });
      // Three photos an item: two more, then a fourth, sent past the disabled button, is refused by the server.
      for (const n of [2, 3]) {
        await upload(plain, `IMG_000${n}.jpg`);
        await sheet.getByRole("button", { name: `Photo ${n}` }).waitFor({ timeout: 20_000 });
      }
      if (!(await sheet.getByRole("button", { name: "Choose a photo" }).isDisabled())) return "a fourth photo is still offered";
      await upload(plain, "IMG_0004.jpg");
      await sheet.getByRole("alert").filter({ hasText: "keeps 3 photos" }).waitFor({ timeout: 20_000 });
      // The report, now with a photo in it: its thumbnail column.
      if (process.env.SMOKE_SHOTS) {
        await page.goto(`${BASE}/equipment`, { waitUntil: "networkidle" });
        const [download] = await Promise.all([page.waitForEvent("download", { timeout: 20_000 }), page.getByRole("button", { name: "Export report" }).click()]);
        await download.saveAs(`${process.env.SMOKE_SHOTS}/report-with-photos.pdf`);
      }
      return null;
    })().catch((error: Error) => error.message.split("\n")[0]);
    console.log(`${problem ? "FAIL" : "ok  "} photos  mobile  ${problem ?? "redrawn upright, 1,280 px, no location data; a fourth refused"}`);
    if (problem) failures.push({ route: "/equipment", breakpoint: "mobile", kind: "photos", detail: problem });
    await context.close();
  }

  /*
   * The retired equipment docs are gone from Reference, not left behind as empty
   * pages. The section's loading state starts the response before the page can
   * say 404, so the status is 200 and the not-found page is what proves it.
   */
  for (const slug of ["equipment-in-house", "equipment-rental"]) {
    checked++;
    const response = await fetch(`${BASE}/reference/${slug}`).catch(() => null);
    const body = response ? await response.text() : "";
    const ok = response?.status === 404 || body.includes("NEXT_HTTP_ERROR_FALLBACK;404");
    console.log(`${ok ? "ok  " : "FAIL"} retired /reference/${slug} ${ok ? "not found" : (response?.status ?? "—")}`);
    if (!ok) failures.push({ route: `/reference/${slug}`, breakpoint: "server", kind: "status", detail: `expected the not-found page, got ${response?.status ?? "no response"}` });
  }

  /*
   * Opt-in, because it leaves the machine: SMOKE_PUSH=chrome (or msedge) turns
   * notifications on in that installed browser, sends the test through its real
   * push service — Google's FCM, Windows' WNS — checks the service worker
   * showed it, and turns them off again. Needs the VAPID keys.
   *
   * A real browser and a real profile, both on purpose: Playwright's bundled
   * Chromium has no push-service credentials, and every browser disables push
   * in an incognito-style context. The window is visible while it runs.
   */
  if (process.env.SMOKE_PUSH) {
    const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "smoke-push-")), {
      channel: process.env.SMOKE_PUSH,
      headless: false,
    });
    await context.grantPermissions(["notifications"], { origin: BASE });
    const page = context.pages()[0] ?? (await context.newPage());
    const step = async (name: string, run: () => Promise<string | null>) => {
      const problem = await run().catch((error: Error) => error.message.split("\n")[0]);
      console.log(`${problem ? "FAIL" : "ok  "} push    ${process.env.SMOKE_PUSH} · ${name}${problem ? ` — ${problem}` : ""}`);
      if (problem) failures.push({ route: "/more/notifications", breakpoint: "push", kind: "push", detail: `${name}: ${problem}` });
      return !problem;
    };
    const outcome = () =>
      page
        .getByText(/On for this device\.|Off on this device\.|Sent\. It should arrive/)
        .or(page.getByRole("alert"))
        .first();

    await page.goto(`${BASE}/more/notifications`, { waitUntil: "networkidle" });
    const on =
      (await step("turn on", async () => {
        await page.getByRole("button", { name: "Turn on notifications" }).click();
        await page.getByText("On for this device.").or(page.getByRole("alert")).first().waitFor({ timeout: 20_000 });
        return (await page.getByRole("alert").count()) > 0 ? await page.getByRole("alert").innerText() : null;
      })) &&
      (await step("send a test", async () => {
        await page.getByRole("button", { name: "Send a test" }).click();
        await outcome().waitFor({ timeout: 20_000 });
        if ((await page.getByRole("alert").count()) > 0) return page.getByRole("alert").innerText();
        const shown = await page.waitForFunction(
          async () => {
            const registration = await navigator.serviceWorker.getRegistration("/");
            const notes = (await registration?.getNotifications()) ?? [];
            return notes.map((note) => note.title).join("|") || false;
          },
          undefined,
          { timeout: 20_000 },
        );
        return (await shown.jsonValue()) ? null : "the service worker showed nothing";
      }));
    if (on || (await page.getByText("On for this device.").count()) > 0) {
      await step("turn off", async () => {
        await page.getByRole("button", { name: "Turn off" }).click();
        await page.getByText("Off on this device.").waitFor({ timeout: 20_000 });
        return null;
      });
    }
    await context.close();
  }

  await browser.close();

  console.log(`\n${checked} checks.`);
  if (failures.length > 0) {
    console.error(`\n${failures.length} failure(s):`);
    for (const failure of failures) {
      console.error(
        `  [${failure.breakpoint}] ${failure.route} (${failure.kind}): ${failure.detail}`,
      );
    }
    process.exit(1);
  }
  console.log("no page errors, console errors, failed requests, or overflow.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

/**
 * A JPEG as a phone writes it: an EXIF block after the JFIF header, with
 * orientation 6 (the camera was turned: rotate 90° to view) and a GPS entry.
 * The tag "GPS-SMOKE" rides along so its absence afterwards is easy to prove.
 */
function withPhoneExif(jpeg: Buffer) {
  const tiff = Buffer.from([
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // "MM", 42, IFD0 at 8
    0x00, 0x02, // two entries
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, // Orientation = 6
    0x88, 0x25, 0x00, 0x04, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x26, // GPS IFD at 38
    0x00, 0x00, 0x00, 0x00, // no next IFD
    0x00, 0x01, // GPS IFD: one entry
    0x00, 0x01, 0x00, 0x02, 0x00, 0x00, 0x00, 0x02, 0x4e, 0x00, 0x00, 0x00, // GPSLatitudeRef = "N"
    0x00, 0x00, 0x00, 0x00,
  ]);
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff, Buffer.from("GPS-SMOKE 43.66N 79.39W", "latin1")]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);
  // After SOI and the JFIF APP0 segment, where cameras put it.
  const afterApp0 = jpeg[3] === 0xe0 ? 4 + ((jpeg[4] << 8) | jpeg[5]) : 2;
  return Buffer.concat([jpeg.subarray(0, afterApp0), app1, jpeg.subarray(afterApp0)]);
}
