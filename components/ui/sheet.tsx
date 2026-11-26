"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as React from "react";
import { Drawer } from "vaul";

import { useIsDesktop } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

type SheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Laptop only: a side panel (the default), or a centred dialog. */
  desktop?: "panel" | "dialog";
};

/**
 * Bottom sheet on phone, right-hand side panel on laptop. The breakpoint is
 * read at runtime rather than with CSS because the two are different component
 * trees — safe here because nothing renders until the user opens it.
 */
export function Sheet(props: SheetProps) {
  const isDesktop = useIsDesktop();
  return isDesktop ? <SidePanel {...props} /> : <BottomSheet {...props} />;
}

function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: SheetProps) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Drawer.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88vh] w-full max-w-2xl flex-col",
            "rounded-t-sheet border-t border-hairline bg-surface outline-none",
          )}
        >
          <div className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full bg-hairline" />
          <header className="px-4 pt-4 pb-3">
            <Drawer.Title className="text-title-3 font-semibold">
              {title}
            </Drawer.Title>
            {description ? (
              <Drawer.Description className="mt-1 text-footnote text-text-secondary">
                {description}
              </Drawer.Description>
            ) : (
              <Drawer.Description className="sr-only">{title}</Drawer.Description>
            )}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {children}
          </div>
          {footer ? (
            <footer className="safe-bottom border-t border-hairline px-4 py-3">
              {footer}
            </footer>
          ) : (
            <div className="safe-bottom" />
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  desktop = "panel",
}: SheetProps) {
  const dialog = desktop === "dialog";
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 data-[state=open]:animate-[fade-in_150ms_ease-out]" />
        <Dialog.Content
          className={cn(
            dialog
              ? "fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-full max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-card border border-hairline bg-surface shadow-2xl outline-none data-[state=open]:animate-[fade-in_150ms_ease-out]"
              : "fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-hairline bg-surface outline-none shadow-2xl data-[state=open]:animate-[slide-in-right_220ms_cubic-bezier(0.22,1,0.36,1)]",
          )}
        >
          <header className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
            <div>
              <Dialog.Title className="text-title-3 font-semibold">
                {title}
              </Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-1 text-footnote text-text-secondary">
                  {description}
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">
                  {title}
                </Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label="Close"
              className="-mr-1 rounded-md p-1.5 text-text-tertiary transition-colors hover:bg-surface-2 hover:text-text"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {children}
          </div>
          {footer ? (
            <footer className="border-t border-hairline px-5 py-4">
              {footer}
            </footer>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
