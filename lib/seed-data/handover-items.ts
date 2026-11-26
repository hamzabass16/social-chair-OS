/**
 * The handover checklist's own steps: the ones about the app and the role, not
 * an account. Every handover starts from these plus one item per account in
 * Settings → Accounts, and the outgoing chair edits the copy from there — so
 * these are a template, not the record.
 */
import { driveUrl, findDoc } from "@/lib/reference/documents";

export const HANDOVER_GROUPS = ["In the app", "External accounts", "Role accounts", "Incoming chair"] as const;
export type HandoverGroup = (typeof HANDOVER_GROUPS)[number];

export type HandoverItem = {
  key: string;
  title: string;
  why: string;
  href?: string;
  external?: boolean;
  /** Numbered sub-steps, done in order. */
  steps?: string[];
  /** Shown in bold above the steps: the thing that must not be missed. */
  warning?: string;
  group: HandoverGroup;
};

export const HANDOVER_ITEMS: HandoverItem[] = [
  {
    key: "access-admin",
    title: "Add the incoming Social Chair as ADMIN",
    why: "Settings → Access. Adding them to the allowlist is the invitation; no email is sent, so tell them directly.",
    href: "/more/access",
    group: "In the app",
  },
  {
    key: "confirm-signin",
    title: "Confirm they have signed in",
    why: "Their status shows Active once they have. Everything below depends on this having worked, so do not skip ahead.",
    href: "/more/access",
    group: "In the app",
  },
  {
    /*
     * The Manual keeps the Footprints, not the app: Term.footprintNotes, which
     * duplicated the table, is retired. The app drafts the row from the ideas
     * board; the chair pastes it into the Doc, and next summer their Unfinished
     * Projects sync back onto the board.
     */
    key: "footprint",
    title: "Write your row in the Manual's Footprints table",
    why: "The draft below comes from this term's ideas board: what you finished for Your Unique Footprint, what is still planned or in progress for Unfinished Projects. Paste it into your row and add your Words of Advice. Next summer your unfinished projects appear on the board for the chair after you.",
    // From the registry, so a replaced Doc cannot leave this link stale.
    href: driveUrl(findDoc("manual")!.driveFileId),
    external: true,
    group: "In the app",
  },
  {
    key: "equipment-report",
    title: "Upload the equipment and stock report to the reports folder",
    why: "Export it from Equipment or Stock on the day of the handover and upload it to the Equipment & Stock Reports folder in Drive; its link is in Settings → Documents. The app cannot write to Drive. The report is the Manual's offline copy of what the house owns.",
    href: "/equipment",
    group: "In the app",
  },
  {
    key: "step-down",
    title: "Demote yourself to VIEWER, or remove your access",
    why: "Last, and only once the incoming chair has signed in. VIEWER keeps you able to answer questions about past years.",
    href: "/more/access",
    group: "In the app",
  },
  {
    /*
     * The incoming chair's, not the outgoing one's: it needs someone in the
     * house to open the storage locations, and the chair handing over may not
     * be at the house. The key keeps its old name: progress is stored against it.
     */
    key: "equipment-docs",
    title: "Record the house's equipment in the app",
    why: "Walk the storage locations and record each item on the Equipment page: its party theme, how many, where it lives and its condition. Add the rental shop quantities for a one- and a two-floor party. Only someone in the house can do this, and the pull list depends on both.",
    href: "/equipment",
    group: "Incoming chair",
  },
  {
    /*
     * The one piece of the app still waiting on another system. The brief is
     * self-contained: the questions to settle, the contract, the build order,
     * and a first message to send.
     */
    key: "ticketing",
    title: "Integrate the ticketing system with its owner",
    why: "Guests, payments and check-ins flow in without CSV exports, and the door scanner checks bans and pulls the approved list. Settings → Integrations names the system and its owner, has the full guide, and builds the prompt to send. Until it is live, import the CSV export on the event page.",
    href: "/more/integrations",
    group: "Incoming chair",
  },
  {
    key: "notifications",
    title: "Enable notifications on your devices",
    why: "The morning digest: overdue tasks, today's, the run sheet on the night. Per device, from Settings → Notifications. On an iPhone, add the app to the Home Screen first and open it from there; it needs iOS 16.4 or later.",
    href: "/more/notifications",
    group: "Incoming chair",
  },
];
