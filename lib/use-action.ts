"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { haptic } from "@/lib/utils";

/**
 * Running a server action without lying about whether it worked.
 *
 * A repository-wide audit found the same defect written six times: an action
 * returns `{ ok: false, error }`, the caller awaits it, throws the result away,
 * and then fires the full success gesture — buzz, close, refresh. The write did
 * not happen and the screen says it did. In four of those six the *sibling*
 * call in the same file read the result correctly, so this is drift rather than
 * ignorance, and patching the sites individually would only leave the next
 * contributor free to write the twelfth.
 *
 * Two things are uniform across every call site and belong here:
 *
 *   1. **`ok` is read**, and the success effects only run when it is true.
 *   2. **A rejection is caught.** React error boundaries do not catch rejected
 *      promises from event handlers, so fourteen `try { … } finally { … }`
 *      blocks in this app could fail with no boundary, no console entry, and no
 *      change on screen — the spinner simply stopped.
 *
 * What is *not* uniform is what success means (close a sheet, pop an undo
 * stack, clear a selection, show a toast) and how the failure should look. So
 * this returns the error as state and leaves both to the caller. Every caller
 * must render `error` somewhere; a site with nowhere to put it is a site that
 * was never going to tell anyone.
 *
 * `components/app/access-screen.tsx` had already written this by hand as a
 * local `run`, correctly, and is left alone — it works, and churning it buys
 * nothing. It is the precedent, not an exception.
 */

/** Structurally what every action in this app returns. */
export type ActionLike = { ok: true } | { ok: false; error: string };

export type RunOptions = {
  /** Runs only on a real success. Close the sheet, pop the stack, toast. */
  onSuccess?: () => void;
  /** Default true. `router.refresh()` after a success. */
  refresh?: boolean;
  /** Default true. Buzz on success — never on failure. */
  buzz?: boolean;
};

export function useAction() {
  const router = useRouter();
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  const run = React.useCallback(
    async <T extends ActionLike>(
      action: () => Promise<T>,
      { onSuccess, refresh = true, buzz = true }: RunOptions = {},
    ): Promise<T | null> => {
      setError(null);
      setPending(true);
      try {
        const result = await action();

        if (!result.ok) {
          setError(result.error);
          return result;
        }

        if (buzz) haptic();
        onSuccess?.();
        if (refresh) router.refresh();
        return result;
      } catch (thrown) {
        /*
         * Deliberately not rethrown. Nothing above catches this — an error
         * boundary will not — so rethrowing makes it vanish. The operator gets
         * a sentence instead, and the digest goes to the console for the one
         * person who will ever look.
         */
        console.error("Server action failed", thrown);
        setError(
          "That did not go through. The connection may have dropped — nothing was saved, so it is safe to try again.",
        );
        return null;
      } finally {
        setPending(false);
      }
    },
    [router],
  );

  return { run, error, setError, pending };
}
