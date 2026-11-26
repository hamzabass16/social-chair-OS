import { ListLinkRow } from "@/components/ui/list";

/** Replays the tour for the operator's role, or opens the guide. Nothing is recorded. */
export function RestartTourRow({ viewer }: { viewer: boolean }) {
  return (
    <>
      <ListLinkRow href="/more/guide" label="Guide" detail="Every page: what it is for, when, and the mistakes to avoid" />
      <ListLinkRow
        href={(viewer ? "/?dashboard=1&tour=viewer" : "/?dashboard=1&tour=new") as never}
        label="Replay the tour"
        detail="The introduction shown at a first sign-in"
      />
      <ListLinkRow href={"/?dashboard=1&tour=returning" as never} label="What changed" detail="The app's changes and the Manual's Change Log, most recent first" />
    </>
  );
}
