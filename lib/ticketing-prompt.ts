/*
 * The ticketing bridge, as words to send. Pure: the same inputs give the same
 * text, whatever the system is called and whoever runs it. Nothing here names
 * a person or a system; the Integrations record does.
 */

export type BridgeInput = {
  /** What the ticketing system is called, as its owner says it. */
  systemName: string;
  ownerName: string | null;
  /** How the system can talk to another: push on each change, an API to poll, or file exports only. */
  mode: "push" | "poll" | "export";
  /** Its stack, if known: "Next.js on Vercel", "Google Apps Script", "Shopify"… */
  stack: string;
  /** The app's address, for the endpoints. */
  appUrl: string;
  /** The contract and Door data sections of the brief, verbatim. */
  contract: string;
  /** Anything the chair wants the builder to know. */
  notes: string;
};

const MODE = {
  push: "It can send an HTTP request when something changes (a webhook or a server function). Build the push: on every new submission, edit, payment change and check-in, POST to the ingest endpoint, retrying on failure with backoff. Resending is safe.",
  poll: "It has an API another program can read, but cannot send requests itself. Build a small scheduled job — anywhere free that can run every few minutes — that reads new and changed submissions from the system's API and POSTs them to the ingest endpoint. Keep a cursor (the last modified time seen) so each run sends only changes; resending is safe.",
  export: "It can only export files. Do not build a bridge: export the CSV and import it on the app's event page, which is built and never goes away. Instead, list what the system would need (an API or a webhook) for a real bridge later, and what the CSV must contain meanwhile.",
} as const;

export function bridgePrompt(input: BridgeInput) {
  const system = input.systemName.trim() || "the ticketing system";
  const who = input.ownerName?.trim() ? `${input.ownerName.trim()}, who runs ${system}` : `the person who runs ${system}`;
  return [
    `You are helping ${who}, connect it to a fraternity chapter's party operations app. The system is already live: it sells the tickets, reconciles the payments and scans at the door. Build a bridge onto it as it is, not a new system, and build the ticketing system's side only; the app's side is fixed and described below.`,
    "",
    "## The rule that shapes everything",
    "The ticketing system reports facts; the app makes decisions. Send who submitted, how many guys and girls, who invited them, what was paid and whether the e-transfer matched. Never send an approval decision. Never send bank details, e-transfer reference numbers or email bodies: reconciliation stays inside the ticketing system, and only the conclusion crosses — paid or not, how much, when. The door is the same: send kinds, counts, times and amounts, never names or payment details. Everything the door should report is under Door data below.",
    "",
    "## The system",
    `- Name: ${system}`,
    `- Stack: ${input.stack.trim() || "not given — ask before writing code"}`,
    `- How it can talk: ${MODE[input.mode]}`,
    ...(input.notes.trim() ? [`- Notes from the chair: ${input.notes.trim()}`] : []),
    "",
    "## The app",
    `- Base URL: ${input.appUrl}`,
    "- Auth: `Authorization: Bearer <key>`, a key the Social Chair issues. Store it as a secret, never in code.",
    "",
    input.contract.trim(),
    "",
    "## What to deliver",
    "1. Before any code, a field-by-field gap list: for every field in the contract and in Door data above, what the system already records, what is missing, and how it would add each missing field (a column, a scanner prompt, a setting). Cover the door as fully as the guest list: partial group check-ins (how many of a group actually came in), door entries by kind (paid at the door, sorority, a promo's free entry, a comp), each entry's time, the promo label on a free entry, and the end-of-night counts (refused at the door, when each promo's cap was hit).",
    "2. The answers to: what is a stable id for one submission (it becomes `sourceId`) and for one door entry; does a submission carry a group; how is the inviter recorded; which timestamps exist and in what zone; what counts as a matched payment; how an event in the system maps to the app's event id; is there a test instance.",
    "3. The mapping from the system's fields to the payloads above, field by field, guest push and door entries both, with anything missing called out.",
    "4. The code, in the system's own stack, with retries, idempotent resends, and one log line per call.",
    "5. A test plan against the app's preview deployment with fake guests only: a new guest, a resend, an edit, a short payment, a check-in; then a group of three where two come in, a paid-at-door entry, a sorority entry, and a promo free entry past its cap.",
    "6. What to do if it breaks on the night: revoke the key, export the CSV, import it on the event page, and enter the door clicker's counts by hand.",
  ].join("\n");
}

export function firstMessage(input: Pick<BridgeInput, "systemName" | "ownerName">) {
  const system = input.systemName.trim() || "your ticketing system";
  const hey = input.ownerName?.trim() ? `Hey ${input.ownerName.trim().split(/\s+/)[0]}` : "Hey";
  return `${hey} — I've taken over as Social Chair and want to wire ${system} into the chair's operations app before the next party, so the guest list, payments and check-ins flow in without CSV exports. The app side is mostly ready: the scanner can already check bans, and the guest fields match what ${system} collects. Could we sit down for 30 minutes this week? I'd like to agree how a submission is identified, how inviters and payments are recorded, and whether ${system} can push each change to one endpoint with retries. I'll send the exact request format beforehand. No e-transfer or bank details ever leave ${system} — only "paid, how much, when".`;
}
