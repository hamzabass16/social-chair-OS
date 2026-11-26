"use client";

import * as React from "react";

/**
 * One keydown listener and one registry for the whole app. Screens register
 * shortcuts with useShortcut; the `?` sheet renders whatever is registered, so
 * a new shortcut documents itself.
 */

export type Shortcut = {
  /** "mod+k", "shift+/", "j". mod is ⌘ on Apple hardware, Ctrl elsewhere. */
  keys: string;
  description: string;
  group: string;
  run: (event: KeyboardEvent) => void;
  /** Fire even while a text field has focus. Escape and mod+Enter want this. */
  allowInInput?: boolean;
  /** Registered for the `?` sheet but dispatched elsewhere (e.g. by a table). */
  documentationOnly?: boolean;
};

type Registry = {
  register: (id: string, shortcut: Shortcut) => void;
  unregister: (id: string) => void;
  list: () => Shortcut[];
  subscribe: (listener: () => void) => () => void;
};

const KeyboardContext = React.createContext<Registry | null>(null);

const isApple = () =>
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** Canonical form of a pressed key combination, e.g. "mod+shift+k". */
function describeEvent(event: KeyboardEvent) {
  const parts: string[] = [];
  const mod = isApple() ? event.metaKey : event.ctrlKey;
  if (mod) parts.push("mod");
  if (event.altKey) parts.push("alt");
  if (event.shiftKey) parts.push("shift");

  let key = event.key;
  if (key === " ") key = "space";
  else if (key.length === 1) key = key.toLowerCase();
  else key = key.toLowerCase();

  parts.push(key);
  return parts.join("+");
}

function isTextEntry(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export function KeyboardProvider({ children }: { children: React.ReactNode }) {
  const shortcuts = React.useRef(new Map<string, Shortcut>());
  const listeners = React.useRef(new Set<() => void>());

  const notify = React.useCallback(() => {
    listeners.current.forEach((listener) => listener());
  }, []);

  const registry = React.useMemo<Registry>(
    () => ({
      register(id, shortcut) {
        shortcuts.current.set(id, shortcut);
        notify();
      },
      unregister(id) {
        shortcuts.current.delete(id);
        notify();
      },
      list: () => [...shortcuts.current.values()],
      subscribe(listener) {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [notify],
  );

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const pressed = describeEvent(event);
      const inText = isTextEntry(event.target);

      for (const shortcut of shortcuts.current.values()) {
        if (shortcut.documentationOnly) continue;
        if (shortcut.keys !== pressed) continue;
        if (inText && !shortcut.allowInInput) continue;
        event.preventDefault();
        shortcut.run(event);
        return;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <KeyboardContext.Provider value={registry}>
      {children}
    </KeyboardContext.Provider>
  );
}

/** Register a shortcut for as long as the calling component is mounted. */
export function useShortcut(shortcut: Shortcut | null) {
  const registry = React.useContext(KeyboardContext);
  const id = React.useId();
  const latest = React.useRef(shortcut);

  // Keep the handler current without re-registering on every render.
  React.useEffect(() => {
    latest.current = shortcut;
  });

  React.useEffect(() => {
    if (!registry || !shortcut) return;
    registry.register(id, {
      ...shortcut,
      run: (event) => latest.current?.run(event),
    });
    return () => registry.unregister(id);
    // Re-register when the described binding changes, not on every render.
  }, [registry, id, shortcut?.keys, shortcut?.description, shortcut?.group]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Everything currently registered, for the `?` sheet. */
export function useShortcutList() {
  const registry = React.useContext(KeyboardContext);
  const [, force] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => registry?.subscribe(force), [registry]);

  return registry ? registry.list() : [];
}

/** "mod+k" → "⌘K" on Apple hardware, "Ctrl K" elsewhere. */
export function formatKeys(keys: string) {
  const apple = isApple();
  return keys
    .split("+")
    .map((part) => {
      if (part === "mod") return apple ? "⌘" : "Ctrl";
      if (part === "shift") return apple ? "⇧" : "Shift";
      if (part === "alt") return apple ? "⌥" : "Alt";
      if (part === "escape") return "Esc";
      if (part === "enter") return apple ? "↩" : "Enter";
      if (part === "arrowup") return "↑";
      if (part === "arrowdown") return "↓";
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join(apple ? "" : " ");
}
