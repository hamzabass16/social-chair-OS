/**
 * The import is the only path by which wrong data reaches production, and two
 * defects lived here for weeks without a single symptom:
 *
 *   1. `at.guys < 0 && at.girls < 0` — only *both* headcount columns missing
 *      raised an error, so a renamed "Total number of girls" zeroed every girl
 *      in the file behind a clean report.
 *   2. The commit button was gated on `preview && metrics`, never on the error
 *      count, so the preview could read "Cannot import" above a working import.
 *
 * Neither was visible from the outside, which is what makes them tests rather
 * than patches. The button's own gate is asserted in the smoke run; what is
 * asserted here is the parse verdict both layers depend on.
 *
 *   npm run check:ingest
 */
import assert from "node:assert/strict";

import { parseGuestCsv } from "../lib/ingest/csv-adapter";

const HEADER =
  "Timestamp,Email Address,First Name,Last Name,Total number of guys,Total number of girls,Invited By,A/M";
const ROW = "2026-10-17 20:04:11,a@b.com,Sam,Lee,2,3,George,A";

const errorsOf = (result: ReturnType<typeof parseGuestCsv>) =>
  result.issues.filter((issue) => issue.level === "error");

/* A well-formed file parses with no errors, or the rest of this proves nothing. */
{
  const result = parseGuestCsv("good.csv", `${HEADER}\n${ROW}`);
  assert.equal(errorsOf(result).length, 0, "a good file must parse cleanly");
  assert.equal(result.guests.length, 1);
  assert.equal(result.guests[0].guys, 2);
  assert.equal(result.guests[0].girls, 3);
}

/*
 * The regression. Either headcount column missing is an error — the case that
 * used to pass silently is exactly one of them missing.
 */
for (const missing of ["guys", "girls"] as const) {
  const header = HEADER.replace(
    missing === "guys" ? "Total number of guys" : "Total number of girls",
    missing === "guys" ? "Guys attending" : "Girls attending",
  );
  const result = parseGuestCsv("renamed.csv", `${header}\n${ROW}`);
  const errors = errorsOf(result);

  assert.ok(
    errors.length > 0,
    `a renamed ${missing} column must raise an error, not import zeros`,
  );
  assert.ok(
    errors[0].message.toLowerCase().includes(missing),
    `the error must name which column is missing, got: ${errors[0].message}`,
  );
  /*
   * Rows still parse — that is the whole trap. The file looks importable and
   * the guard is the only thing standing between it and the database.
   */
  assert.ok(
    result.guests.length > 0,
    "rows still parse, which is why the error is the only protection",
  );
}

/*
 * Both missing stays an error, with the message that names both.
 *
 * The renames here have to miss every alias in FIELDS — "Guys" and "Girls" are
 * themselves accepted aliases, which this check caught when it was written
 * against them and correctly refused to call a found column missing.
 */
{
  const header = HEADER.replace("Total number of guys", "Male count").replace(
    "Total number of girls",
    "Female count",
  );
  const result = parseGuestCsv("both.csv", `${header}\n${ROW}`);
  const errors = errorsOf(result);
  assert.ok(errors.length > 0, "both missing must still be an error");
  assert.ok(
    errors[0].message.includes("No headcount columns"),
    `both missing should report the pair, got: ${errors[0].message}`,
  );
}

/*
 * An empty file is an error too, and a *different* one — the server action
 * distinguishes "nothing readable" from "readable but wrong", and reporting
 * the wrong one sends the chair looking at the wrong problem.
 */
{
  const result = parseGuestCsv("empty.csv", HEADER);
  assert.ok(errorsOf(result).length > 0, "a header with no rows is an error");
  assert.equal(result.guests.length, 0);
}

console.log("ingest: all checks passed");
