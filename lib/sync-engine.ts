/*
 * The sync engine's comparison, pure. For each mirrored dataset there are
 * three versions of every item: the last one both sides agreed on, the
 * document's, and the app's. Comparing each side against the agreed version
 * says which side changed, and so what to do:
 *
 *   only the document  → apply to the app, one click
 *   only the app       → paste into the document (the app gives the text)
 *   both, the same way → nothing to do; the agreed version moves
 *   both, differently  → a conflict; the chair chooses
 *   removed on a side  → remove on the other, with a justification
 *
 * Items match by a stable key. One item gone and a similar one new, on the same
 * side, is offered as a possible rename rather than a delete plus an add.
 * `npm run check:sync` covers every row of that table.
 */

export type Fields = Record<string, string | number | boolean | null>;
export type Item = { key: string; fields: Fields };

export type Difference =
  | { kind: "doc-changed"; key: string; base: Item | null; doc: Item }
  | { kind: "app-changed"; key: string; base: Item | null; app: Item }
  | { kind: "doc-removed"; key: string; base: Item; app: Item }
  | { kind: "app-removed"; key: string; base: Item; doc: Item }
  | { kind: "conflict"; key: string; base: Item | null; doc: Item | null; app: Item | null }
  | { kind: "doc-renamed"; key: string; from: Item; to: Item }
  | { kind: "app-renamed"; key: string; from: Item; to: Item };

export type Comparison = {
  differences: Difference[];
  /** The agreed version after items both sides now share are folded in. */
  agreed: Item[];
};

/** Field-by-field equality, order-free, and null equal to missing. */
export function sameFields(a: Fields | undefined, b: Fields | undefined) {
  if (!a || !b) return a === b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  return true;
}

const same = (a: Item | undefined, b: Item | undefined) => (!a || !b ? a === b : sameFields(a.fields, b.fields));

/** How alike two items are, 0 to 1: the share of fields with equal values. */
export function likeness(a: Item, b: Item) {
  const keys = new Set([...Object.keys(a.fields), ...Object.keys(b.fields)]);
  if (keys.size === 0) return 0;
  let equal = 0;
  for (const key of keys) if ((a.fields[key] ?? null) === (b.fields[key] ?? null)) equal++;
  return equal / keys.size;
}

/** An item gone and a new one at least this alike, on one side, reads as a rename. */
export const RENAME_LIKENESS = 0.6;

export function compare(base: Item[], doc: Item[], app: Item[]): Comparison {
  const B = new Map(base.map((item) => [item.key, item]));
  const D = new Map(doc.map((item) => [item.key, item]));
  const A = new Map(app.map((item) => [item.key, item]));
  const keys = [...new Set([...B.keys(), ...D.keys(), ...A.keys()])];
  const agreed = new Map(B);
  const raw: Difference[] = [];

  for (const key of keys) {
    const b = B.get(key);
    const d = D.get(key);
    const a = A.get(key);
    if (same(d, a)) {
      // Both sides agree — changed the same way, or never changed.
      if (d) agreed.set(key, d);
      else agreed.delete(key);
      continue;
    }
    const docMoved = !same(d, b);
    const appMoved = !same(a, b);
    if (docMoved && !appMoved) {
      raw.push(d ? { kind: "doc-changed", key, base: b ?? null, doc: d } : { kind: "doc-removed", key, base: b!, app: a! });
    } else if (appMoved && !docMoved) {
      raw.push(a ? { kind: "app-changed", key, base: b ?? null, app: a } : { kind: "app-removed", key, base: b!, doc: d! });
    } else {
      raw.push({ kind: "conflict", key, base: b ?? null, doc: d ?? null, app: a ?? null });
    }
  }

  // Renames: on one side, an agreed item gone and a new one that looks like it.
  const differences: Difference[] = [];
  const used = new Set<Difference>();
  for (const side of ["doc", "app"] as const) {
    const gone = raw.filter((x): x is Extract<Difference, { kind: "doc-removed" | "app-removed" }> => x.kind === (side === "doc" ? "doc-removed" : "app-removed"));
    const added = raw.filter((x): x is Extract<Difference, { kind: "doc-changed" | "app-changed" }> => x.kind === (side === "doc" ? "doc-changed" : "app-changed") && x.base === null);
    for (const g of gone) {
      const to = side === "doc" ? (x: (typeof added)[number]) => (x as { doc: Item }).doc : (x: (typeof added)[number]) => (x as { app: Item }).app;
      const best = added
        .filter((x) => !used.has(x))
        .map((x) => ({ x, score: likeness(g.base, to(x)) }))
        .sort((p, q) => q.score - p.score)[0];
      if (best && best.score >= RENAME_LIKENESS) {
        used.add(g);
        used.add(best.x);
        differences.push({ kind: side === "doc" ? "doc-renamed" : "app-renamed", key: g.key, from: g.base, to: to(best.x) });
      }
    }
  }
  differences.push(...raw.filter((x) => !used.has(x)));
  return { differences, agreed: [...agreed.values()] };
}

/** A short code for a Change Log line: "CL-" and six letters and digits without look-alikes. */
export function changeCode(random: () => number = Math.random) {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "CL-";
  for (let i = 0; i < 6; i++) code += alphabet[Math.floor(random() * alphabet.length)];
  return code;
}

/** The Manual's Change Log section, found by heading; null when the Manual has none yet. */
export function changeLogOf(manual: string) {
  const lines = manual.split(/\r?\n/);
  const heading = (line: string) => line.match(/^(#{1,6})\s+(.*)$/);
  const clean = (text: string) => text.replace(/\{#[^}]*\}/g, "").replace(/[*_\\]/g, "").trim();
  const at = lines.findIndex((line) => {
    const h = heading(line);
    return h !== null && /^change log$/i.test(clean(h[2]));
  });
  if (at === -1) return null;
  const level = heading(lines[at])![1].length;
  const body: string[] = [];
  for (const line of lines.slice(at + 1)) {
    const h = heading(line);
    if (h && h[1].length <= level) break;
    body.push(line);
  }
  return body.join("\n");
}

/** Whether a justification's code has been pasted into the Change Log. */
export function isLogged(manual: string, code: string) {
  const log = changeLogOf(manual);
  return log !== null && log.replace(/\\/g, "").includes(code);
}

/** The line the app drafts for the Change Log: date, chair, what changed, why, code. */
export function changeLogLine(input: { date: string; chair: string; what: string; why: string; code: string }) {
  const cell = (text: string) => text.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
  return `| ${input.date} | ${cell(input.chair)} | ${cell(input.what)} | ${cell(input.why)} | ${input.code} |`;
}

/**
 * What a changed Manual section means for the app's working copy of it:
 * nothing if it has not changed; held while a change of the app's waits for its
 * Change Log line there; absorbed as that recording when the line lands; and
 * otherwise a new difference to check the app against.
 */
export function sectionOutcome(s: { changed: boolean; waiting: boolean; justLogged: boolean }): "none" | "hold" | "absorb" | "flag" {
  if (!s.changed) return "none";
  if (s.waiting) return "hold";
  return s.justLogged ? "absorb" : "flag";
}

/** A prose field is summarised as reworded; its before and after live in the app's history. */
export function fieldSummary(label: string, prose: boolean, before: string | number | boolean | null, after: string | number | boolean | null) {
  const long = prose || String(before ?? "").length > 40 || String(after ?? "").length > 40;
  return long ? `${label} reworded` : `${label} ${before ?? "—"} → ${after ?? "—"}`;
}

/** A stable identity for a difference: its kind and every side's fields, key order ignored. */
export function fingerprint(d: Difference) {
  const stable = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(stable)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, stable((value as Record<string, unknown>)[k])]))
        : value;
  return JSON.stringify(stable(d));
}

/**
 * Only a difference present, exactly as it is now, at the dataset's first
 * comparison is the baseline. One that appears later — or that changed since —
 * owes a reason, however long the first alignment takes.
 */
export function inBaseline(baseline: Record<string, string> | null, d: Difference) {
  return baseline !== null && Object.hasOwn(baseline, d.key) && baseline[d.key] === fingerprint(d);
}

/** The first item whose key another item already has: two rows would silently collapse into one. */
export function duplicateItem(items: Item[]): Item | null {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.key)) return item;
    seen.add(item.key);
  }
  return null;
}

/** Characters to change to turn one code into another. */
function editDistance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const kept = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = kept;
    }
  }
  return row[b.length];
}

const words = (text: string) => new Set(text.toLowerCase().replace(/[^a-z0-9+−-]+/g, " ").split(" ").filter((word) => word.length > 1 && !/^cl-/.test(word)));

/**
 * Why a change is still open, for Sync review to say before anyone marks it
 * resolved: what the app looked for, and the Change Log row nearest in wording
 * to the one it expects — with its code a near-miss of this one (a typo), this
 * change's row under another code, or another change's row altogether.
 * `otherCodes` are every other recorded change's codes: a row carrying one is
 * that change's, however alike the wording (a party and a darty task can
 * differ by a word).
 */
export function whyOpen(manual: string, change: { code: string; line: string }, otherCodes: string[] = []) {
  const log = changeLogOf(manual);
  if (log === null) return { kind: "no-log" as const, code: change.code };
  const rows = log
    .replace(/\\/g, "")
    .split(/\r?\n/)
    .map((text) => ({ text, code: text.match(/CL-[A-Z0-9]{6}/)?.[0] ?? null }))
    .filter((row): row is { text: string; code: string } => row.code !== null);
  const wanted = words(change.line);
  const score = (text: string) => {
    const have = words(text);
    const shared = [...wanted].filter((word) => have.has(word)).length;
    return shared / Math.max(1, new Set([...wanted, ...have]).size);
  };
  const nearest: (typeof rows)[number] & { similarity: number; distance: number } | undefined = rows.map((row) => ({ ...row, similarity: score(row.text), distance: editDistance(row.code, change.code) })).sort((a, b) => b.similarity - a.similarity || a.distance - b.distance)[0];
  const typo: { code: string; distance: number } | null = rows.map((row) => ({ code: row.code, distance: editDistance(row.code, change.code) })).filter((row) => row.distance > 0 && row.distance <= 2).sort((a, b) => a.distance - b.distance)[0] ?? null;
  return {
    kind: "missing" as const,
    code: change.code,
    rows: rows.length,
    /** A code in the Log one or two characters from this one. */
    typo,
    /** The row most like this change's, and whether it is this change's words under another code. */
    nearest: nearest ? { code: nearest.code, other: otherCodes.includes(nearest.code), text: nearest.text.replace(/^\|\s*|\s*\|$/g, "").split("|").map((cell) => cell.trim()).slice(2, 3)[0] ?? "", sameWords: nearest.similarity >= 0.9 && !otherCodes.includes(nearest.code) } : null,
  };
}

export type WhyOpen = ReturnType<typeof whyOpen>;

/** Open changes whose paste text is the same, together: the text is pasted once, each change's Change Log row still added. */
export function groupByPaste<T extends { id: string; where: string | null; paste: string | null }>(changes: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const change of changes) {
    const key = change.paste ? `${change.where}\u0000${change.paste}` : change.id;
    groups.set(key, [...(groups.get(key) ?? []), change]);
  }
  return [...groups.values()];
}

/** What a shared paste text asks for: the text once, and every change's own row. */
export function sharedPasteNote(count: number) {
  const rows = count === 2 ? "both Change Log rows" : `all ${count} Change Log rows`;
  return `These ${count === 2 ? "two" : count} changes share one text. Paste it once, and add ${rows}: each change closes only when its own code is in the Log.`;
}
