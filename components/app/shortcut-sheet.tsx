"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as React from "react";

import { formatKeys, useShortcut, useShortcutList } from "@/lib/keyboard";
import { cn } from "@/lib/utils";

/** `?` — renders whatever is registered, so a new shortcut documents itself. */
export function ShortcutSheet() {
  const [open, setOpen] = React.useState(false);
  const shortcuts = useShortcutList();

  useShortcut({
    keys: "shift+?",
    description: "Keyboard shortcuts",
    group: "Global",
    run: () => setOpen((current) => !current),
  });

  const groups = React.useMemo(() => {
    const byGroup = new Map<string, typeof shortcuts>();
    for (const shortcut of shortcuts) {
      const list = byGroup.get(shortcut.group) ?? [];
      list.push(shortcut);
      byGroup.set(shortcut.group, list);
    }
    return [...byGroup.entries()];
  }, [shortcuts]);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className={cn(
            "fixed top-1/2 left-1/2 z-50 w-[min(32rem,calc(100vw-2rem))] max-h-[80vh] -translate-x-1/2 -translate-y-1/2",
            "overflow-y-auto rounded-card border border-hairline bg-surface p-5 shadow-2xl outline-none",
            "data-[state=open]:animate-[scale-in_160ms_cubic-bezier(0.22,1,0.36,1)]",
          )}
        >
          <Dialog.Title className="text-title-3 font-semibold">
            Keyboard shortcuts
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-footnote text-text-secondary">
            Registered on this screen.
          </Dialog.Description>

          <div className="mt-5 space-y-5">
            {groups.map(([group, items]) => (
              <section key={group}>
                <h3 className="section-header mb-2">{group}</h3>
                <dl className="space-y-1">
                  {items.map((shortcut) => (
                    <div
                      key={shortcut.keys + shortcut.description}
                      className="flex items-baseline justify-between gap-4 py-1"
                    >
                      <dt className="text-subhead text-text-secondary">
                        {shortcut.description}
                      </dt>
                      <dd>
                        <kbd className="data rounded border border-hairline bg-surface-2 px-1.5 py-0.5 text-caption text-text">
                          {formatKeys(shortcut.keys)}
                        </kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
