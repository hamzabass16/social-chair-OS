/**
 * The roster ordering score.
 *
 * The Manual ranks brothers by a weighted hierarchy. This turns that hierarchy
 * into a number so the assignment picker can put the people who do the most at
 * the top of the list — and **nothing more than that**. The score sorts; it
 * never assigns. See `context/SPEC.md` § Brother ordering.
 *
 * Pure on purpose: no database, no `server-only`. Everything it needs arrives
 * as `ScoreInput[]`, which makes it the one piece of this feature that can be
 * checked by running it (see `npm run check:score`).
 */

export type WeightKey =
  | "invites"
  | "competency"
  | "voluntaryHelp"
  | "revenue"
  | "ratio";

export type ScoreWeights = Record<WeightKey, number>;

/** The Manual's hierarchy. Whole percents, editable in Settings. */
export const DEFAULT_WEIGHTS: ScoreWeights = {
  invites: 50,
  competency: 30,
  voluntaryHelp: 10,
  revenue: 5,
  ratio: 5,
};

export const COMPONENT_LABELS: Record<WeightKey, string> = {
  invites: "Invites",
  competency: "Competency",
  voluntaryHelp: "Voluntary help",
  revenue: "Revenue",
  ratio: "Girl-to-guy ratio",
};

/** Sixty percent of the score is computed; forty is somebody's judgement. */
export const COMPUTED_KEYS: WeightKey[] = ["invites", "revenue", "ratio"];

export type ScoreInput = {
  id: string;
  /** 0-100, or null when nobody has rated him yet. Null is not zero. */
  competency: number | null;
  voluntaryHelp: number;
  /** Headcount invited within the selected scope, rejections excluded. */
  invites: number;
  /** Confirmed money only. An unpaid submission is a debt, not a contribution. */
  revenue: number;
  girls: number;
  guys: number;
};

export type ComponentScore = {
  key: WeightKey;
  label: string;
  /** Weight after redistributing whatever this brother is missing. */
  share: number;
  /** What he actually did, formatted for display. */
  raw: string;
  /** 0-1, his standing against the strongest brother in the cohort. */
  normalised: number;
  /** Points this component puts on the board, out of 100. */
  points: number;
};

export type BrotherScore = {
  /** 0-100, or null when no component had anything to say about him. */
  score: number | null;
  components: ComponentScore[];
  /** Components that could not be scored, and why. */
  missing: { key: WeightKey; label: string; reason: string }[];
};

/**
 * The girl-to-guy ratio is 5% of the score and the easiest to distort: one
 * brother who brought a single girl and no guys would otherwise sit at the top
 * of that component. Below this many people the ratio is treated as unknown
 * and its weight is redistributed, the same as an unrated competency.
 */
const MIN_RATIO_SAMPLE = 5;

/**
 * Normalise against the cohort's strongest, not its range.
 *
 * Min-max normalisation — `(v - min) / (max - min)` — is the obvious choice and
 * the wrong one here. It scores the bottom brother zero on *every* component by
 * construction, which is a statement about the cohort rather than about him,
 * and it divides by zero the moment the cohort is flat (a new term, where every
 * brother has zero invites). Dividing by the maximum keeps zero meaning zero.
 */
function scaleAgainstBest(values: number[]) {
  const max = Math.max(0, ...values);
  return max <= 0 ? null : (value: number) => value / max;
}

const money = (value: number) =>
  `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/**
 * Score everyone at once. The cohort is the argument, not a global, because
 * "how does he compare" is only meaningful against a stated set of people —
 * the active roster, in a chosen window of events.
 */
export function scoreCohort(
  rows: ScoreInput[],
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): Map<string, BrotherScore> {
  const scale = {
    invites: scaleAgainstBest(rows.map((row) => row.invites)),
    revenue: scaleAgainstBest(rows.map((row) => row.revenue)),
    voluntaryHelp: scaleAgainstBest(rows.map((row) => row.voluntaryHelp)),
  };

  const result = new Map<string, BrotherScore>();

  for (const row of rows) {
    const headcount = row.girls + row.guys;
    const available: { key: WeightKey; normalised: number; raw: string }[] = [];
    const missing: BrotherScore["missing"] = [];

    const offer = (
      key: WeightKey,
      normalised: number | null,
      raw: string,
      reason: string,
    ) => {
      if (weights[key] <= 0) return;
      if (normalised === null) {
        missing.push({ key, label: COMPONENT_LABELS[key], reason });
        return;
      }
      available.push({ key, normalised, raw });
    };

    offer(
      "invites",
      scale.invites ? scale.invites(row.invites) : null,
      `${row.invites} invited`,
      "Nobody has invited anyone in this window yet.",
    );
    offer(
      "competency",
      row.competency === null ? null : row.competency / 100,
      row.competency === null ? "—" : `${row.competency}/100`,
      "Not yet rated. His other components carry the weight.",
    );
    offer(
      "voluntaryHelp",
      scale.voluntaryHelp ? scale.voluntaryHelp(row.voluntaryHelp) : null,
      `${row.voluntaryHelp} logged`,
      "No voluntary help logged for anyone yet.",
    );
    offer(
      "revenue",
      scale.revenue ? scale.revenue(row.revenue) : null,
      money(row.revenue),
      "No confirmed payments in this window yet.",
    );
    /*
     * The Manual calls this the girl-to-guy ratio and that is what the label
     * says, but it is scored as the proportion of girls in his headcount.
     * Girls ÷ guys is unbounded — one girl and no guys is infinite — and a
     * single outlier would flatten the component for everyone else under
     * normalisation. The displayed figure is the fraction actually scored, so
     * the points on screen can be checked against it.
     */
    offer(
      "ratio",
      headcount >= MIN_RATIO_SAMPLE ? row.girls / headcount : null,
      headcount === 0 ? "—" : `${row.girls} girls of ${headcount}`,
      `Fewer than ${MIN_RATIO_SAMPLE} guests — too few to read a ratio from.`,
    );

    /*
     * Redistribute rather than penalise. A brother missing a component is
     * scored on the components he has, which is why the shares below are
     * divided by the weight actually in play rather than by 100.
     */
    const inPlay = available.reduce((total, item) => total + weights[item.key], 0);

    if (inPlay <= 0) {
      result.set(row.id, { score: null, components: [], missing });
      continue;
    }

    const components = available.map((item) => {
      const share = (weights[item.key] / inPlay) * 100;
      return {
        key: item.key,
        label: COMPONENT_LABELS[item.key],
        share,
        raw: item.raw,
        normalised: item.normalised,
        points: share * item.normalised,
      };
    });

    components.sort((a, b) => b.points - a.points || b.share - a.share);

    result.set(row.id, {
      score: Math.round(components.reduce((sum, item) => sum + item.points, 0)),
      components,
      missing,
    });
  }

  return result;
}

/** Weights are whole percents that must add to 100, and at least one must bite. */
export function normaliseWeights(input: Partial<Record<WeightKey, number>>) {
  const weights = { ...DEFAULT_WEIGHTS, ...input } as ScoreWeights;
  const total = (Object.keys(DEFAULT_WEIGHTS) as WeightKey[]).reduce(
    (sum, key) => sum + (Number.isFinite(weights[key]) ? weights[key] : 0),
    0,
  );
  return { weights, total };
}
