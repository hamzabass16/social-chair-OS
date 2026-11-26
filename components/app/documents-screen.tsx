"use client";

import { ExternalLink, TriangleAlert } from "lucide-react";
import * as React from "react";

import { setDriveId, setFolderId, switchToReplacement } from "@/app/(app)/more/documents/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";

type Doc = {
  slug: string;
  title: string;
  driveFileId: string;
  url: string;
  syncedAt: string | null;
  lastError: string | null;
  replacement: { id: string | null; reason: string } | null;
};

function DocRow({ doc }: { doc: Doc }) {
  const action = useAction();
  const [editing, setEditing] = React.useState(false);
  const [value, setValue] = React.useState(doc.driveFileId);
  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-body font-medium">{doc.title}</p>
        <span className="text-footnote text-text-secondary">{doc.syncedAt ? `Synced ${houseTime(doc.syncedAt, "d MMM, h:mm a")}` : "Not synced yet"}</span>
      </div>
      {doc.lastError ? <p className="mt-1 text-footnote text-warn">{doc.lastError}</p> : null}
      {doc.replacement ? (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-warn/40 bg-warn/10 px-3 py-2 text-footnote">
          <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
          <span className="min-w-0 flex-1">{doc.replacement.reason}</span>
          {doc.replacement.id ? (
            <Button size="sm" className="min-h-11" disabled={action.pending} onClick={() => void action.run(() => switchToReplacement(doc.slug))}>
              Switch to the new one
            </Button>
          ) : null}
        </div>
      ) : null}
      {editing ? (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(() => setDriveId(doc.slug, value), { onSuccess: () => setEditing(false) });
          }}
        >
          <label className="sr-only" htmlFor={`id-${doc.slug}`}>Drive link or id for {doc.title}</label>
          <input id={`id-${doc.slug}`} className="data min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-bg px-3 text-footnote focus-visible:border-accent focus-visible:outline-none" value={value} onChange={(e) => setValue(e.target.value)} />
          <Button type="submit" size="sm" className="min-h-11" disabled={action.pending}>Save</Button>
          <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setEditing(false)}>Cancel</Button>
        </form>
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <span className="data min-w-0 truncate text-caption text-text-tertiary">{doc.driveFileId}</span>
          <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-footnote text-accent-text hover:underline">
            Open <ExternalLink className="size-3" aria-hidden />
          </a>
          <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setEditing(true)}>Change the document</Button>
        </div>
      )}
      {action.error ? <p role="alert" className="mt-1 text-footnote text-danger">{action.error}</p> : null}
    </div>
  );
}

type Folder = { slug: string; title: string; summary: string; folderId: string | null; url: string | null };

function FolderRow({ folder }: { folder: Folder }) {
  const action = useAction();
  const [editing, setEditing] = React.useState(folder.folderId === null);
  const [value, setValue] = React.useState(folder.folderId ?? "");
  return (
    <div className="px-4 py-3">
      <p className="text-body font-medium">{folder.title}</p>
      <p className="text-footnote text-text-secondary">{folder.summary}</p>
      {editing ? (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(() => setFolderId(folder.slug, value), { onSuccess: () => setEditing(false) });
          }}
        >
          <label className="sr-only" htmlFor={`folder-${folder.slug}`}>Drive folder link or id for {folder.title}</label>
          <input id={`folder-${folder.slug}`} placeholder="Paste the folder's link" className="data min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-bg px-3 text-footnote placeholder:text-text-secondary focus-visible:border-accent focus-visible:outline-none" value={value} onChange={(e) => setValue(e.target.value)} />
          <Button type="submit" size="sm" className="min-h-11" disabled={action.pending}>Save</Button>
          {folder.folderId ? <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setEditing(false)}>Cancel</Button> : null}
        </form>
      ) : (
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <span className="data min-w-0 truncate text-caption text-text-tertiary">{folder.folderId}</span>
          <a href={folder.url ?? undefined} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-footnote text-accent-text hover:underline">
            Open <ExternalLink className="size-3" aria-hidden />
          </a>
          <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setEditing(true)}>Change the folder</Button>
        </div>
      )}
      {action.error ? <p role="alert" className="mt-1 text-footnote text-danger">{action.error}</p> : null}
    </div>
  );
}

/** Settings → Documents: which Drive file each synced document is, and the folders the app links to. */
export function DocumentsScreen({ docs, folders }: { docs: Doc[]; folders: Folder[] }) {
  return (
    <>
      <ListSection header="Synced documents" footer="Replacing a document with a new file? Paste its link here, or switch when the app finds it. The next sync reads it.">
        {docs.map((doc) => (
          <DocRow key={doc.slug} doc={doc} />
        ))}
      </ListSection>
      <ListSection header="Linked folders" footer="Not synced: the app only links here, and cannot write to Drive. Moved a folder? Paste its new link.">
        {folders.map((folder) => (
          <FolderRow key={folder.slug} folder={folder} />
        ))}
      </ListSection>
    </>
  );
}
