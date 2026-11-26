import { redirect } from "next/navigation";

import { AppHeader } from "@/components/app/app-header";
import { DocumentsScreen } from "@/components/app/documents-screen";
import { PageBody } from "@/components/ui/page-body";
import { db } from "@/lib/db";
import { driveFolders, effectiveDocs } from "@/lib/drive-sync";
import { driveUrl } from "@/lib/reference/documents";
import { requireOperator } from "@/lib/session";

export const metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const user = await requireOperator();
  if (user.role !== "ADMIN") redirect("/more");
  const [docs, rows, folders] = await Promise.all([effectiveDocs(), db.query.syncedDocuments.findMany(), driveFolders()]);
  return (
    <>
      <AppHeader title="Documents" subtitle="The Drive documents the app reads, and the folders it links to" />
      <PageBody>
        <DocumentsScreen
          folders={folders.map(({ slug, title, summary, folderId, url }) => ({ slug, title, summary, folderId, url }))}
          docs={docs.map((doc) => {
            const row = rows.find((r) => r.slug === doc.slug);
            return {
              slug: doc.slug,
              title: doc.title,
              driveFileId: doc.driveFileId,
              url: driveUrl(doc.driveFileId),
              syncedAt: row?.syncedAt?.toISOString() ?? null,
              lastError: row?.lastError ?? null,
              replacement: row?.replacementReason ? { id: row.replacementFileId, reason: row.replacementReason } : null,
            };
          })}
        />
      </PageBody>
    </>
  );
}
