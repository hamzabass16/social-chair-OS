import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Standard page body: phone measure, widening to the desktop ceiling.
 *
 * Deliberately kept out of app-header.tsx. That module reaches the database for
 * the term selector, and a client component importing anything from it would
 * drag the database client into the browser bundle.
 */
export function PageBody({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      className={cn(
        "mx-auto w-full max-w-2xl px-4 pb-10 lg:max-w-content lg:px-8",
        className,
      )}
    >
      {children}
    </main>
  );
}
