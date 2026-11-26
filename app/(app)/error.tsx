"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Button } from "@/components/ui/button";

/**
 * Terse, and it never hides the cause. A boundary that only says "something
 * went wrong" is how a broken screen stays broken: the digest is the only
 * handle on the matching server log, so it is printed to the console and shown
 * on the page rather than swallowed.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Screen failed:", error.message, error.digest ?? "", error);
  }, [error]);

  return (
    <main className="mx-auto flex max-w-md flex-col items-start px-6 py-20">
      <TriangleAlert className="size-6 text-danger" aria-hidden />
      <h1 className="mt-4 text-title-2 font-semibold">This screen failed.</h1>
      <p className="mt-2 text-subhead text-text-secondary">
        {error.message || "No message was reported."}
      </p>
      {error.digest ? (
        <p className="data mt-3 text-footnote text-text-tertiary">
          Digest {error.digest} — quote this to find the server log.
        </p>
      ) : (
        <p className="mt-3 text-footnote text-text-tertiary">
          No digest, so this failed in the browser rather than on the server.
          The console has the stack.
        </p>
      )}
      <div className="mt-6 flex gap-2">
        <Button onClick={reset}>Retry</Button>
        <Button variant="secondary" asChild>
          <Link href="/">Dashboard</Link>
        </Button>
      </div>
    </main>
  );
}
