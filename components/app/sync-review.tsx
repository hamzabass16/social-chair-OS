"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import * as React from "react";

import Link from "next/link";

import { acknowledgeSectionAction, applyDocumentAction, keepAppAction, removeChairAction, resolveChangeAction } from "@/app/(app)/more/sync/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { groupByPaste, sharedPasteNote, type Difference, type Fields, type WhyOpen } from "@/lib/sync-engine";
import type { WordChange } from "@/lib/manual-sections";
import { richPaste, splitPaste } from "@/lib/owned-sentences";
import { CHANGE_LOG_SETUP, MODEL_SENTENCES, OWNED_NOTES } from "@/lib/sync-notes";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn, haptic } from "@/lib/utils";

export type ReviewDataset = {
  key: string;
  label: string;
  where: string;
  note: string;
  format: string;
  status: "ok" | "unreadable";
  reason: string | null;
  columns: { field: string; label: string }[];
  /** `baseline`: present at the dataset's first comparison, so adopting the document is the baseline, not an amendment. */
  differences: (Difference & { baseline: boolean; paste: { where: string; text: string } | null; name: string })[];
};

export type ReviewChange = { id: string; code: string; summary: string; reason: string; line: string; where: string | null; paste: string | null; why: WhyOpen };
export type ResolvedChange = { id: string; code: string; summary: string; reason: string; resolvedBy: string; resolvedAt: string };

/** Why the app has not closed this change yet, before anyone marks it resolved. */
function WhyStillOpen({ why }: { why: WhyOpen }) {
  const text = ((): string => {
    if (why.kind === "no-log") return `Looked for ${why.code}, but the Manual has no Change Log yet.`;
    const { code, typo, nearest, rows } = why;
    if (typo) return `Looked for ${code}. The Change Log has ${typo.code}, ${typo.distance === 1 ? "one character" : "two characters"} away: correct that row's code to ${code}.`;
    if (nearest?.sameWords) return `Looked for ${code}. This change's row is in the Change Log under ${nearest.code}: its code should be ${code}.`;
    if (nearest) return `Looked for ${code} among ${rows} Change Log rows: not there. The nearest row is ${nearest.code}, “${nearest.text}”, ${nearest.other ? "which is another change's row" : "which is another change"}. Add this change's row.`;
    return `Looked for ${code}: the Change Log has no rows yet. Add this change's row.`;
  })();
  return <p className="mt-2 text-footnote text-text-secondary">{text}</p>;
}

/** Closes a change by hand, only with a reason, which is kept with who and when. */
function ResolveForm({ id }: { id: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const action = useAction();
  if (!open) {
    return (
      <Button type="button" size="sm" variant="ghost" className="mt-1 min-h-11" onClick={() => setOpen(true)}>
        Mark as resolved
      </Button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => resolveChangeAction(id, reason));
      }}
    >
      <label className="min-w-0 flex-1 text-footnote text-text-secondary">
        Why is it resolved, in one line?
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={cn(field, "mt-1 text-footnote")} placeholder="The row is in the Log under the right code; the sync has not run yet" />
      </label>
      <Button type="submit" size="sm" className="min-h-11" disabled={action.pending || reason.trim().length < 8}>
        Mark as resolved
      </Button>
      {action.error ? <p role="alert" className="w-full text-footnote text-danger">{action.error}</p> : null}
    </form>
  );
}

/** Removes a chair from the chain, only with a reason, which is kept with who and when. */
function RemoveChairForm({ chair }: { chair: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const action = useAction();
  if (!open) {
    return (
      <Button type="button" size="sm" variant="ghost" className="mt-1 min-h-11" onClick={() => setOpen(true)}>
        Remove from the chain
      </Button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => removeChairAction(chair, reason));
      }}
    >
      <label className="min-w-0 flex-1 text-footnote text-text-secondary">
        Why did the row go, in one line?
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={cn(field, "mt-1 text-footnote")} placeholder="Removed from the Manual on purpose: he asked for his row to go" />
      </label>
      <Button type="submit" size="sm" className="min-h-11" disabled={action.pending || reason.trim().length < 8}>
        Remove from the chain
      </Button>
      {action.error ? <p role="alert" className="w-full text-footnote text-danger">{action.error}</p> : null}
    </form>
  );
}

export type ReviewSection = { key: string; label: string; changedOn: string | null; editors: { key: string; label: string }[] };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

export function CopyText({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className="min-h-11"
      onClick={async () => {
        try {
          // Rich where the browser allows it, so bold pastes into the Doc as bold, not as asterisks.
          const { plain, html } = richPaste(text);
          if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
            await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([plain], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
          } else {
            await navigator.clipboard.writeText(plain);
          }
          haptic();
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          // Refused: the text is on screen and selectable.
        }
      }}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? "Copied" : label}
    </Button>
  );
}

/** Paste text as it will look in the Doc: `**…**` shown bold, as the copy pastes it. */
function Styled({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*.+?\*\*)/g).map((part, index) =>
        part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={index}>{part.slice(2, -2)}</strong> : part,
      )}
    </>
  );
}

export function PasteBox({ where, text, label }: { where?: string; text: string; label?: string }) {
  return (
    <div className="mt-2 rounded-control border border-hairline bg-bg p-3">
      <p className="text-footnote text-text-secondary">
        {label ?? (
          <>
            In <span className="text-text">{where}</span>:
          </>
        )}
      </p>
      <pre className="data mt-1 whitespace-pre-wrap text-footnote text-text">
        <Styled text={text} />
      </pre>
      <div className="mt-2">
        <CopyText text={text} />
      </div>
    </div>
  );
}

/** An edit pasted, but not word for word: only the words that differ, or a line with nothing close, whole. */
function EditDiffers({ where, differs }: { where: string; differs: { line: string; changes: WordChange[] | null }[] }) {
  return (
    <div>
      <p className="text-footnote text-text-secondary">
        In <span className="text-text">{where.split(":")[0]}</span>, the old wording is gone, but {differs.length === 1 ? "a line doesn't" : "these lines don't"} read as expected yet.
      </p>
      {differs.map((differ) =>
        differ.changes ? (
          <ul key={differ.line} className="mt-2 grid gap-1 rounded-control border border-hairline bg-bg p-3 text-footnote">
            {differ.changes.map((change, index) => (
              <li key={index}>
                {change.after ? <span className="text-text-secondary">After “{change.after}”: </span> : <span className="text-text-secondary">At the start: </span>}
                {change.manual ? <>the Manual has “<span className="text-text line-through">{change.manual}</span>”</> : "the Manual has nothing"}
                {"; it should read "}
                {change.expected ? <>“<strong className="text-text">{change.expected}</strong>”</> : "nothing there"}.
              </li>
            ))}
          </ul>
        ) : (
          <PasteBox key={differ.line} label="Nothing in the Manual is close to this line. Paste it:" text={differ.line} />
        ),
      )}
    </div>
  );
}

/** A recorded change: the instruction as the label, and only the line to paste copied. */
function ChangePaste({ where, text }: { where: string; text: string }) {
  const { instruction, paste } = splitPaste(text);
  if (paste === null) {
    return (
      <p className="mt-2 rounded-control border border-hairline bg-bg p-3 text-footnote text-text">
        <span className="text-text-secondary">In {where}: </span>
        {instruction}
      </p>
    );
  }
  // The instruction names the place itself: "Under Handing Over the Role, add as a paragraph:".
  return <PasteBox label={instruction} text={paste} />;
}

function FieldsView({ fields, columns }: { fields: Fields | null; columns: ReviewDataset["columns"] }) {
  if (!fields) return <span className="text-text-secondary">Not there</span>;
  return (
    <dl className="grid gap-0.5">
      {columns
        .filter((column) => column.field in fields)
        .map((column) => (
          <div key={column.field} className="flex gap-2 text-footnote">
            <dt className="shrink-0 text-text-secondary">{column.label}</dt>
            <dd className="min-w-0 break-words text-text">{String(fields[column.field] ?? "—")}</dd>
          </div>
        ))}
    </dl>
  );
}

const TITLE: Record<Difference["kind"], string> = {
  "doc-changed": "Changed in the document",
  "doc-removed": "Removed from the document",
  "doc-renamed": "Possibly renamed in the document",
  "app-changed": "Changed in the app: add it to the document",
  "app-removed": "Removed in the app: remove it from the document",
  "app-renamed": "Renamed in the app: rename it in the document",
  conflict: "Changed on both sides, differently",
};

function DifferenceRow({ dataset, d }: { dataset: ReviewDataset; d: ReviewDataset["differences"][number] }) {
  const action = useAction();
  const [reason, setReason] = React.useState("");
  const [result, setResult] = React.useState<{ changeLog: string | null; paste: { where: string; text: string } | null } | null>(null);
  const docSide = d.kind === "doc-changed" || d.kind === "doc-removed" || d.kind === "doc-renamed" || d.kind === "conflict";
  // A reason is owed for anything but a plain addition, once the baseline is set.
  // As the server decides it: a change to, or removal of, something the app already has.
  const amends = d.kind === "doc-removed" || d.kind === "doc-renamed" || (d.kind === "doc-changed" && d.base !== null) || (d.kind === "conflict" && d.app !== null);
  const owesReason = amends && !d.baseline;
  const before = d.kind === "doc-renamed" || d.kind === "app-renamed" ? d.from.fields : d.kind === "conflict" ? (d.app?.fields ?? null) : "base" in d && d.base ? d.base.fields : d.kind === "doc-removed" ? d.app.fields : null;
  const after =
    d.kind === "doc-renamed" || d.kind === "app-renamed" ? d.to.fields : d.kind === "doc-changed" ? d.doc.fields : d.kind === "app-changed" ? d.app.fields : d.kind === "conflict" ? (d.doc?.fields ?? null) : null;

  return (
    <li className="px-4 py-3">
      <p className="text-subhead font-medium">{d.name}</p>
      <p className="text-footnote text-text-secondary">
        {TITLE[d.kind]}
        {d.baseline && amends ? " · first comparison: the baseline, no Change Log line" : ""}
      </p>
      <div className="mt-2 grid gap-3 lg:grid-cols-2">
        <div className="rounded-control bg-surface-2 p-2">
          <p className="mb-1 text-caption text-text-tertiary">{d.kind === "conflict" ? "The app" : "Before"}</p>
          <FieldsView fields={before} columns={dataset.columns} />
        </div>
        <div className="rounded-control bg-surface-2 p-2">
          <p className="mb-1 text-caption text-text-tertiary">{d.kind === "conflict" ? "The document" : "Now"}</p>
          <FieldsView fields={after} columns={dataset.columns} />
        </div>
      </div>

      {action.error ? (
        <p role="alert" className="mt-2 text-footnote text-danger">
          {action.error}
        </p>
      ) : null}

      {result ? (
        <div role="status" className="mt-2">
          {result.changeLog ? (
            <>
              <p className="text-footnote text-text-secondary">Resolved. Now add this line to the Manual&apos;s Change Log; it stays open until the next sync finds it there.</p>
              <PasteBox where="The Manual → Change Log" text={result.changeLog} />
            </>
          ) : null}
          {result.paste ? <PasteBox {...result.paste} /> : null}
          {!result.changeLog && !result.paste ? <p className="text-footnote text-text-secondary">Resolved.</p> : null}
        </div>
      ) : docSide ? (
        <div className="mt-3 grid gap-2">
          {amends ? (
            <label className="grid gap-1 text-footnote text-text-secondary">
              {owesReason ? "Why, in one line" : "Why, only if this is a real change (optional)"}
              <input className={field} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Recorded with your name and the date" />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="min-h-11"
              disabled={action.pending || (owesReason && !reason.trim())}
              onClick={() =>
                void action.run(async () => {
                  const r = await applyDocumentAction(dataset.key, d.key, amends && reason.trim() ? reason : null);
                  if (r.ok) setResult(r);
                  return r;
                })
              }
            >
              {d.kind === "doc-removed" ? "Remove from the app" : d.kind === "conflict" ? "Use the document's" : "Apply to the app"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11"
              disabled={action.pending}
              onClick={() =>
                void action.run(async () => {
                  const r = await keepAppAction(dataset.key, d.key);
                  if (r.ok) setResult(r);
                  return r;
                })
              }
            >
              Keep the app&apos;s
            </Button>
          </div>
        </div>
      ) : d.paste ? (
        <PasteBox {...d.paste} />
      ) : null}
    </li>
  );
}

/**
 * Settings → Sync review. Every difference between a document and the app,
 * each one step from resolved. The app never writes to Drive: what the
 * document needs is text to paste, and it clears itself on the next sync.
 */
function SectionRow({ section }: { section: ReviewSection }) {
  const action = useAction();
  return (
    <li className="px-4 py-3">
      <p className="text-subhead">
        The Manual&apos;s {section.label} section changed{section.changedOn ? ` on ${section.changedOn}` : ""}. Check whether the app&apos;s {section.label} needs the same change.
      </p>
      {action.error ? (
        <p role="alert" className="mt-1 text-footnote text-danger">
          {action.error}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {section.editors.map((editor) => (
          <Link key={editor.key} href={`/more/standards/${editor.key}`} className="inline-flex min-h-11 items-center rounded-control border border-hairline px-3 text-subhead text-accent-text hover:underline">
            Open {editor.label}
          </Link>
        ))}
        <Button size="sm" variant="ghost" className="min-h-11" disabled={action.pending} onClick={() => void action.run(() => acknowledgeSectionAction(section.key))}>
          No app change needed
        </Button>
      </div>
    </li>
  );
}

export function SyncReview({
  datasets,
  sections,
  changes,
  changeLogFound,
  greens,
  edits,
  resolved,
  chain,
}: {
  datasets: ReviewDataset[];
  /** Manual sections the app holds the working copy of, changed with no app change waiting there. */
  sections: ReviewSection[];
  changes: ReviewChange[];
  changeLogFound: boolean;
  /** The Greens: new names in the doc to approve, and names added here to paste into the doc. */
  greens: { pending: number; toPaste: string[] };
  /** Manual edits outside the app-owned sections: text only, gone once pasted. */
  edits: { key: string; where: string; text: string | null; differs: { line: string; changes: WordChange[] | null }[] | null }[];
  /** Change Log items closed by hand: their history. */
  resolved: ResolvedChange[];
  /** Chairs the board knows whose row is no longer in the Footprints table, and the removals recorded. */
  chain: { unreadable: string | null; missing: { name: string; chairClass: string | null; reign: string | null; ideas: number }[]; removed: { chair: string; reason: string; by: string | null; at: string }[] };
}) {
  return (
    <>
      {chain.missing.length || chain.unreadable ? (
        <ListSection
          header={chain.missing.length ? `The chain · ${chain.missing.length}` : "The chain"}
          footer="A chair the board knows whose row is no longer in the Footprints table keeps his place and his ideas until you say the row went on purpose. Leave it, and the chain keeps him until the row is back."
        >
          {chain.unreadable ? (
            <p className="px-4 py-3 text-footnote text-warn">
              The Footprints table could not be read, so nothing is asked about the chain until it can: {chain.unreadable}
            </p>
          ) : null}
          {chain.missing.map((chair) => (
            <div key={chair.name} className="px-4 py-3">
              <p className="text-body">{chair.name}&apos;s row is no longer in the Footprints table: removed on purpose, or a reading problem?</p>
              <p className="mt-1 text-footnote text-text-secondary">
                {[chair.chairClass, chair.reign].filter(Boolean).join(" · ")}
                {chair.ideas ? ` · ${chair.ideas} idea${chair.ideas === 1 ? "" : "s"} on the board, kept as they are` : ""}
              </p>
              <RemoveChairForm chair={chair.name} />
            </div>
          ))}
        </ListSection>
      ) : null}
      {chain.removed.length ? (
        <details className="mb-6 px-4 lg:px-0">
          <summary className="min-h-11 cursor-pointer list-none py-2 text-subhead text-accent-text">Removed from the chain · {chain.removed.length}</summary>
          <ul className="grid gap-2 pb-2 text-footnote text-text-secondary">
            {chain.removed.map((row) => (
              <li key={row.chair}>
                <span className="text-text">{row.chair}</span> — {row.reason} <span className="data">· {row.by ?? "unknown"} · {houseTime(row.at, "d MMM yyyy")}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {edits.length ? (
        <ListSection
          header={`Edits for the Manual · ${edits.length}`}
          footer="These sections are the Manual's own, so they owe no Change Log line. Each goes away by itself once a sync finds the new wording."
        >
          <ul className="divide-y divide-hairline">
            {edits.map((edit) => (
              <li key={edit.key} className="px-4 py-3">
                {edit.differs ? (
                  <EditDiffers where={edit.where} differs={edit.differs} />
                ) : edit.text ? (
                  <PasteBox where={edit.where} text={edit.text} />
                ) : (
                  <p className="rounded-control border border-hairline bg-bg p-3 text-footnote text-text">{edit.where}.</p>
                )}
              </li>
            ))}
          </ul>
        </ListSection>
      ) : null}

      {changes.length ? (
        <ListSection
          header={`Waiting for the Change Log · ${changes.length}`}
          footer="Each change needs its line in the Manual's Change Log. It closes by itself when a sync finds the code there. The app checks the Change Log line, not the section's wording."
        >
          {!changeLogFound ? (
            <div className="px-4 pt-3">
              <p className="text-footnote text-warn">
                The Manual has no Change Log yet. Add a heading “Change Log” at the very end, as a Heading 1, with this table header, then paste the lines under it. At a lower level it would sit inside Handing Over the Role, and every line would read as a change there.
              </p>
              <PasteBox where="The Manual, at the very end, as a Heading 1" text={CHANGE_LOG_SETUP} />
            </div>
          ) : null}
          <ul className="divide-y divide-hairline">
            {groupByPaste(changes).map((group) => (
              <li key={group[0].id} className="px-4 py-3">
                {group.length > 1 ? (
                  <p className="mb-2 text-footnote text-warn">{sharedPasteNote(group.length)}</p>
                ) : null}
                {group.map((change) => (
                  <div key={change.id}>
                    <p className="text-subhead">{change.summary}</p>
                    <p className="text-footnote text-text-secondary">Why: {change.reason}</p>
                  </div>
                ))}
                {group[0].where && group[0].paste ? <ChangePaste where={group[0].where} text={group[0].paste} /> : null}
                {group.map((change) => (
                  <div key={change.id} className="mt-2">
                    <PasteBox where={`The Manual → Change Log${group.length > 1 ? `, the row for ${change.code}` : ""}`} text={change.line} />
                    <WhyStillOpen why={change.why} />
                    <ResolveForm id={change.id} />
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </ListSection>
      ) : null}

      {sections.length ? (
        <ListSection header={`The Manual changed · ${sections.length}`} footer="The app holds the working copy of these sections. Make the same change in the app and record it, or say no app change is needed — a typo fix, say. Either is kept with your name and the date.">
          <ul className="divide-y divide-hairline">
            {sections.map((section) => (
              <SectionRow key={section.key} section={section} />
            ))}
          </ul>
        </ListSection>
      ) : null}

      {datasets.map((dataset) => (
        <ListSection
          key={dataset.key}
          header={`${dataset.label}${dataset.differences.length ? ` · ${dataset.differences.length}` : ""}`}
          footer={dataset.where}
        >
          {dataset.status === "unreadable" ? (
            <p className="flex gap-2 px-4 py-3 text-subhead">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
              <span>
                <span className="font-medium">Couldn&apos;t be read.</span> {dataset.reason} The app keeps its last good copy and reports no differences until the document reads again.
              </span>
            </p>
          ) : dataset.differences.length === 0 ? (
            <p className="flex items-center gap-2 px-4 py-3 text-subhead text-text-secondary">
              <Check className="size-4 text-ok" aria-hidden /> In sync.
            </p>
          ) : (
            <ul className={cn("divide-y divide-hairline")}>
              {dataset.differences.map((d) => (
                <DifferenceRow key={`${d.kind}:${d.key}`} dataset={dataset} d={d} />
              ))}
            </ul>
          )}
        </ListSection>
      ))}

      <ListSection
        header={`The Greens${greens.pending + greens.toPaste.length ? ` · ${greens.pending + greens.toPaste.length}` : ""}`}
        footer="New names in the doc wait for approval. Names added in the app are drawn at once, and pasted into the doc."
      >
        {greens.pending === 0 && greens.toPaste.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-3 text-subhead text-text-secondary">
            <Check className="size-4 text-ok" aria-hidden /> In sync.
          </p>
        ) : null}
        {greens.pending ? (
          <a href="/more/greens" className="flex min-h-11 items-center px-4 py-3 text-subhead text-accent-text hover:underline">
            {greens.pending} new {greens.pending === 1 ? "name" : "names"} in the doc to approve or deny
          </a>
        ) : null}
        {greens.toPaste.length ? (
          <div className="px-4 pb-3">
            <PasteBox where="The Greens in Drive, one per line" text={greens.toPaste.join("\n")} />
          </div>
        ) : null}
      </ListSection>

      {resolved.length ? (
        <details className="mb-8 rounded-card bg-surface">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-body font-medium">Resolved by hand · {resolved.length}</summary>
          <ul className="divide-y divide-hairline border-t border-hairline">
            {resolved.map((change) => (
              <li key={change.id} className="px-4 py-3">
                <p className="text-subhead">
                  {change.summary} <span className="data text-footnote text-text-secondary">{change.code}</span>
                </p>
                <p className="text-footnote text-text-secondary">
                  Resolved by {change.resolvedBy}, {change.resolvedAt}: {change.reason}
                </p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <details className="mb-8 rounded-card bg-surface">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-body font-medium">Keeping the documents readable</summary>
        <div className="grid gap-4 border-t border-hairline px-4 py-3">
          <p className="text-footnote text-text-secondary">Every piece of text the documents keep, in one place. Put each note in italics on its own line, directly under its heading. If a section stops matching its format, the app says it couldn&apos;t be read — it never reads that as items removed.</p>
          {datasets.map((dataset) => (
            <div key={dataset.key}>
              <p className="text-subhead font-medium">{dataset.label}</p>
              <p className="text-footnote text-text-secondary">{dataset.where}. {dataset.format}</p>
              <PasteBox where="directly under the section's heading, in italics" text={dataset.note} />
            </div>
          ))}
          <p className="text-subhead font-medium">The sections the app holds the working copy of</p>
          {OWNED_NOTES.map((owned) => (
            <PasteBox key={owned.heading} where={`The Manual, directly under the heading ${owned.heading}, in italics`} text={owned.note} />
          ))}
          <p className="text-subhead font-medium">The sync model, in the Manual&apos;s words</p>
          <p className="text-footnote text-text-secondary">Restore these if an edit loses them: they tell the next chair how the app and the documents stay in step.</p>
          {MODEL_SENTENCES.map((sentence) => (
            <PasteBox key={sentence.where} where={sentence.where} text={sentence.text} />
          ))}
          <p className="text-subhead font-medium">The Change Log</p>
          <PasteBox where="The Manual, at the very end, as a Heading 1" text={CHANGE_LOG_SETUP} />
        </div>
      </details>
    </>
  );
}
