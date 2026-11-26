"use client";

import { Check, Copy, Dices, KeyRound, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import {
  clearApPassword,
  pickApPassword,
  resetTermPasswordHistory,
} from "@/app/(app)/timeline/ap-password-actions";
import { Button } from "@/components/ui/button";
import { cn, haptic } from "@/lib/utils";

/**
 * The after-party password.
 *
 * One button. It draws uniformly from The Greens, excludes everything already
 * used by an event in this term, stores it, and shows it with a copy button —
 * because the next thing that happens is it gets pasted into the guest list
 * message going out at 6:00 PM.
 *
 * Re-rolling costs nothing: only a password stored on a *prior* event counts as
 * used, so the value being replaced never enters the exclusion list.
 */
export function ApPassword({
  eventId,
  password,
  setAt,
  setBy,
  availableCount,
  usedCount,
  poolSize,
  canEdit,
  compact,
}: {
  eventId: string;
  password: string | null;
  setAt: string | null;
  setBy: string | null;
  availableCount: number;
  usedCount: number;
  poolSize: number;
  canEdit: boolean;
  /** Event Detail wants a row, the T−0 page wants a card. */
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [exhausted, setExhausted] = React.useState(false);

  async function pick(options?: { allowReuse?: boolean }) {
    setBusy(true);
    setError(null);
    try {
      const result = await pickApPassword(eventId, options);
      if (!result.ok) {
        setError(result.error);
        setExhausted(Boolean(result.exhausted));
        return;
      }
      setExhausted(false);
      haptic();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function resetHistory() {
    setBusy(true);
    setError(null);
    try {
      const result = await resetTermPasswordHistory(eventId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setExhausted(false);
      haptic();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    setBusy(true);
    try {
      // Was: buzz and refresh regardless, so a refused clear left the password
      // on screen with no explanation. The sibling `pick` above already read
      // its result correctly; this is the same file disagreeing with itself.
      const result = await clearApPassword(eventId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      haptic();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // A refused clipboard is not an error worth throwing. The password is on
      // screen in selectable text either way.
    }
  }

  const provenance = [
    availableCount > 0 || password
      ? `Picked from ${availableCount} available`
      : null,
    usedCount > 0
      ? `${usedCount} used this term`
      : `none used this term yet`,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <div
      className={cn(
        "px-4 py-3",
        !compact && "rounded-card border border-hairline bg-surface",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="section-header inline-flex items-center gap-1.5">
          <KeyRound className="size-3.5 text-text-tertiary" aria-hidden />
          AP password
        </span>
        <span className="data text-caption text-text-tertiary">
          {poolSize} in The Greens
        </span>
      </div>

      {password ? (
        <>
          <p className="data mt-2 text-title-2 text-accent-text">{password}</p>
          <p className="mt-0.5 text-footnote text-text-secondary">
            {provenance}.
            {setAt ? ` Set ${setAt}${setBy ? ` by ${setBy}` : ""}.` : ""}
          </p>
        </>
      ) : (
        <p className="mt-2 text-subhead text-text-secondary">
          {canEdit
            ? "Not drawn yet. It changes every event and goes out with the guest list at 6:00 PM."
            : "Not drawn yet."}
        </p>
      )}

      {canEdit ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {password ? (
            <>
              <Button size="sm" variant="secondary" onClick={copy}>
                {copied ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <Copy className="size-4" aria-hidden />
                )}
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => pick()}
                loading={busy}
              >
                <Dices className="size-4" aria-hidden />
                Re-roll
              </Button>
              <Button size="sm" variant="ghost" onClick={clear} loading={busy}>
                Clear
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => pick()} loading={busy}>
              <Dices className="size-4" aria-hidden />
              Pick a password
            </Button>
          )}
        </div>
      ) : password ? (
        <div className="mt-3">
          <Button size="sm" variant="secondary" onClick={copy}>
            {copied ? (
              <Check className="size-4" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      ) : null}

      {error ? (
        <div
          className={cn(
            "mt-3 flex gap-3 rounded-card border px-3 py-2.5 text-footnote",
            exhausted
              ? "border-warn/40 bg-warn/10"
              : "border-danger/40 bg-danger/10",
          )}
        >
          <TriangleAlert
            className={cn(
              "mt-0.5 size-4 shrink-0",
              exhausted ? "text-warn" : "text-danger",
            )}
            aria-hidden
          />
          <div className="min-w-0">
            <p className={exhausted ? "text-warn" : "text-danger"}>{error}</p>
            {exhausted ? (
              <>
                <p className="mt-1 text-text-secondary">
                  Nothing is repeated without you saying so. Either forget which
                  names went out this term, or knowingly reuse one.
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={resetHistory}
                    loading={busy}
                  >
                    Reset this term&apos;s history
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => pick({ allowReuse: true })}
                    loading={busy}
                  >
                    Reuse an old one
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
