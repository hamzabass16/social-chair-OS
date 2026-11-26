"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";

/**
 * The boundary for the two pages a stranger reaches: `/sign-in` and
 * `/request-access`.
 *
 * `app/(app)/error.tsx` covers everything behind the allowlist and does not
 * reach these, so a failure here rendered Next's default — which reads as "the
 * app is dead" and offers nothing. It matters more than its severity suggests:
 * these are the only two pages an unauthenticated person ever sees, every
 * future chair meets the app here first, and **it is the one failure nobody can
 * report from inside the app**, because they are not in it.
 *
 * So the copy differs from the signed-in boundary in two ways. It does not
 * offer the dashboard, which they cannot reach. And it says plainly that the
 * fault is not theirs and that the current chair is the way through, because a
 * stranger staring at a broken sign-in has no other move.
 */
export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Public page failed:", error.message, error.digest ?? "", error);
  }, [error]);

  return (
    <main className="mx-auto flex max-w-md flex-col items-start px-6 py-20">
      <TriangleAlert className="size-6 text-danger" aria-hidden />
      <h1 className="mt-4 text-title-2 font-semibold">This page failed.</h1>
      <p className="mt-2 text-subhead text-text-secondary">
        Not something you did, and not something you can fix from here. Try
        again — if it keeps failing, tell the Social Chair and quote the code
        below.
      </p>
      {error.digest ? (
        <p className="data mt-3 text-footnote text-text-tertiary">
          Digest {error.digest}
        </p>
      ) : (
        <p className="mt-3 text-footnote text-text-tertiary">
          No digest, so this failed in the browser rather than on the server.
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button variant="secondary" asChild>
          <Link href="/sign-in">Sign in</Link>
        </Button>
      </div>
    </main>
  );
}
