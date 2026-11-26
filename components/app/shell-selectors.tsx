import { EventSelector } from "@/components/app/event-selector";
import { TermSelector } from "@/components/app/term-selector";
import { loadEventContext } from "@/lib/event-context";
import { requireOperator } from "@/lib/session";

/**
 * The term and event lenses in the sidebar.
 *
 * Split out of the layout and suspended so the shell can stream before any
 * query resolves. Neon scales to zero, so on a cold start these take seconds —
 * blocking the whole document on them meant the browser had nothing at all to
 * paint until the database woke up.
 */
export async function ShellSelectors() {
  const [user, context] = await Promise.all([
    requireOperator(),
    loadEventContext(),
  ]);

  if (!context.term.viewed) return null;

  return (
    <>
      <TermSelector
        terms={context.term.options}
        viewedTermId={context.term.viewed.id}
        fullWidth
      />
      <EventSelector
        events={context.events.map((event) => ({
          id: event.id,
          name: event.name,
          date: event.date,
          type: event.type,
        }))}
        viewedEventId={context.viewedEvent?.id ?? null}
        canCreate={user.role === "ADMIN" && !context.readOnly}
        fullWidth
      />
    </>
  );
}

export function ShellSelectorsFallback() {
  return (
    <>
      <div className="h-9 animate-pulse rounded-md border border-hairline bg-surface-2" />
      <div className="h-9 animate-pulse rounded-md border border-hairline bg-surface-2" />
    </>
  );
}
