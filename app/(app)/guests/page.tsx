import { ScrollText, Wallet } from "lucide-react";
import { format, parseISO } from "date-fns";
import Link from "next/link";

import { AppHeader } from "@/components/app/app-header";
import { NoEventSelected } from "@/components/app/no-event";
import {
  AutoApprovedSample,
  TriageQueue,
} from "@/components/app/triage-queue";
import { EmptyState } from "@/components/ui/empty-state";
import { ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { loadEventContext } from "@/lib/event-context";
import { loadPacingForecast } from "@/lib/pacing";
import { requireOperator } from "@/lib/session";
import {
  loadAutoApprovedSample,
  loadTriageQueue,
  loadTriageThroughput,
  loadUnpaid,
} from "@/lib/triage";

export const metadata = { title: "Guests" };

export default async function GuestsPage() {
  const user = await requireOperator();
  const { events, viewedEvent, readOnly } = await loadEventContext();

  if (!viewedEvent) {
    return (
      <>
        <AppHeader title="Guests" />
        <PageBody>
          <NoEventSelected
            icon={ScrollText}
            what="The guest list"
            events={events.map((event) => ({
              id: event.id,
              name: event.name,
              date: event.date,
              type: event.type,
            }))}
            viewedEventId={null}
            canCreate={user.role === "ADMIN" && !readOnly}
            readOnly={readOnly}
          />
        </PageBody>
      </>
    );
  }

  const [queue, auto, throughput, pacing, unpaid] = await Promise.all([
    loadTriageQueue(viewedEvent.id),
    loadAutoApprovedSample(viewedEvent.id),
    loadTriageThroughput(viewedEvent.id, viewedEvent.date),
    loadPacingForecast(viewedEvent),
    loadUnpaid(viewedEvent.id),
  ]);

  if (queue.total === 0) {
    return (
      <>
        <AppHeader title="Guests" subtitle={viewedEvent.name} />
        <PageBody>
          <ListSection>
            <EmptyState
              icon={ScrollText}
              title="No guest list yet"
              instruction="Import the guest list from the event page. Rows with nothing wrong approve on import; the rest come here in piles."
              action={null}
            />
          </ListSection>
        </PageBody>
      </>
    );
  }

  return (
    <>
      <AppHeader
        title="Guests"
        // What is left, never what exists. "400 submissions" is a wall.
        subtitle={
          queue.pending === 0
            ? `${viewedEvent.name} · all decided`
            : `${viewedEvent.name} · ${queue.pending} left of ${queue.total}`
        }
      />
      <PageBody>
        <div className="mb-5">
          <div className="flex items-baseline justify-between">
            <span className="section-header">Reviewed</span>
            <span className="data text-subhead">
              {queue.reviewed}/{queue.reviewable}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-[var(--accent-text)] transition-[width] duration-300"
              style={{ width: `${Math.round(queue.progress * 100)}%` }}
            />
          </div>
        </div>

        {/*
          Visible, but never work. These approve themselves the moment payment
          lands; putting them in the queue is what made the queue unfinishable.
        */}
        {queue.awaitingPayment > 0 ? (
          <Link
            href="/guests/unpaid"
            className="mb-5 flex items-center gap-3 rounded-card border border-hairline bg-surface px-4 py-3 transition-colors hover:border-text-tertiary"
          >
            <Wallet className="size-5 shrink-0 text-warn" aria-hidden />
            <span className="min-w-0 flex-1 text-subhead">
              <span className="data">{queue.awaitingPayment}</span> clean
              submissions waiting on money —{" "}
              <span className="data">{queue.awaitingPaymentGuests}</span>{" "}
              guests,{" "}
              <span className="data text-warn">
                ${Math.round(unpaid.owed).toLocaleString()}
              </span>{" "}
              owed.
              <span className="block text-footnote text-text-secondary">
                Not queue work: each approves itself when payment lands. Open the
                list to hand every brother their own people to chase.
              </span>
            </span>
            <span className="data shrink-0 text-caption text-text-tertiary">
              Chase
            </span>
          </Link>
        ) : null}

        {/*
          The caveat travels with the number, not in a document. A chair who
          trusts a projection built on two clean events over-buys, and the
          number that is wrong is a keg order.
        */}
        {pacing.projected !== null ? (
          <div className="mb-5 rounded-card border border-hairline bg-surface px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="section-header">
                Projected invites at T−{pacing.daysOut}
              </span>
              <span className="data text-caption text-text-tertiary">
                {pacing.soFar} in so far
              </span>
            </div>
            <p className="data mt-1 text-title-2">
              {pacing.projectedLow}–{pacing.projectedHigh}
            </p>
            <p className="mt-0.5 text-footnote text-warn">{pacing.caveat}</p>
          </div>
        ) : !pacing.open ? (
          <p className="mb-5 rounded-card border border-hairline bg-surface px-4 py-3 text-footnote text-text-secondary">
            Forecast starts when invites open on {format(parseISO(pacing.invitesOpen), "EEEE d MMMM")}.
          </p>
        ) : pacing.sampleSize > 0 && pacing.daysOut !== null ? (
          <p className="mb-5 rounded-card border border-hairline bg-surface px-4 py-3 text-footnote text-text-secondary">
            No projection: {pacing.caveat}
          </p>
        ) : null}

        <TriageQueue
          eventId={viewedEvent.id}
          batches={queue.batches}
          pending={queue.pending}
          canEdit={user.role === "ADMIN" && !readOnly}
        />

        <div className="mt-6">
          <AutoApprovedSample count={auto.count} sample={auto.sample} />
        </div>

        {/*
          The feature exists to fix throughput, so it reports throughput. The
          last figure is the one that matters: if it stays under half after a
          term, the design did not work.
        */}
        {throughput.decisions > 0 ? (
          <div className="mt-6">
            <ListSection
              header="Throughput"
              footer="Measured so the design can be judged rather than assumed. Sittings are split wherever there was more than five minutes between decisions."
            >
              <div className="grid grid-cols-2 gap-px bg-hairline sm:grid-cols-3">
                <div className="bg-surface px-4 py-3">
                  <p className="section-header">Median per decision</p>
                  <p className="data mt-1 text-title-3">
                    {throughput.medianSeconds === null
                      ? "—"
                      : `${throughput.medianSeconds}s`}
                  </p>
                </div>
                <div className="bg-surface px-4 py-3">
                  <p className="section-header">Cleared per sitting</p>
                  <p className="data mt-1 text-title-3">
                    {throughput.perSitting ?? "—"}
                  </p>
                  <p className="mt-0.5 text-footnote text-text-secondary">
                    {throughput.decisions} across {throughput.sittings} sitting
                    {throughput.sittings === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="col-span-2 bg-surface px-4 py-3 sm:col-span-1">
                  <p className="section-header">Cleared before doors</p>
                  <p
                    className={
                      throughput.clearedBeforeDoors !== null &&
                      throughput.clearedBeforeDoors < 0.5
                        ? "data mt-1 text-title-3 text-warn"
                        : "data mt-1 text-title-3"
                    }
                  >
                    {throughput.clearedBeforeDoors === null
                      ? "—"
                      : `${Math.round(throughput.clearedBeforeDoors * 100)}%`}
                  </p>
                </div>
              </div>
            </ListSection>
          </div>
        ) : null}
      </PageBody>
    </>
  );
}
