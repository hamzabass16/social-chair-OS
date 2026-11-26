import { formatDistanceToNowStrict } from "date-fns";
import { History, TriangleAlert } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { ReferenceDocument } from "@/components/app/reference-document";
import { ListLinkRow, ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { beverageConsistency, beverageFactsFrom } from "@/lib/beverage-doc";
import { REFERENCE_DOCS, driveUrl, findDoc } from "@/lib/reference/documents";
import { effectiveDocs, loadDocumentVersion, loadDocumentVersions, loadSyncedDocument } from "@/lib/drive-sync";
import { loadApprovedGreens } from "@/lib/greens";
import {
  annotationsFor,
  renderMarkdown,
  renderReferenceDoc,
} from "@/lib/reference/render";
import { requireOperator } from "@/lib/session";
import { houseTime } from "@/lib/timeline";

export function generateStaticParams() {
  return REFERENCE_DOCS.map((doc) => ({ slug: doc.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = findDoc(slug);
  return { title: doc?.title ?? "Reference" };
}

const VERSION_ID = /^[a-z0-9]{8,40}$/;

export default async function ReferenceDocPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  await requireOperator();
  const { slug } = await params;
  const { version: versionId } = await searchParams;

  const doc = findDoc(slug);
  if (!doc) notFound();

  /*
   * The synced copy when there is a good one, the repository mirror otherwise.
   * A sync that failed never cleared `content`, so a failure still renders the
   * last version that parsed; the mirror is only for a document that has never
   * synced at all. Both go through the same allowlisting renderer.
   */
  // A document excluded from sync never renders a synced copy, even if a row
  // exists — a second lock behind the sync's own, for The Greens' filter.
  const [synced, versions] = doc.syncFromDrive
    ? await Promise.all([loadSyncedDocument(doc.slug), loadDocumentVersions(doc.slug)])
    : [undefined, []];

  // A past version, when one is asked for: what the document said then.
  const past =
    doc.syncFromDrive && versionId && VERSION_ID.test(versionId) && versionId !== versions[0]?.id
      ? await loadDocumentVersion(doc.slug, versionId)
      : undefined;
  if (versionId && doc.syncFromDrive && versionId !== versions[0]?.id && !past) notFound();

  // The Greens' export is never kept: the page is the names an ADMIN approved.
  const greens = doc.storeContent === false ? await loadApprovedGreens() : null;
  const content = greens
    ? [
        "# The Greens",
        "",
        "The AP password pool, used and recycled one per event, drawn at the 6:00 PM T−0 guest list lock. These are the approved names; new ones in Drive wait in Settings → The Greens.",
        "",
        ...greens.map((entry) => `- ${entry.name}${entry.addedInApp ? " *(added in the app)*" : ""}`),
      ].join("\n")
    : (past?.content ?? synced?.content);
  // The Greens is from Drive once it has synced; before that its entries were seeded from the repository copy.
  const rendered = content ? renderMarkdown(content, greens && !synced?.syncedAt ? "repo" : "drive") : renderReferenceDoc(doc);
  const changed = synced?.contentChangedAt ?? synced?.syncedAt;
  const freshness = past
    ? null
    : greens
      ? synced?.syncedAt
        ? `approved names · synced ${houseTime(synced.syncedAt, "EEE d MMM, h:mm a")}`
        : null
      : changed
        ? `last changed ${formatDistanceToNowStrict(changed)} ago`
        : null;

  /*
   * The Beverage doc prints figures it derives from its own prices. When a
   * price is re-verified and a derived figure is not, the doc disagrees with
   * itself; the app computes from the prices and says which figures to redo.
   */
  const beverage = doc.slug === "beverage" && !past ? beverageFactsFrom(synced?.content) : null;
  const beverageNotes = beverage
    ? [
        ...(beverage.reason ? [`${beverage.reason} The calculator uses the prices last checked in with the app.`] : []),
        ...beverage.identity,
        ...(synced?.content && beverage.source === "doc"
          ? beverageConsistency(synced.content, beverage.facts).map(
              ({ label, figure }) => `The doc no longer shows ${figure} for ${label}, which its prices now give. Update that figure in Drive.`,
            )
          : []),
      ]
    : [];

  return (
    <>
      <AppHeader title={doc.title} subtitle={doc.summary} />
      <PageBody>
        {past ? (
          <div className="mb-6 flex flex-wrap items-center gap-3 rounded-card border border-warn/40 bg-warn/10 px-4 py-3 text-subhead">
            <History className="size-4 shrink-0 text-warn" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="font-medium">The version of {houseTime(past.syncedAt, "d MMMM yyyy")}.</span>{" "}
              <span className="text-text-secondary">Not the current one.</span>
            </span>
            <Link
              href={`/reference/${doc.slug}` as Route}
              className="inline-flex min-h-11 items-center text-accent-text underline-offset-2 hover:underline"
            >
              Read the current version
            </Link>
          </div>
        ) : null}
        {beverageNotes.length > 0 ? (
          <div role="status" className="mb-6 rounded-card border border-warn/40 bg-warn/10 px-4 py-3 text-subhead">
            <p className="flex items-center gap-2 font-medium">
              <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
              The Beverage doc needs a pass.
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-10 text-text-secondary">
              {beverageNotes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <ReferenceDocument
          html={rendered.html}
          headings={rendered.headings}
          annotations={annotationsFor(rendered.headings)}
          statedUpdate={rendered.statedUpdate}
          source={rendered.source}
          driveHref={driveUrl((await effectiveDocs()).find((d) => d.slug === doc.slug)?.driveFileId ?? doc.driveFileId)}
          syncedLabel={freshness}
          syncError={past ? null : (synced?.lastError ?? null)}
        />

        {/*
          Every text the document has had, so the chair after this one can read
          what it said last term. A version is kept only when the text changed,
          never when the file was merely opened or touched.
        */}
        {versions.length > 1 ? (
          <ListSection header="History" className="mt-8" footer="A version is kept each time the text changes in Drive.">
            {versions.map((version, index) => (
              <ListLinkRow
                key={version.id}
                href={(index === 0 ? `/reference/${doc.slug}` : `/reference/${doc.slug}?version=${version.id}`) as Route}
                label={houseTime(version.syncedAt, "EEE d MMMM yyyy, h:mm a")}
                detail={index === 0 ? "Current" : undefined}
                value={version.contentHash.slice(0, 8)}
              />
            ))}
          </ListSection>
        ) : null}
      </PageBody>
    </>
  );
}
