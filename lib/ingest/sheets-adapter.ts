import { parseGuestCsv } from "@/lib/ingest/csv-adapter";
import type { GuestSourceAdapter, ParseResult } from "@/lib/ingest/types";

/**
 * A Google Sheet, read through its own CSV export endpoint.
 *
 * The second adapter exists mostly to prove the first one is an abstraction
 * rather than a CSV parser with a label on it: everything below the fetch is
 * shared, and this file is the whole cost of a new source.
 *
 * Requires the sheet to be link-shared. Google answers an unshared sheet with a
 * sign-in page and a 200, so a successful fetch is not evidence of success and
 * the body has to be inspected.
 */

const SHEET_ID = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/;
const GID = /[#&]gid=([0-9]+)/;

export function toCsvExportUrl(input: string): string | null {
  const id = input.match(SHEET_ID)?.[1];
  if (!id) return null;
  const gid = input.match(GID)?.[1];
  const url = new URL(
    `https://docs.google.com/spreadsheets/d/${id}/export`,
  );
  url.searchParams.set("format", "csv");
  if (gid) url.searchParams.set("gid", gid);
  return url.toString();
}

export class SheetsFetchError extends Error {}

/** Two megabytes is roughly ten times the largest historical export. */
const MAX_BYTES = 2_000_000;

export async function fetchSheetCsv(input: string) {
  const url = toCsvExportUrl(input);
  if (!url) {
    throw new SheetsFetchError(
      "That is not a Google Sheets link. Copy the URL from the address bar.",
    );
  }

  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) {
    throw new SheetsFetchError(
      `Google refused the sheet (${response.status}). Set link sharing to “Anyone with the link can view”.`,
    );
  }

  const text = await response.text();

  if (text.length > MAX_BYTES) {
    throw new SheetsFetchError("That sheet is too large to import.");
  }

  // A sign-in page comes back as HTML with a 200.
  if (/^\s*</.test(text) || text.toLowerCase().includes("<!doctype html")) {
    throw new SheetsFetchError(
      "Google returned a sign-in page rather than the sheet. Set link sharing to “Anyone with the link can view”.",
    );
  }

  return text;
}

export const sheetsGuestAdapter: GuestSourceAdapter<{ url: string }> = {
  source: "SHEETS",
  label: "Google Sheet",
  async parse({ url }): Promise<ParseResult> {
    const text = await fetchSheetCsv(url);
    return { ...parseGuestCsv(url, text), source: "SHEETS" };
  },
};
