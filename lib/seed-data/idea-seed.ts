import type { IdeaKind, IdeaStatus } from "@/lib/db/schema";

/**
 * The areas an idea can belong to. The chair can tag an idea with more than one.
 */
export const IDEA_AREAS = [
  "door",
  "coat check",
  "pricing",
  "ticketing",
  "production",
  "safety",
  "social media",
  "house",
  "operations",
  "feedback",
  "darties",
] as const;

/** An area is the chair's data (`idea_area`); these are the ones it started with. */
export type IdeaArea = string;

type Seed = { status: IdeaStatus; kind: IdeaKind; areas: IdeaArea[]; doneTerm?: string };

/**
 * First values for the ideas in the example Manual's Unfinished Projects.
 * Applied once, when an idea is first seen; after that, the board is where
 * status changes. An idea the Manual gains later starts OPEN and untagged,
 * and says so.
 */
export const IDEA_SEED: Record<string, Seed> = {
  "qr-bracelets-for-every-guest": { status: "OPEN", kind: "SYSTEM", areas: ["door"] },
  "ticket-tiering": { status: "OPEN", kind: "SYSTEM", areas: ["pricing"] },
  "group-tickets": { status: "OPEN", kind: "SYSTEM", areas: ["ticketing"] },
  "ticket-delivery-fallback": { status: "OPEN", kind: "SYSTEM", areas: ["ticketing"] },
  "banned-list-at-check-in": { status: "IN_PROGRESS", kind: "SYSTEM", areas: ["door"] },
  "paid-darties": { status: "OPEN", kind: "SYSTEM", areas: ["darties"] },
  "lighting-upgrade": { status: "OPEN", kind: "SPECTACLE", areas: ["production"] },
  "floor-protection": { status: "OPEN", kind: "SYSTEM", areas: ["house"] },
  "exit-signage": { status: "OPEN", kind: "SYSTEM", areas: ["safety"] },
  "equipment-counts": { status: "IN_PROGRESS", kind: "SYSTEM", areas: ["operations"] },
  "wristband-stock": { status: "OPEN", kind: "SYSTEM", areas: ["coat check"] },
  "more-hangers": { status: "OPEN", kind: "SYSTEM", areas: ["coat check"] },
  "photo-backdrop": { status: "OPEN", kind: "SPECTACLE", areas: ["production"] },
  // Done in the example chair's term: moved to his footprint.
  "setup-photos-repository": { status: "DONE", kind: "SYSTEM", areas: ["production"], doneTerm: "2025-26" },
  "dj-feedback": { status: "OPEN", kind: "SYSTEM", areas: ["feedback"] },
  "ap-wristbands": { status: "OPEN", kind: "SYSTEM", areas: ["door"] },
  "setup-checklist": { status: "OPEN", kind: "SYSTEM", areas: ["operations"] },
  "drills-at-every-event": { status: "IN_PROGRESS", kind: "SYSTEM", areas: ["safety"] },
  "automated-messages": { status: "OPEN", kind: "SYSTEM", areas: ["social media"] },
  "audience-data": { status: "OPEN", kind: "SYSTEM", areas: ["social media"] },
  "guest-feedback-form": { status: "OPEN", kind: "SYSTEM", areas: ["feedback"] },
  "decorations-tracker": { status: "IN_PROGRESS", kind: "SYSTEM", areas: ["operations"] },
  "poster-generator": { status: "OPEN", kind: "SPECTACLE", areas: ["social media"] },
};
