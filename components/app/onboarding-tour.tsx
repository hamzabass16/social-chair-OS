"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BookOpen, CalendarClock, CalendarDays, Code2, Eye, LifeBuoy, Pencil, RefreshCw, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { completeOnboarding, markChangesSeen } from "@/app/actions/onboarding";
import { Button } from "@/components/ui/button";
import { guideHref } from "@/lib/guide";
import { cn, haptic } from "@/lib/utils";

export type TourVariant = "new" | "viewer" | "returning";

export type TourChanges = {
  app: { date: string; text: string }[];
  manual: { date: string; summary: string; reason: string; by: string }[];
};

type Screen = { icon: LucideIcon; title: string; body: string; links: { label: string; anchor: string }[] };

/**
 * The mental model, not the controls: the guide has those. Each screen links to
 * its section. A chair meets the app the day the outgoing one adds him, and
 * nobody will be sitting next to him to explain it.
 */
const MODEL: Record<string, Screen> = {
  manual: {
    icon: BookOpen,
    title: "The Manual is the rules. The app carries them out.",
    body: "The Manual, in Drive, holds the rules and the reasons: the posts, the runway, the prices. The app is where you apply them to each party. Where the two disagree, the Manual wins, and the app says so.",
    links: [
      { label: "Reference", anchor: "reference" },
      { label: "The guide itself", anchor: "how-to-use-this-guide" },
    ],
  },
  year: {
    icon: CalendarDays,
    title: "The year",
    body: "The dashboard calendar shows every party: past, scheduled, planned, and last year's not yet scheduled, faded, with an alert four weeks out. Summer is Summertime Planning: the checklist, the ideas every chair left, and next year's plan.",
    links: [
      { label: "Dashboard", anchor: "dashboard" },
      { label: "Summer", anchor: "summer" },
    ],
  },
  party: {
    icon: CalendarClock,
    title: "A party's life",
    body: "Create the event and it copies its runway, posts, tariff and checks. Then the runway: the timeline from T−14, guests from the day invites open, beverage and equipment, the roster from T−2, the pre-doors checks by 10:00 PM, and the results import after.",
    links: [
      { label: "Create an event", anchor: "create-an-event" },
      { label: "Timeline", anchor: "timeline" },
      { label: "The event page", anchor: "the-event-page" },
    ],
  },
  sync: {
    icon: RefreshCw,
    title: "The Manual and the app stay in step",
    body: "Job posts, the calendar, prices and the tariff are synced with their Drive documents: a change on either side waits in Sync review. The runway, event-day checks, risk calls, shifts, summer and handover steps are held in the app: each change gives you the lines for the Manual and its Change Log. Equipment and stock live only in the app.",
    links: [
      { label: "Sync review", anchor: "sync-review" },
      { label: "Standards", anchor: "standards" },
    ],
  },
  where: {
    icon: Pencil,
    title: "Where to change things",
    body: "One party only: change it on the event. Every party from now on: change the standard, in Settings → Standards. The document itself: edit it in Drive, and Sync review brings it in. Never delete a brother; deactivate him.",
    links: [
      { label: "The event page", anchor: "the-event-page" },
      { label: "Standards", anchor: "standards" },
    ],
  },
  alive: {
    icon: LifeBuoy,
    title: "Keeping it alive",
    body: "Take a backup every 30 days and before any change to the database. Turn on notifications for the morning digest. The handover moves the role to the next chair, step by step. The technical steward can repair the app when you cannot.",
    links: [
      { label: "Backup", anchor: "backup" },
      { label: "Handover", anchor: "handover" },
      { label: "Accounts", anchor: "accounts" },
    ],
  },
  code: {
    icon: Code2,
    title: "Working on the code",
    body: "You will change the app with a coding assistant. Settings → Working on the code sets one up, with the first message for every session. It works on the preview copy and asks before it touches the live app.",
    links: [{ label: "Working on the code", anchor: "working-on-the-code" }],
  },
  viewer: {
    icon: Eye,
    title: "You can see everything, and change nothing",
    body: "Your role is Viewer: the dashboard, every party, analytics, equipment and stock, the Manual in Reference, and who holds the technical steward role. Changes, and the handover, are the chair's. If something looks wrong, tell the chair, or the technical steward.",
    links: [
      { label: "Dashboard", anchor: "dashboard" },
      { label: "Reference", anchor: "reference" },
    ],
  },
};

const SCREENS: Record<Exclude<TourVariant, "returning">, Screen[]> = {
  new: [MODEL.manual, MODEL.year, MODEL.party, MODEL.sync, MODEL.where, MODEL.alive, MODEL.code],
  viewer: [MODEL.manual, MODEL.viewer, MODEL.party, MODEL.sync, MODEL.alive, MODEL.code],
};

const isVariant = (value: string | null): value is TourVariant => value === "new" || value === "viewer" || value === "returning";

export function OnboardingTour({ variant, changes }: { variant: TourVariant | null; changes: TourChanges }) {
  const params = useSearchParams();
  // Replayed from Settings: ?tour=new, ?tour=viewer or ?tour=returning.
  const asked = params.get("tour");
  const replay = isVariant(asked) ? asked : null;
  const shown = replay ?? variant;
  if (!shown) return null;
  // A new replay is a new dialog, opened at its first screen.
  return <TourDialog key={replay ?? "first"} shown={shown} replay={replay !== null} changes={changes} />;
}

function TourDialog({ shown, replay, changes }: { shown: TourVariant; replay: boolean; changes: TourChanges }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = React.useState(true);
  const [step, setStep] = React.useState(0);
  const [, startTransition] = React.useTransition();

  function finish() {
    haptic();
    setOpen(false);
    startTransition(async () => {
      // A replay records nothing; the first run and the changes do.
      if (!replay) await (shown === "returning" ? markChangesSeen() : completeOnboarding());
      if (replay) {
        const rest = new URLSearchParams(params.toString());
        rest.delete("tour");
        router.replace(`${pathname}${rest.size ? `?${rest}` : ""}` as never);
      } else router.refresh();
    });
  }

  const guideLinks = (links: Screen["links"]) => (
    <p className="mt-3 flex flex-wrap items-center gap-x-3 text-subhead text-text-tertiary">
      <span>In the guide:</span>
      {links.map((link) => (
        <Link key={link.anchor} href={guideHref(link.anchor) as never} onClick={finish} className="inline-flex min-h-11 items-center text-accent-text hover:underline">
          {link.label}
        </Link>
      ))}
    </p>
  );

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? setOpen(true) : finish())}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
        <Dialog.Content
          // Focus lands on the way forward, not on Skip.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-primary]")?.focus();
          }}
          className={cn(
            "fixed bottom-0 left-1/2 z-50 max-h-[90dvh] w-full max-w-lg -translate-x-1/2 overflow-y-auto sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2",
            "safe-bottom rounded-t-sheet border border-hairline bg-surface p-6 outline-none sm:rounded-card",
            "data-[state=open]:animate-[scale-in_200ms_cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none",
          )}
        >
          {shown === "returning" ? <Changes changes={changes} guideLinks={guideLinks} finish={finish} /> : <Screens screens={SCREENS[shown]} step={step} setStep={setStep} guideLinks={guideLinks} finish={finish} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Screens({
  screens,
  step,
  setStep,
  guideLinks,
  finish,
}: {
  screens: Screen[];
  step: number;
  setStep: React.Dispatch<React.SetStateAction<number>>;
  guideLinks: (links: Screen["links"]) => React.ReactNode;
  finish: () => void;
}) {
  const current = screens[Math.min(step, screens.length - 1)];
  const Icon = current.icon;
  const last = step >= screens.length - 1;
  return (
    <>
      <Icon className="size-6 text-accent-text" aria-hidden />
      <Dialog.Title className="mt-4 text-title-3 font-semibold text-balance">{current.title}</Dialog.Title>
      <Dialog.Description className="mt-2 text-body text-text-secondary">{current.body}</Dialog.Description>
      {guideLinks(current.links)}

      <div className="mt-5 flex items-center gap-1.5" aria-hidden>
        {screens.map((screen, index) => (
          <span key={screen.title} className={cn("h-1 flex-1 rounded-full transition-colors", index <= step ? "bg-accent-text" : "bg-surface-2")} />
        ))}
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <button type="button" onClick={finish} className="inline-flex min-h-11 items-center text-subhead text-text-tertiary transition-colors hover:text-text-secondary">
          Skip
        </button>
        <div className="flex gap-2">
          {step > 0 ? (
            <Button variant="secondary" className="min-h-11" onClick={() => setStep((current) => current - 1)}>
              Back
            </Button>
          ) : null}
          <Button data-primary className="min-h-11" onClick={() => (last ? finish() : setStep((current) => current + 1))}>
            {last ? "Start" : "Next"}
          </Button>
        </div>
      </div>

      <p className="data mt-4 text-caption text-text-tertiary">
        {step + 1} of {screens.length} · replay it from Settings
      </p>
    </>
  );
}

function Changes({ changes, guideLinks, finish }: { changes: TourChanges; guideLinks: (links: Screen["links"]) => React.ReactNode; finish: () => void }) {
  const none = changes.app.length === 0 && changes.manual.length === 0;
  return (
    <>
      <Sparkles className="size-6 text-accent-text" aria-hidden />
      <Dialog.Title className="mt-4 text-title-3 font-semibold text-balance">What changed since you last looked</Dialog.Title>
      <Dialog.Description className="mt-2 text-body text-text-secondary">
        {none ? "Nothing yet. New changes show here the next time you sign in after them." : "The app's changes, and the Manual's Change Log entries recorded since your last visit."}
      </Dialog.Description>
      {changes.app.length ? (
        <>
          <p className="mt-4 text-subhead font-medium">In the app</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-subhead text-text-secondary">
            {changes.app.map((entry) => (
              <li key={`${entry.date}:${entry.text}`}>
                <span className="data text-text-tertiary">{entry.date}</span> {entry.text.replace(/\*\*|\*/g, "")}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {changes.manual.length ? (
        <>
          <p className="mt-4 text-subhead font-medium">In the Manual&apos;s Change Log</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-subhead text-text-secondary">
            {changes.manual.map((entry) => (
              <li key={`${entry.date}:${entry.summary}`}>
                <span className="data text-text-tertiary">{entry.date}</span> {entry.summary}. <span className="text-text-tertiary">{entry.reason} · {entry.by}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {guideLinks([{ label: "every page", anchor: "how-to-use-this-guide" }])}
      <div className="mt-6 flex justify-end">
        <Button data-primary className="min-h-11" onClick={finish}>
          Done
        </Button>
      </div>
    </>
  );
}
