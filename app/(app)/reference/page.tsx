import { formatDistanceToNowStrict } from "date-fns";
import type { Route } from "next";

import { AppHeader } from "@/components/app/app-header";
import { SyncPanel } from "@/components/app/sync-panel";
import { ListLinkRow, ListSection } from "@/components/ui/list";
import { PageBody } from "@/components/ui/page-body";
import { loadSyncStatus } from "@/lib/drive-sync";
import { houseName } from "@/lib/house";
import { REFERENCE_DOCS } from "@/lib/reference/documents";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Reference" };

export default async function ReferencePage() {
  const user = await requireOperator();
  const house = await houseName();
  const status = await loadSyncStatus();

  return (
    <>
      <AppHeader
        title="Reference"
        subtitle="Operational reference, used during setup and on the night"
      />
      <PageBody>
        <div className="lg:grid lg:grid-cols-2 lg:gap-x-8">
          <div>
            <ListSection
              header="Documents"
              footer="Edited in Google Drive. The app mirrors them read-only."
            >
              {REFERENCE_DOCS.map((doc) => (
                <ListLinkRow
                  key={doc.slug}
                  href={`/reference/${doc.slug}` as Route}
                  label={doc.title}
                  detail={doc.summary}
                />
              ))}
            </ListSection>

            <ListSection
              header="Floor plans"
              footer={`${house}, every floor.`}
            >
              <ListLinkRow
                href="/reference/floorplans"
                label="Floor plans"
                detail="Ground, basement, and the darty yard"
              />
            </ListSection>
          </div>

          <SyncPanel
            canSync={user.role === "ADMIN"}
            rows={status.map((row) => ({
              slug: row.slug,
              title: row.title,
              syncedLabel:
                row.syncedAt && row.synced
                  ? `${formatDistanceToNowStrict(row.syncedAt)} ago`
                  : null,
              error: row.lastError,
            }))}
          />
        </div>
      </PageBody>
    </>
  );
}
