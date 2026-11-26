"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Search } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import * as React from "react";

import { DESKTOP_NAV } from "@/components/app/nav-items";
import { formatKeys, useShortcut } from "@/lib/keyboard";
import { cn } from "@/lib/utils";

export type CommandTarget = {
  id: string;
  label: string;
  hint?: string;
  group: string;
  href: Route;
};

/**
 * ⌘K. Screens contribute targets by passing them in from the server, so a new
 * phase adds rows here rather than building its own jump-to UI.
 */
export function CommandPalette({ targets }: { targets: CommandTarget[] }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  const all = React.useMemo<CommandTarget[]>(
    () => [
      ...DESKTOP_NAV.map((item) => ({
        id: `nav:${item.href}`,
        label: item.label,
        group: "Go to",
        href: item.href,
      })),
      ...targets,
    ],
    [targets],
  );

  const results = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return all.slice(0, 40);
    return all
      .filter((item) =>
        `${item.label} ${item.hint ?? ""}`.toLowerCase().includes(needle),
      )
      .slice(0, 40);
  }, [all, query]);

  function search(next: string) {
    setQuery(next);
    setActive(0);
  }

  useShortcut({
    keys: "mod+k",
    description: "Command palette",
    group: "Global",
    allowInInput: true,
    run: () => setOpen((current) => !current),
  });

  function choose(target: CommandTarget) {
    setOpen(false);
    setQuery("");
    router.push(target.href);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || (event.key === "j" && event.ctrlKey)) {
      event.preventDefault();
      setActive((current) => Math.min(current + 1, results.length - 1));
    } else if (event.key === "ArrowUp" || (event.key === "k" && event.ctrlKey)) {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      choose(results[active]);
    }
  }

  React.useEffect(() => {
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  let lastGroup = "";

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          onKeyDown={onKeyDown}
          className={cn(
            "fixed top-[15vh] left-1/2 z-50 w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2",
            "overflow-hidden rounded-card border border-hairline bg-surface shadow-2xl outline-none",
            "data-[state=open]:animate-[scale-in_160ms_cubic-bezier(0.22,1,0.36,1)]",
          )}
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Jump to a screen, an event, or a brother.
          </Dialog.Description>

          <div className="flex items-center gap-3 border-b border-hairline px-4">
            <Search className="size-4 shrink-0 text-text-tertiary" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(event) => search(event.target.value)}
              placeholder="Jump to…"
              aria-label="Search commands"
              className="w-full bg-transparent py-3.5 text-body outline-none placeholder:text-text-tertiary"
            />
          </div>

          <div ref={listRef} className="max-h-[22rem] overflow-y-auto py-2">
            {results.length === 0 ? (
              <p className="px-4 py-6 text-center text-subhead text-text-secondary">
                No matches.
              </p>
            ) : (
              results.map((item, index) => {
                const header = item.group !== lastGroup ? item.group : null;
                lastGroup = item.group;
                return (
                  <React.Fragment key={item.id}>
                    {header ? (
                      <p className="section-header px-4 pt-3 pb-1">{header}</p>
                    ) : null}
                    <button
                      type="button"
                      data-active={index === active}
                      onMouseMove={() => setActive(index)}
                      onClick={() => choose(item)}
                      className={cn(
                        "flex w-full items-baseline gap-3 px-4 py-2 text-left text-subhead transition-colors",
                        index === active
                          ? "bg-accent-subtle text-text"
                          : "text-text-secondary",
                      )}
                    >
                      <span className="truncate">{item.label}</span>
                      {item.hint ? (
                        <span className="data ml-auto shrink-0 text-caption text-text-tertiary">
                          {item.hint}
                        </span>
                      ) : null}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>

          <footer className="flex items-center gap-4 border-t border-hairline px-4 py-2 text-caption text-text-tertiary">
            <span>
              <kbd className="data">↑↓</kbd> move
            </span>
            <span>
              <kbd className="data">{formatKeys("enter")}</kbd> open
            </span>
            <span>
              <kbd className="data">{formatKeys("escape")}</kbd> close
            </span>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
