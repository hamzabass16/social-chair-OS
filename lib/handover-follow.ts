/*
 * An open handover follows the handover standard. A step amended in Settings →
 * Standards updates its copy on the open handover; a step retired leaves it; a
 * step added joins it. A step already ticked is never touched: it records what
 * was done, in the words it was done under. Account steps are the accounts'
 * own and are not in the standard. Pure; `npm run check:handover` holds it.
 */

export type TemplateStep = {
  key: string;
  group: string;
  title: string;
  why: string;
  steps?: string[];
  warning?: string | null;
  href?: string | null;
};

export type OpenItem = {
  id: string;
  templateKey: string | null;
  accountId: string | null;
  group: string;
  title: string;
  why: string;
  steps: string[];
  warning: string | null;
  href: string | null;
  done: boolean;
  sortOrder: number;
};

export type Fields = Pick<OpenItem, "group" | "title" | "why" | "steps" | "warning" | "href">;

export type FollowPlan = {
  add: (Fields & { templateKey: string; sortOrder: number })[];
  update: { id: string; templateKey: string; to: Fields }[];
  remove: { id: string; templateKey: string }[];
  /** Ticked steps the standard has changed or dropped: left as they are, and named. */
  kept: { id: string; templateKey: string; reason: "amended" | "retired" }[];
};

const fieldsOf = (step: TemplateStep): Fields => ({
  group: step.group,
  title: step.title,
  why: step.why,
  steps: step.steps ?? [],
  warning: step.warning ?? null,
  href: step.href ?? null,
});

const same = (a: Fields, b: Fields) =>
  a.group === b.group && a.title === b.title && a.why === b.why && a.warning === b.warning && a.href === b.href && JSON.stringify(a.steps) === JSON.stringify(b.steps);

export function planHandoverFollow(template: TemplateStep[], items: OpenItem[]): FollowPlan {
  const plan: FollowPlan = { add: [], update: [], remove: [], kept: [] };
  const byKey = new Map(template.map((step) => [step.key, step]));
  const present = new Set(items.flatMap((item) => (item.templateKey && !item.accountId ? [item.templateKey] : [])));
  let sortOrder = Math.max(-1, ...items.map((item) => item.sortOrder)) + 1;

  for (const item of items) {
    // Account steps come from Settings → Accounts, not the standard.
    if (!item.templateKey || item.accountId) continue;
    const step = byKey.get(item.templateKey);
    if (!step) {
      if (item.done) plan.kept.push({ id: item.id, templateKey: item.templateKey, reason: "retired" });
      else plan.remove.push({ id: item.id, templateKey: item.templateKey });
      continue;
    }
    const to = fieldsOf(step);
    if (same(to, item)) continue;
    if (item.done) plan.kept.push({ id: item.id, templateKey: item.templateKey, reason: "amended" });
    else plan.update.push({ id: item.id, templateKey: item.templateKey, to });
  }
  for (const step of template) {
    if (present.has(step.key)) continue;
    plan.add.push({ ...fieldsOf(step), templateKey: step.key, sortOrder: sortOrder++ });
  }
  return plan;
}
