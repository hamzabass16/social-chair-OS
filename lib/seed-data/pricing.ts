/**
 * The current tariff. Snapshotted onto each event at creation, so changing it
 * here never rewrites what a past event charged.
 */
export type PricingRuleSeed = {
  label: string;
  unitPrice: string;
  /** The submission field the unit price multiplies. */
  appliesToField: "girls" | "guys";
};

export const PRICING_RULES: PricingRuleSeed[] = [
  { label: "Girls", unitPrice: "5.00", appliesToField: "girls" },
  { label: "Guys", unitPrice: "15.00", appliesToField: "guys" },
];
