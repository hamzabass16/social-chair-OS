import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AppHeader } from "@/components/app/app-header";
import {
  AfterEvent,
  Alerts,
  CalendarCard,
  CardSkeleton,
  GuestList,
  NextParty,
  Night,
  RosterFill,
  StockAndGear,
  Today,
} from "@/components/app/dashboard-cards";
import { PageBody } from "@/components/ui/page-body";
import { loadDashboard } from "@/lib/dashboard";
import { requireOperator } from "@/lib/session";
import { loadSummerContext } from "@/lib/summer";

/**
 * What do I need to know about the next party right now? A card appears only
 * when the runway makes it matter: stock and gear from T−14, the guest list
 * from T−7, the roster from T−2, readiness on the night.
 *
 * Between the previous term's last event and the active term's first, an admin
 * lands on Summertime Planning instead: that is the work of those months. The
 * Dashboard stays one tap away — its links carry `?dashboard=1`.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ dashboard?: string; month?: string; open?: string }>;
}) {
  const user = await requireOperator();
  const params = await searchParams;
  if (user.role === "ADMIN" && !params.dashboard && (await loadSummerContext())?.inWindow) {
    redirect("/summer");
  }
  const { term } = await loadDashboard();
  const admin = user.role === "ADMIN";

  return (
    <>
      <AppHeader title="Dashboard" subtitle={term?.label} />
      <PageBody>
        <Suspense fallback={null}>
          <Alerts admin={admin} />
        </Suspense>

        {/*
          Phone: one column, in the order the question is answered. Laptop: two
          columns. The column wrappers are `display: contents` below lg, so the
          cards order themselves across both; a card that does not apply yet
          renders nothing and its slot collapses.
        */}
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
          {/* The centrepiece: full width on a laptop, second on a phone. */}
          <div className="order-2 lg:order-none lg:col-span-2">
            <Suspense fallback={<CardSkeleton title="Calendar" />}>
              <CalendarCard month={params.month} admin={admin} open={params.open?.slice(0, 120) ?? null} />
            </Suspense>
          </div>
          <div className="contents lg:flex lg:flex-col lg:gap-6">
            <Slot order="order-1" skeleton="Next party">
              <NextParty canCreate={admin && Boolean(term)} />
            </Slot>
            <Slot order="order-3" skeleton="Today">
              <Today />
            </Slot>
            <Slot order="order-4">
              <Night />
            </Slot>
            <Slot order="order-5">
              <RosterFill />
            </Slot>
          </div>
          <div className="contents lg:flex lg:flex-col lg:gap-6">
            <Slot order="order-6">
              <GuestList />
            </Slot>
            <Slot order="order-7">
              <StockAndGear />
            </Slot>
            <Slot order="order-8">
              <AfterEvent />
            </Slot>
          </div>
        </div>
      </PageBody>
    </>
  );
}

/**
 * One card's own Suspense boundary. Only the always-shown cards get a skeleton:
 * a phase card that turns out not to apply must not flash a placeholder.
 */
function Slot({ order, skeleton, children }: { order: string; skeleton?: string; children: React.ReactNode }) {
  return (
    <div className={`${order} empty:hidden lg:order-none`}>
      <Suspense fallback={skeleton ? <CardSkeleton title={skeleton} /> : null}>{children}</Suspense>
    </div>
  );
}
