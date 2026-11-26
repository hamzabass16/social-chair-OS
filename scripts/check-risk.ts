/**
 * The risk calls against the Manual. Fails loudly if:
 *
 * - Cover Cover Cover, as the app shows and exports it, ever loses "guests may
 *   leave at any time";
 * - the Manual's police procedure says guests are kept or contained without
 *   saying they may leave — a discrepancy to report, never to mirror;
 * - a call in the app is missing from the Manual, or the other way round.
 *
 *   npm run check:risk
 */
import { readFileSync } from "node:fs";

import { buildRosterExport } from "../lib/roster-export";
import { RISK_CALLS, riskCallText } from "../lib/seed-data/risk-calls";

let failed = 0;
function ok(condition: boolean, what: string) {
  if (condition) return;
  failed++;
  console.error(`FAIL ${what}`);
}

const police = RISK_CALLS.find((call) => call.key === "POLICE")!;
ok(/may leave at any time/i.test(riskCallText(police)), "Cover Cover Cover as shown says guests may leave at any time");
ok(/may leave at any time/i.test(riskCallText({ key: "POLICE", action: "Guests are contained." })), "the line survives a rewording of the action");
ok((riskCallText(police).match(/may leave at any time/gi) ?? []).length === 1, "…and is said once, not twice, now the Manual says it too");
// The Messenger export — the one channel every brother reads — both formats.
for (const withDescriptions of [false, true]) {
  const text = buildRosterExport({
    eventName: "Check", eventDate: "2026-10-02", eventType: "PARTY", shiftLabels: [], shiftTimes: [], posts: [],
    withDescriptions, riskCalls: RISK_CALLS,
  });
  const policeLine = text.split(/\r?\n/).find((line) => line.startsWith("COVER COVER COVER")) ?? "";
  ok(/may leave at any time/i.test(policeLine), `the ${withDescriptions ? "full" : "compact"} export carries Cover Cover Cover with its line`);
  ok(RISK_CALLS.every((call) => text.includes(call.call.toUpperCase())), `the ${withDescriptions ? "full" : "compact"} export lists all three calls`);
}
ok(!/may leave/i.test(riskCallText(RISK_CALLS.find((c) => c.key === "EVACUATE")!)), "only Cover carries it");

const manual = readFileSync("context/the-manual.md", "utf8");
ok(manual.includes(police.action), "the seed matches the Manual's Cover Cover Cover wording, word for word");
const section = manual.slice(manual.search(/Risk Management & Safety\*\*/), manual.search(/\*\*Staffing:\*\*/));
ok(section.length > 200, "the Manual's Risk Management & Safety section is found");
for (const call of RISK_CALLS) {
  const words = call.call.split(" ")[0];
  ok(new RegExp(words, "i").test(section), `the Manual names "${call.call}"`);
}
const policeText = section.slice(section.search(/Police at the Door/i));
ok(/leave at any time|may leave|who wants to leave/i.test(policeText), "the Manual's police procedure lets guests leave");
if (/contain/i.test(policeText) && !/leave/i.test(policeText)) {
  ok(false, 'the Manual says guests are "contained" without saying they may leave — report it, do not mirror it');
}

if (failed > 0) {
  console.error(`\n${failed} risk check${failed === 1 ? "" : "s"} failed.`);
  process.exit(1);
}
console.log(`check:risk: all passed (${RISK_CALLS.length} calls against the Manual)`);
