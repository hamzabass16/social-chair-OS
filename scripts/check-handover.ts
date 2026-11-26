/**
 * An open handover follows the handover standard: amended steps update their
 * unticked copies, retired steps leave them, added steps join; a ticked step is
 * never touched, and an account's step is not the standard's.
 *
 *   npm run check:handover
 */
import assert from "node:assert/strict";

import { planHandoverFollow, type OpenItem, type TemplateStep } from "../lib/handover-follow";

let checks = 0;
const is = (actual: unknown, expected: unknown, what: string) => {
  checks++;
  assert.deepStrictEqual(actual, expected, what);
};

const step = (key: string, title: string, why = "Because.", extra: Partial<TemplateStep> = {}): TemplateStep => ({ key, group: "In the app", title, why, ...extra });
const item = (id: string, templateKey: string | null, title: string, done = false, extra: Partial<OpenItem> = {}): OpenItem => ({
  id,
  templateKey,
  accountId: null,
  group: "In the app",
  title,
  why: "Because.",
  steps: [],
  warning: null,
  href: null,
  done,
  sortOrder: Number(id.replace(/\D/g, "")),
  ...extra,
});

{
  const template = [
    step("equipment-docs", "Record the house's equipment in the app", "Walk the storage locations.", { group: "Incoming chair", href: "/equipment" }),
    step("sign-in", "Confirm they have signed in"),
    step("steward", "Technical steward: confirm or remove", "A role, not a person.", { steps: ["Confirm.", "Or remove."] }),
    step("new-step", "A step added this summer"),
  ];
  const items = [
    item("i1", "equipment-docs", "Populate both equipment docs in Drive", false, { group: "Incoming chair", why: "Walk the storage locations and fill both docs." }),
    item("i2", "sign-in", "Confirm they have signed in"),
    item("i3", "steward", "Technical steward: confirm or remove", true, { why: "A role, not a person.", steps: ["Confirm."] }),
    item("i4", "old-step", "A step the standard no longer has"),
    item("i5", "older-step", "A retired step already ticked", true),
    item("i6", "github", "GitHub repository: hand it over", false, { accountId: "acc1", group: "External accounts" }),
    item("i7", null, "A step the chair added himself"),
  ];
  const plan = planHandoverFollow(template, items);
  is(
    plan.update,
    [{ id: "i1", templateKey: "equipment-docs", to: { group: "Incoming chair", title: "Record the house's equipment in the app", why: "Walk the storage locations.", steps: [], warning: null, href: "/equipment" } }],
    "an amended step updates its unticked copy, every field",
  );
  is(plan.remove, [{ id: "i4", templateKey: "old-step" }], "a retired step leaves the open handover when unticked");
  is(plan.kept, [{ id: "i3", templateKey: "steward", reason: "amended" }, { id: "i5", templateKey: "older-step", reason: "retired" }], "a ticked step is never touched, and named");
  is(plan.add.map((row) => [row.templateKey, row.title, row.sortOrder]), [["new-step", "A step added this summer", 8]], "a new step joins at the end");
  is(plan.update.some((row) => row.id === "i6") || plan.remove.some((row) => row.id === "i6"), false, "an account's step is not the standard's");
  is(plan.update.some((row) => row.id === "i7") || plan.remove.some((row) => row.id === "i7"), false, "a step the chair added himself is his, never the standard's");
}

{
  // Nothing to do when the copy already matches, however the fields are ordered.
  const template = [step("a", "A", "Why A.", { steps: ["one"], warning: "Careful.", href: "/x" })];
  const items = [item("i1", "a", "A", false, { why: "Why A.", steps: ["one"], warning: "Careful.", href: "/x" })];
  is(planHandoverFollow(template, items), { add: [], update: [], remove: [], kept: [] }, "a copy that matches is left alone");
  is(planHandoverFollow([], []), { add: [], update: [], remove: [], kept: [] }, "nothing from nothing");
}

console.log(`check:handover: all passed (${checks} assertions)`);
