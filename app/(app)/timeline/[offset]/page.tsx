import { asc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { ApPassword } from "@/components/app/ap-password";
import { FightBan } from "@/components/app/fight-ban";
import { RiskCallList } from "@/components/app/risk-calls";
import { TDatePage } from "@/components/app/t-date-page";
import { PageBody } from "@/components/ui/page-body";
import { loadPasswordPool } from "@/lib/ap-password";
import { db } from "@/lib/db";
import { brothers, tasks, users } from "@/lib/db/schema";
import { loadEventContext } from "@/lib/event-context";
import { loadRiskCalls } from "@/lib/risk-calls";
import { requireOperator } from "@/lib/session";
import { offsetHeading, offsetLabel, houseTime, parseOffsetSlug } from "@/lib/timeline";

export default async function TDateRoute({
  params,
}: {
  params: Promise<{ offset: string }>;
}) {
  const user = await requireOperator();
  const { offset } = await params;

  const dayOffset = parseOffsetSlug(offset);
  if (dayOffset === null) notFound();

  const { viewedEvent, readOnly } = await loadEventContext();
  if (!viewedEvent) redirect("/timeline");

  const [dayTasks, roster] = await Promise.all([
    db.query.tasks.findMany({
      where: eq(tasks.eventId, viewedEvent.id),
      orderBy: [asc(tasks.sortOrder)],
      with: { owner: true },
    }),
    db.query.brothers.findMany({
      where: eq(brothers.active, true),
      orderBy: [asc(brothers.name)],
    }),
  ]);

  const forOffset = dayTasks.filter((task) => task.dayOffset === dayOffset);
  if (forOffset.length === 0) notFound();

  const offsets = [...new Set(dayTasks.map((task) => task.dayOffset))].sort(
    (a, b) => a - b,
  );
  const index = offsets.indexOf(dayOffset);

  // The password is drawn at the 6:00 PM lock, so the picker only exists on the
  // day of. Matching the task by name rather than by a template id keeps this
  // working when a chair reorders the runway; a rewording loses the anchor, not
  // the feature.
  const isEventDay = dayOffset === 0;
  const apPool = isEventDay
    ? await loadPasswordPool(viewedEvent.termId, viewedEvent.id)
    : null;
  const briefingAnchor =
    forOffset.find((task) => /pre-party meeting/i.test(task.title))?.id ?? null;
  const calls = isEventDay ? await loadRiskCalls() : null;
  const apAnchor =
    forOffset.find((task) => /ap password/i.test(task.title))?.id ?? null;
  const setBy = viewedEvent.apPasswordSetBy
    ? await db.query.users.findFirst({
        where: eq(users.id, viewedEvent.apPasswordSetBy),
        columns: { name: true, email: true },
      })
    : null;

  return (
    <>
      <AppHeader
        title={offsetLabel(dayOffset)}
        subtitle={offsetHeading(viewedEvent.date, dayOffset).split(" · ")[1]}
      />
      <PageBody>
        <TDatePage
          eventId={viewedEvent.id}
          eventName={viewedEvent.name}
          dayOffset={dayOffset}
          previousOffset={index > 0 ? offsets[index - 1] : null}
          nextOffset={index < offsets.length - 1 ? offsets[index + 1] : null}
          canEdit={user.role === "ADMIN" && !readOnly}
          roster={roster.map((brother) => ({
            id: brother.id,
            name: brother.name,
          }))}
          tasks={forOffset.map((task) => ({
            id: task.id,
            title: task.title,
            detail: task.detail,
            timeOfDay: task.timeOfDay,
            done: task.done,
            isHardDeadline: task.isHardDeadline,
            isPost: task.isPost,
            isProvisional: task.isProvisional,
            ownerId: task.ownerBrotherId,
            ownerName: task.owner?.name ?? null,
            link: task.link,
          }))}
          apAnchorTaskId={apAnchor}
          briefingAnchorTaskId={briefingAnchor}
          briefing={
            calls ? (
              <RiskCallList
                calls={calls}
                after={
                  user.role === "ADMIN" && !readOnly
                    ? {
                        FIGHT: (
                          <FightBan
                            eventId={viewedEvent.id}
                            eventName={viewedEvent.name}
                            eventDate={viewedEvent.date}
                          />
                        ),
                      }
                    : undefined
                }
              />
            ) : null
          }
          apPassword={
            apPool ? (
              <ApPassword
                eventId={viewedEvent.id}
                password={viewedEvent.apPassword}
                setAt={
                  viewedEvent.apPasswordSetAt
                    ? houseTime(viewedEvent.apPasswordSetAt, "d MMM 'at' h:mm a")
                    : null
                }
                setBy={setBy?.name ?? setBy?.email ?? null}
                availableCount={apPool.available.length}
                usedCount={apPool.used.length}
                poolSize={apPool.pool.length}
                canEdit={user.role === "ADMIN" && !readOnly}
              />
            ) : null
          }
        />
      </PageBody>
    </>
  );
}
