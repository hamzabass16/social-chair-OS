/**
 * The ordering score decides who a tired chair sees first in a list of thirty
 * names, so the arithmetic gets a check that fails loudly.
 *
 *   npm run check:score
 */
import assert from "node:assert/strict";

import {
  DEFAULT_WEIGHTS,
  scoreCohort,
  type ScoreInput,
} from "../lib/brother-score";

const base: ScoreInput = {
  id: "x",
  competency: 50,
  voluntaryHelp: 1,
  invites: 10,
  revenue: 100,
  girls: 5,
  guys: 5,
};
const brother = (id: string, over: Partial<ScoreInput> = {}): ScoreInput => ({
  ...base,
  id,
  ...over,
});

/* The strongest brother on a component takes all of it. */
{
  const scores = scoreCohort([
    brother("top", { invites: 240 }),
    brother("half", { invites: 120 }),
  ]);
  const top = scores.get("top")!.components.find((c) => c.key === "invites")!;
  const half = scores.get("half")!.components.find((c) => c.key === "invites")!;
  assert.equal(top.normalised, 1, "cohort best should score 1 on the component");
  assert.equal(half.normalised, 0.5, "half the best should score 0.5");
}

/* An unrated pledge is scored on what he has, not sunk for what he lacks. */
{
  const scores = scoreCohort([
    brother("rated", { competency: 10, invites: 100 }),
    brother("pledge", { competency: null, invites: 100 }),
  ]);
  const pledge = scores.get("pledge")!;
  const rated = scores.get("rated")!;
  assert.ok(
    pledge.score! > rated.score!,
    "an unrated brother must beat an equally busy brother rated 10/100",
  );
  assert.ok(
    !pledge.components.some((c) => c.key === "competency"),
    "competency must be dropped, not scored zero",
  );
  assert.equal(pledge.missing[0].key, "competency", "and it must be explained");
}

/* A flat cohort — first week of term — divides by nothing. */
{
  const scores = scoreCohort([
    brother("a", { invites: 0, revenue: 0, voluntaryHelp: 0, girls: 0, guys: 0 }),
    brother("b", { invites: 0, revenue: 0, voluntaryHelp: 0, girls: 0, guys: 0 }),
  ]);
  const a = scores.get("a")!;
  assert.ok(Number.isFinite(a.score!), `score should be a number, got ${a.score}`);
  assert.deepEqual(
    a.components.map((c) => c.key),
    ["competency"],
    "with nothing computed, only the hand-set rating remains",
  );
  assert.equal(a.components[0].share, 100, "and it carries the whole weight");
}

/* Nothing knowable at all is null, not zero. */
{
  const scores = scoreCohort([
    brother("blank", {
      competency: null,
      invites: 0,
      revenue: 0,
      voluntaryHelp: 0,
      girls: 0,
      guys: 0,
    }),
  ]);
  assert.equal(scores.get("blank")!.score, null, "unknown is not the same as bad");
}

/* One girl and no guys is not a perfect ratio. */
{
  const scores = scoreCohort([
    brother("tiny", { girls: 1, guys: 0, invites: 1 }),
    brother("real", { girls: 12, guys: 8, invites: 20 }),
  ]);
  assert.ok(
    !scores.get("tiny")!.components.some((c) => c.key === "ratio"),
    "a one-guest sample must not win the ratio component",
  );
  assert.ok(
    scores.get("real")!.components.some((c) => c.key === "ratio"),
    "a real sample must be scored",
  );
}

/* Whatever is dropped, the shares still describe a whole. */
{
  const rows = [
    brother("a", { competency: null }),
    brother("b", { girls: 0, guys: 0, invites: 0 }),
    brother("c"),
  ];
  for (const [id, score] of scoreCohort(rows)) {
    if (score.score === null) continue;
    const total = score.components.reduce((sum, c) => sum + c.share, 0);
    assert.ok(
      Math.abs(total - 100) < 1e-9,
      `${id}: shares add to ${total}, not 100`,
    );
    assert.ok(score.score >= 0 && score.score <= 100, `${id}: ${score.score} out of range`);
  }
}

/* A weight set to zero removes its component rather than scoring it. */
{
  const scores = scoreCohort([brother("a"), brother("b", { invites: 1 })], {
    ...DEFAULT_WEIGHTS,
    ratio: 0,
  });
  assert.ok(
    !scores.get("a")!.components.some((c) => c.key === "ratio"),
    "a zero weight should not appear in the breakdown",
  );
  assert.ok(
    !scores.get("a")!.missing.some((m) => m.key === "ratio"),
    "nor be reported as missing data — it was turned off on purpose",
  );
}

console.log("brother-score: all checks passed");
