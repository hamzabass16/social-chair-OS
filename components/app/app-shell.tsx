"use client";

import * as React from "react";

import { ShortcutSheet } from "@/components/app/shortcut-sheet";
import { Sidebar } from "@/components/app/sidebar";
import { TabBar } from "@/components/app/tab-bar";
import { KeyboardProvider } from "@/lib/keyboard";

/**
 * Sidebar on laptop, tab bar on phone. Both are rendered and chosen with CSS so
 * the server sends the right shell for either viewport without a flash.
 *
 * `selectors` and `palette` arrive as already-rendered server nodes, suspended
 * by the layout, so none of this waits on a query.
 */
export function AppShell({
  selectors,
  palette,
  intro,
  pendingRequests,
  children,
}: {
  selectors: React.ReactNode;
  palette: React.ReactNode;
  /** The tour or what changed, suspended by the layout like the palette. */
  intro: React.ReactNode;
  /** Awaited inside the badge, not here, so the shell still paints first. */
  pendingRequests: Promise<number>;
  children: React.ReactNode;
}) {
  return (
    <KeyboardProvider>
      <div className="flex min-h-dvh">
        <Sidebar selectors={selectors} pendingRequests={pendingRequests} />
        <div className="min-w-0 flex-1 pb-[4.5rem] lg:pb-0">{children}</div>
      </div>
      <TabBar />
      {palette}
      <ShortcutSheet />
      {intro}
    </KeyboardProvider>
  );
}
