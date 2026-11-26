/**
 * The reference documents and where they come from.
 *
 * Today every page reads the mirror in `context/`. When Drive sync lands, a page
 * reads the synced row if one exists and falls back to this — which is what
 * makes a fresh deploy, or a sync that has never run, render real content
 * instead of nothing. The repo copy is the floor, not merely a seed.
 */
export type ReferenceDoc = {
  slug: string;
  title: string;
  /** Path under context/, relative. */
  file: string;
  /** The Drive document this mirrors. Rendered as "Edit in Drive". */
  driveFileId: string;
  summary: string;
  /** Whether Drive sync reads this document. */
  syncFromDrive: boolean;
  /**
   * False where the export is read but never stored or shown: The Greens. Its
   * names become entries an ADMIN approves one by one, and the page lists
   * the approved ones.
   */
  storeContent?: false;
};

export const REFERENCE_DOCS: ReferenceDoc[] = [
  {
    slug: "manual",
    title: "The Manual",
    file: "the-manual.md",
    driveFileId: "YOUR_DRIVE_ID",
    summary: "The role, the phases, the timeline, risk, and every job description.",
    syncFromDrive: true,
  },
  {
    slug: "beverage",
    title: "Beverage spec",
    file: "beverage-management.md",
    // Replaced once already by a new file of the same name. Sync follows the
    // file id, not the title, so a replacement must update this line.
    driveFileId: "YOUR_DRIVE_ID",
    summary: "Batch maths, the substitution table, procurement, and finished ABV.",
    syncFromDrive: true,
  },
  {
    slug: "greens",
    title: "The Greens",
    file: "the-greens.md",
    driveFileId: "YOUR_DRIVE_ID",
    summary: "The AP password pool. One is drawn at the 6:00 PM T−0 lock.",
    syncFromDrive: true,
    storeContent: false,
  },
];

/**
 * Drive folders the app links to and never reads. Each one's id is data, in
 * `document_setting`, changed in Settings → Documents when a chair moves the
 * folder. The app cannot write to Drive: the chair uploads to them himself.
 */
export const DRIVE_FOLDERS = [
  {
    slug: "equipment-reports",
    title: "Equipment & Stock Reports",
    summary: "Where the equipment and stock report goes after every party: the Manual's offline copy.",
  },
] as const;

export type DriveFolderSlug = (typeof DRIVE_FOLDERS)[number]["slug"];

export function driveFolderUrl(folderId: string) {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

export function findDoc(slug: string) {
  return REFERENCE_DOCS.find((doc) => doc.slug === slug);
}

/**
 * The replacement warnings worth an alert: only for documents the app still
 * reads. A document retired from the list (the two equipment docs, now kept in
 * the app) may still have a row from its last sync; trashing it is expected.
 */
export function liveReplacements<T extends { slug: string; replacementReason: string | null }>(rows: T[]) {
  return rows.filter((row) => row.replacementReason && REFERENCE_DOCS.some((doc) => doc.slug === row.slug && doc.syncFromDrive));
}

export function driveUrl(driveFileId: string) {
  return `https://docs.google.com/document/d/${driveFileId}/edit`;
}
