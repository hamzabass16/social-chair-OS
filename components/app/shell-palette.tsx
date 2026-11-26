import { asc, desc } from "drizzle-orm";

import {
  CommandPalette,
  type CommandTarget,
} from "@/components/app/command-palette";
import { db } from "@/lib/db";
import { brothers, events } from "@/lib/db/schema";

/**
 * Suspended for the same reason as the selectors: the palette is only reachable
 * by keystroke, so its two table scans have no business delaying the shell.
 */
export async function ShellPalette() {
  const [roster, allEvents] = await Promise.all([
    db.query.brothers.findMany({ orderBy: [asc(brothers.name)] }),
    db.query.events.findMany({ orderBy: [desc(events.date)] }),
  ]);

  const targets: CommandTarget[] = [
    ...allEvents.map((event) => ({
      id: `event:${event.id}`,
      label: event.name,
      hint: event.date,
      group: "Events",
      href: "/events" as const,
    })),
    ...roster.map((brother) => ({
      id: `brother:${brother.id}`,
      label: brother.name,
      hint: brother.active ? (brother.gradClass ?? undefined) : "inactive",
      group: "Brothers",
      href: "/more/brothers" as const,
    })),
  ];

  return <CommandPalette targets={targets} />;
}
