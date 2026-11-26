"use client";

import * as React from "react";

/**
 * Reading a browser-only value after mount, without setting state in an effect.
 *
 * The naive version — `useState(false)` plus an effect that reads
 * `localStorage` and calls `setState` — cascades a second render and is what
 * React's `set-state-in-effect` rule is about. `useSyncExternalStore` is the
 * shape for this: the server always renders the fallback, the client reads the
 * real value during hydration, and nothing renders twice.
 *
 * This is the third place that needed it, so it lives here now.
 */

/** A boolean remembered in localStorage, shared across every component. */
export function createPersistedFlag(key: string, fallback = false) {
  const listeners = new Set<() => void>();
  let cached: boolean | null = null;

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get() {
      if (cached === null) {
        /*
         * An absent key means the user has never chosen, which is the fallback
         * — not false. Reading `=== "1"` alone silently forces every flag to
         * default off on the client while the server rendered the fallback,
         * which is both a hydration mismatch and a default that never applies.
         * A private window or blocked site data throws here rather than
         * returning null, so the read is guarded.
         */
        try {
          const stored = window.localStorage.getItem(key);
          cached = stored === null ? fallback : stored === "1";
        } catch {
          cached = fallback;
        }
      }
      return cached;
    },
    getServerSnapshot() {
      return fallback;
    },
    set(next: boolean) {
      cached = next;
      try {
        window.localStorage.setItem(key, next ? "1" : "0");
      } catch {
        // Storage denied. The toggle still works for this session; it just
        // will not be remembered — which beats throwing inside a click.
      }
      listeners.forEach((listener) => listener());
    },
  };
}

export type PersistedFlag = ReturnType<typeof createPersistedFlag>;

export function usePersistedFlag(flag: PersistedFlag) {
  const value = React.useSyncExternalStore(
    flag.subscribe,
    flag.get,
    flag.getServerSnapshot,
  );
  return [value, flag.set] as const;
}

/**
 * A string remembered in localStorage. Same shape as the flag above.
 *
 * Used for "which batch was I working on" — triage happens in several sittings
 * across a week, and landing back on the pile you left is the difference between
 * resuming and starting again.
 */
export function createPersistedValue(key: string, fallback = "") {
  const listeners = new Set<() => void>();
  let cached: string | null = null;

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get() {
      if (cached === null) {
        /*
         * Guarded for the same reason as the flag above, and more urgently:
         * this is `useSyncExternalStore`'s getSnapshot, so it runs during
         * render. A `SecurityError` from a private window or blocked site data
         * would not degrade the remembered batch — it would fail the whole
         * Guests page to an error boundary.
         */
        try {
          cached = window.localStorage.getItem(key) ?? fallback;
        } catch {
          cached = fallback;
        }
      }
      return cached;
    },
    getServerSnapshot() {
      return fallback;
    },
    set(next: string) {
      cached = next;
      try {
        window.localStorage.setItem(key, next);
      } catch {
        // Not remembered across reloads, but the session still works.
      }
      listeners.forEach((listener) => listener());
    },
  };
}

export type PersistedValue = ReturnType<typeof createPersistedValue>;

export function usePersistedValue(value: PersistedValue) {
  const current = React.useSyncExternalStore(
    value.subscribe,
    value.get,
    value.getServerSnapshot,
  );
  return [current, value.set] as const;
}

const noopSubscribe = () => () => {};

/**
 * A browser capability that never changes for the life of the page, such as
 * whether the native share sheet exists.
 */
export function useCapability(check: () => boolean) {
  return React.useSyncExternalStore(noopSubscribe, check, () => false);
}
