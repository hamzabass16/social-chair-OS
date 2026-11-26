import { count, eq, isNull } from "drizzle-orm";

import { AppHeader } from "@/components/app/app-header";
import { PageBody } from "@/components/ui/page-body";
import { SignOutButton } from "@/components/app/sign-out-button";
import { ListLinkRow, ListRow, ListSection } from "@/components/ui/list";
import { countPendingRequests } from "@/lib/access-requests";
import { loadBackupStanding } from "@/lib/backup";
import { db } from "@/lib/db";
import { bannedPeople, brothers } from "@/lib/db/schema";
import { RestartTourRow } from "@/components/app/restart-tour-row";
import { countPendingGreens } from "@/lib/greens";
import { countDifferences } from "@/lib/sync";
import { loadHandover } from "@/lib/handover";
import { photoStorage } from "@/lib/photos-data";
import { FREE_DATABASE_BYTES, formatBytes, STORAGE_NOTE, storageStanding } from "@/lib/storage";
import { requireOperator } from "@/lib/session";
import { loadTermContext } from "@/lib/terms";

export const metadata = { title: "Settings" };

export default async function MorePage() {
  const user = await requireOperator();
  const { activeTerm } = await loadTermContext();
  const handover = await loadHandover();
  const pendingRequests =
    user.role === "ADMIN" ? await countPendingRequests() : 0;
  const backup = await loadBackupStanding();
  const pendingGreens = user.role === "ADMIN" ? await countPendingGreens() : 0;
  const sync = user.role === "ADMIN" ? await countDifferences() : { differences: 0, justifications: 0 };
  const storage = user.role === "ADMIN" ? await photoStorage() : null;
  const standing = storage ? storageStanding(storage.databaseBytes) : null;
  const [{ value: activeCount }] = await db
    .select({ value: count() })
    .from(brothers)
    .where(eq(brothers.active, true));
  const [{ value: bannedCount }] = await db
    .select({ value: count() })
    .from(bannedPeople)
    .where(isNull(bannedPeople.removedAt));

  return (
    <>
      <AppHeader title="Settings" />
      <PageBody>
        {/*
          The screens the tab bar has no room for. iOS caps a tab bar at five,
          and without this list Beverage, Analytics, Reference and Guests were
          unreachable on a phone except by typing the URL. The sidebar carries
          them on desktop, so this is phone-only.
        */}
        <ListSection header="Event" className="lg:hidden">
          <ListLinkRow href="/doors" label="Pre-doors" detail="The checks before 10:00 PM" />
          <ListLinkRow href="/guests" label="Guests" detail="Triage and the unpaid list" />
          <ListLinkRow href="/beverage" label="Beverage" detail="Batch count, spirit list, ABV" />
          <ListLinkRow href="/stock" label="Stock" detail="What is on hand, and the counts" />
          <ListLinkRow href="/equipment" label="Equipment" detail="Equipment, decorations and the pull list" />
          <ListLinkRow href="/analytics" label="Analytics" detail="Approval rate and the leaderboard" />
          <ListLinkRow href="/summer" label="Summer" detail="The checklist, the ideas board, next year's plan" />
          <ListLinkRow href="/reference" label="Reference" detail="The Manual and the source documents" />
        </ListSection>

        <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
          <ListSection header="Chapter">
            <ListLinkRow
              href="/more/brothers"
              label="Brothers"
              value={`${activeCount}`}
            />
            <ListLinkRow
              href="/more/banned"
              label="Banned list"
              detail="Flagged in triage and at the door"
              value={bannedCount > 0 ? `${bannedCount}` : undefined}
            />
            {user.role === "ADMIN" ? (
              <ListLinkRow
                href="/more/access"
                label="Access"
                detail="Who can sign in"
                value={
                  pendingRequests > 0
                    ? `${pendingRequests} waiting`
                    : undefined
                }
              />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow href="/more/sync" label="Sync review" detail="Where the app and the documents differ" value={sync.differences + sync.justifications > 0 ? `${sync.differences + sync.justifications}` : undefined} />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow href="/more/standards" label="Standards" detail="Job posts, runway, risk calls, shifts, calendar, beverage and more" />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow href="/more/documents" label="Documents" detail="Which Drive file each synced document is" />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow href="/more/terms" label="Terms" detail="Each year, and who chairs it" value={activeTerm?.label} />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow href="/more/accounts" label="Accounts" detail="What the app and the role run on, and who holds each" />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow href="/more/integrations" label="Integrations" detail="The ticketing system and its owner" />
            ) : null}
            <ListLinkRow href="/more/code" label="Working on the code" detail="A coding assistant, set up and used safely" />
            {user.role === "ADMIN" ? (
              <ListLinkRow
                href="/more/greens"
                label="The Greens"
                detail="Approve new AP passwords"
                value={pendingGreens > 0 ? `${pendingGreens} to review` : undefined}
              />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow
                href="/more/notifications"
                label="Notifications"
                detail="The morning digest, on this device"
              />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow
                href="/more/backup"
                label="Backup"
                detail="Download everything that cannot be rebuilt"
                value={
                  backup.never
                    ? "Never"
                    : backup.due
                      ? "Due"
                      : `${backup.olderThanDays}d ago`
                }
              />
            ) : null}
            {storage && standing ? (
              <ListRow
                label="Storage"
                detail={
                  <span className={standing.level === "ok" ? undefined : "text-warn"}>
                    {`Photos ${formatBytes(storage.photoBytes)} (${storage.photos}). The database is ${formatBytes(storage.databaseBytes)} of the free plan's ${formatBytes(FREE_DATABASE_BYTES)}. ${STORAGE_NOTE}`}
                    {standing.level === "full"
                      ? " Nearly full: remove photos you do not need, or move to a paid plan before it stops taking writes."
                      : standing.level === "warn"
                        ? " Past half: keep an eye on it before adding many more photos."
                        : ""}
                  </span>
                }
                value={`${Math.round(standing.share * 100)}%`}
              />
            ) : null}
            {user.role === "ADMIN" ? (
              <ListLinkRow
                href="/more/handover"
                label="Handover"
                detail={
                  handover.complete
                    ? "Complete"
                    : handover.started
                      ? `${handover.done} of ${handover.total} — unfinished`
                      : "Transferring the app to the next chair"
                }
              />
            ) : null}
          </ListSection>

          <ListSection
            header="Account"
            footer="Access is managed by the current Social Chair."
          >
            <ListRow label="Signed in" value={user.email ?? ""} />
            <ListRow
              label="Role"
              value={user.role === "ADMIN" ? "Admin" : "Viewer"}
            />
            {user.brotherName ? (
              <ListRow label="Brother" value={user.brotherName} />
            ) : null}
          </ListSection>

          <ListSection header="This app">
            <RestartTourRow viewer={user.role !== "ADMIN"} />
          </ListSection>

          <ListSection>
            <SignOutButton />
          </ListSection>
        </div>
      </PageBody>
    </>
  );
}
