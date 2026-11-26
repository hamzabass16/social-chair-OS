/*
 * "Apply to upcoming events": a deliberate step, separate from editing the
 * standard. Editing the standard changes new events only — the snapshot rule —
 * and this is how a chair brings events already created into line. It lists
 * exactly what would change, and it never touches a post someone is assigned
 * to, or an event whose guests were priced at the old tariff, without naming
 * it first. Pure; `npm run check:sync` covers it.
 */

import { slug } from "@/lib/slug";

export type StandardPost = { name: string; area: string; brothersRequired: number; brothersMax: number; brothersNote: string; description: string | null };
export type EventPost = StandardPost & { id: string; assigned: string[] };

export type PostOp =
  | { op: "add"; post: StandardPost }
  | { op: "update"; id: string; name: string; to: StandardPost; assigned: string[] }
  | { op: "remove"; id: string; name: string; assigned: string[] };

/** What one event's posts would become, matched by name. */
export function planPosts(standard: StandardPost[], current: EventPost[]): PostOp[] {
  const ops: PostOp[] = [];
  const byName = new Map(current.map((post) => [slug(post.name), post]));
  const wanted = new Set(standard.map((post) => slug(post.name)));
  for (const post of standard) {
    const have = byName.get(slug(post.name));
    if (!have) ops.push({ op: "add", post });
    else if (
      have.area !== post.area ||
      have.brothersRequired !== post.brothersRequired ||
      have.brothersMax !== post.brothersMax ||
      (have.brothersNote ?? "") !== (post.brothersNote ?? "") ||
      (have.description ?? "") !== (post.description ?? "")
    ) {
      ops.push({ op: "update", id: have.id, name: have.name, to: post, assigned: have.assigned });
    }
  }
  for (const post of current) if (!wanted.has(slug(post.name))) ops.push({ op: "remove", id: post.id, name: post.name, assigned: post.assigned });
  return ops;
}

/** The posts with brothers on them that an op would touch: what the chair must see first. */
export function named(ops: PostOp[]) {
  return ops.flatMap((op) => (op.op !== "add" && op.assigned.length ? [{ id: op.id, name: op.name, assigned: op.assigned, op: op.op }] : []));
}

/**
 * The ops to carry out. A post with assignments is touched only if the chair
 * acknowledged it by id; everything else goes ahead.
 */
export function executable(ops: PostOp[], acknowledged: Set<string>) {
  return ops.filter((op) => op.op === "add" || op.assigned.length === 0 || acknowledged.has(op.id));
}

export type Tier = { field: string; label: string; unitPrice: number };
export type TariffOp = { field: string; label: string; from: number | null; to: number };

/** An event's tariff against the standard. */
export function planTariff(standard: Tier[], current: Tier[]): TariffOp[] {
  return standard.flatMap((tier) => {
    const have = current.find((c) => c.field === tier.field);
    return have && have.unitPrice === tier.unitPrice && have.label === tier.label ? [] : [{ field: tier.field, label: tier.label, from: have?.unitPrice ?? null, to: tier.unitPrice }];
  });
}
