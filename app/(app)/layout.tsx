import { Suspense } from "react";

import { AppShell } from "@/components/app/app-shell";
import { ShellIntro } from "@/components/app/shell-intro";
import { ShellPalette } from "@/components/app/shell-palette";
import {
  ShellSelectors,
  ShellSelectorsFallback,
} from "@/components/app/shell-selectors";
import { countPendingRequests } from "@/lib/access-requests";
import { requireOperator } from "@/lib/session";

/**
 * Only the auth gate is awaited here. Everything else is suspended, so the
 * shell streams to the browser before any table is read — which is what makes a
 * cold start look slow rather than broken.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireOperator();

  // Deliberately not awaited: the badge suspends on this, the shell does not.
  // Only an admin can act on a request, so nobody else pays for the query.
  const pendingRequests =
    user.role === "ADMIN" ? countPendingRequests() : Promise.resolve(0);

  return (
    <AppShell
      intro={
        <Suspense fallback={null}>
          <ShellIntro />
        </Suspense>
      }
      pendingRequests={pendingRequests}
      selectors={
        <Suspense fallback={<ShellSelectorsFallback />}>
          <ShellSelectors />
        </Suspense>
      }
      palette={
        <Suspense fallback={null}>
          <ShellPalette />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
