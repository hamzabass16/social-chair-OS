import { desc, eq } from "drizzle-orm";

import { AppHeader } from "@/components/app/app-header";
import { NotificationsScreen } from "@/components/app/notifications-screen";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { vapidPublicKey } from "@/lib/push";
import { requireAdmin } from "@/lib/session";
import { houseTime } from "@/lib/timeline";

export const metadata = { title: "Notifications" };

/** ADMIN only, opt-in per device: the digest is the chair's. */
export default async function NotificationsPage() {
  const admin = await requireAdmin();
  const rows = await db.query.pushSubscriptions.findMany({
    where: eq(pushSubscriptions.userId, admin.id),
    orderBy: [desc(pushSubscriptions.createdAt)],
  });

  return (
    <>
      <AppHeader title="Notifications" />
      <PageBody>
        <NotificationsScreen
          publicKey={vapidPublicKey()}
          devices={rows.map((row) => ({
            endpoint: row.endpoint,
            device: row.device,
            added: houseTime(row.createdAt, "d MMM yyyy"),
            lastSent: row.lastSentAt ? houseTime(row.lastSentAt, "d MMM") : null,
          }))}
        />
      </PageBody>
    </>
  );
}
