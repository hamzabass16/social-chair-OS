import { Users } from "lucide-react";

import { AppHeader } from "@/components/app/app-header";
import { NoEventSelected } from "@/components/app/no-event";
import { RosterBuilder } from "@/components/app/roster-builder";
import { EventPostsEditor } from "@/components/app/event-posts-editor";
import { PageBody } from "@/components/ui/page-body";
import { cohortLabel, loadRanking } from "@/lib/brother-ranking";
import { loadEventContext } from "@/lib/event-context";
import { loadRiskCalls } from "@/lib/risk-calls";
import { loadRoster, validateRoster } from "@/lib/roster";
import { requireOperator } from "@/lib/session";
import { HOUSE_TIME_ZONE } from "@/lib/timeline";
import { formatInTimeZone } from "date-fns-tz";

export const metadata = { title: "Roster" };

export default async function RosterPage() {
  const user = await requireOperator();
  const { term, events, viewedEvent, readOnly } = await loadEventContext();

  if (!viewedEvent) {
    return (
      <>
        <AppHeader title="Roster" />
        <PageBody>
          <NoEventSelected
            icon={Users}
            what="The job roster"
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

  const data = await loadRoster(viewedEvent.id);
  const validation = validateRoster(data);
  /*
   * Ranked against the term this event belongs to, not the active one. Building
   * a roster for a past event should order brothers by what they were doing
   * then — the alternative reorders history from today's standings.
   */
  // Always the active cohort, explicitly: this ranks who can be assigned
  // tonight, and a graduated brother must never widen the denominator here.
  const ranking = await loadRanking(
    { kind: "TERM", termId: term.viewed?.id ?? null },
    "ACTIVE",
  );

  // 12-hour without a suffix, matching the Manual's own export format and the
  // way brothers say the times aloud: "10:00–11:30", not "22:00–23:30".
  const shiftTime = (starts: Date, ends: Date) =>
    `${formatInTimeZone(starts, HOUSE_TIME_ZONE, "h:mm")}–${formatInTimeZone(ends, HOUSE_TIME_ZONE, "h:mm")}`;

  return (
    <>
      <AppHeader
        title="Roster"
        subtitle={`${viewedEvent.name} · ${validation.filled}/${validation.required} filled`}
      />
      <PageBody>
        <RosterBuilder
          canEdit={user.role === "ADMIN" && !readOnly}
          event={{
            name: viewedEvent.name,
            date: viewedEvent.date,
            type: viewedEvent.type,
            riskCalls: await loadRiskCalls(),
          }}
          posts={data.posts.map((post) => ({
            id: post.id,
            area: post.area,
            name: post.name,
            brothersRequired: post.brothersRequired,
            brothersMax: post.brothersMax,
            brothersNote: post.brothersNote,
            description: post.description,
          }))}
          shifts={data.shifts.map((shift) => ({
            id: shift.id,
            label: shift.label,
            time: shiftTime(shift.startsAt, shift.endsAt),
          }))}
          cells={Object.fromEntries(data.byCell)}
          roster={data.roster.map((brother) => ({
            id: brother.id,
            name: brother.name,
            gradClass: brother.gradClass,
            score: ranking.scores.get(brother.id) ?? null,
          }))}
          rankedBy={ranking.eventCount === 0 ? null : term.viewed?.label ?? null}
          cohortNote={cohortLabel(ranking)}
          validation={validation}
        />
        <EventPostsEditor
          eventId={viewedEvent.id}
          canEdit={user.role === "ADMIN" && !readOnly}
          posts={data.posts.map((post) => ({ id: post.id, area: post.area, name: post.name, brothersRequired: post.brothersRequired, brothersMax: post.brothersMax, brothersNote: post.brothersNote, description: post.description }))}
        />
      </PageBody>
    </>
  );
}
