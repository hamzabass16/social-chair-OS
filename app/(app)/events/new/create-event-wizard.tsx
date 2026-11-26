"use client";

import { format, parseISO } from "date-fns";
import { AlertTriangle, Check, History } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ListRow, ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { StatusPill } from "@/components/ui/status";
import {
  bulkSpiritWindowClosed,
  describeDistance,
  nearestComparableEvents,
} from "@/lib/event-planning";
import { slotsForDate, type ParsedSlot } from "@/lib/annual-calendar";
import { haptic } from "@/lib/utils";

import { createEvent } from "./actions";

type PastEvent = {
  id: string;
  termId: string;
  name: string;
  date: string;
  floors: "ONE" | "TWO";
  invites: number | null;
  approved: number | null;
  revenue: string | null;
  girls: number | null;
  guys: number | null;
};

type Draft = {
  name: string;
  date: string;
  type: "PARTY" | "DARTY";
  floors: "ONE" | "TWO";
  theme: string;
};

const STEPS = ["Basics", "Theme", "History", "Confirm"] as const;

export function CreateEventWizard({
  termLabel,
  termId,
  pastEvents,
  calendar,
  prefill = {},
}: {
  termLabel: string;
  termId: string;
  pastEvents: PastEvent[];
  calendar: ParsedSlot[];
  prefill?: Partial<Draft>;
}) {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  const [draft, setDraft] = React.useState<Draft>({
    name: prefill.name ?? "",
    date: prefill.date ?? "",
    type: prefill.type ?? "PARTY",
    floors: prefill.floors ?? "TWO",
    theme: prefill.theme ?? "",
  });

  const slots = draft.date ? slotsForDate(calendar, draft.date) : [];
  const comparables = draft.date
    ? nearestComparableEvents(pastEvents, draft.date, termId)
    : [];
  const spiritWindowClosed =
    draft.date !== "" && bulkSpiritWindowClosed(draft.date, draft.type);

  const canAdvance =
    step === 0 ? draft.name.trim() !== "" && draft.date !== "" : true;

  function submit() {
    setError(null);
    startSaving(async () => {
      const result = await createEvent({
        name: draft.name,
        theme: draft.theme,
        date: draft.date,
        type: draft.type,
        floors: draft.floors,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      haptic();
      router.push("/timeline");
    });
  }

  return (
    <div className="mx-auto max-w-2xl">
      <ol className="mb-6 flex items-center gap-2" aria-label="Progress">
        {STEPS.map((label, index) => (
          <li
            key={label}
            // Which step you are on was carried by colour alone, which says
            // nothing to a screen reader and gave the smoke run no way to tell
            // a step that advanced from one that silently did not.
            aria-current={index === step ? "step" : undefined}
            className="flex flex-1 items-center gap-2"
          >
            <span
              className={
                index <= step
                  ? "data text-caption text-accent-text"
                  : "data text-caption text-text-tertiary"
              }
            >
              {index + 1}. {label}
            </span>
            <span
              aria-hidden
              className={`h-px flex-1 ${index < step ? "bg-accent" : "bg-hairline"}`}
            />
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <ListSection header="Basics" footer={`Created in ${termLabel}.`}>
          <Field
            label="Name"
            value={draft.name}
            autoFocus
            placeholder="As the flyer will say it"
            onChange={(event) =>
              setDraft((current) => ({ ...current, name: event.target.value }))
            }
          />
          <Field
            label="Date"
            type="date"
            value={draft.date}
            onChange={(event) =>
              setDraft((current) => ({ ...current, date: event.target.value }))
            }
          />
          <ListRow
            label="Type"
            trailing={
              <Segmented
                label="Event type"
                value={draft.type}
                onChange={(value) =>
                  setDraft((current) => ({ ...current, type: value }))
                }
                options={[
                  { value: "PARTY", label: "Party" },
                  { value: "DARTY", label: "Darty" },
                ]}
                className="w-44"
              />
            }
          />
          <ListRow
            label="Floors"
            detail="Every party should be a two-floor party."
            trailing={
              <Segmented
                label="Floors"
                value={draft.floors}
                onChange={(value) =>
                  setDraft((current) => ({ ...current, floors: value }))
                }
                options={[
                  { value: "ONE", label: "One" },
                  { value: "TWO", label: "Two" },
                ]}
                className="w-44"
              />
            }
          />
        </ListSection>
      ) : null}

      {step === 1 ? (
        <>
          {slots.length > 0 ? (
            <ListSection
              header="Annual calendar"
              footer="Themes rotate year to year; the timing does not."
            >
              {slots.map((slot) => (
                <ListRow
                  key={slot.name}
                  label={slot.name}
                  detail={`${slot.when} · ${slot.purpose}`}
                  value={slot.theme}
                  trailing={
                    slot.type !== draft.type ? (
                      <StatusPill tone="warn">{slot.type}</StatusPill>
                    ) : undefined
                  }
                />
              ))}
            </ListSection>
          ) : (
            <ListSection header="Annual calendar">
              <ListRow
                label="No recurring slot this month"
                detail="Nothing in the Manual's calendar lands here. A new theme is fine."
              />
            </ListSection>
          )}

          <ListSection
            header="Theme"
            footer="Pick a returning theme or write a new one."
          >
            <Field
              label="Theme"
              value={draft.theme}
              placeholder={slots[0]?.theme ?? "Optional"}
              onChange={(event) =>
                setDraft((current) => ({ ...current, theme: event.target.value }))
              }
            />
          </ListSection>

          {slots.length > 0 ? (
            <div className="-mt-4 mb-8 flex flex-wrap gap-2 px-1">
              {slots.map((slot) => (
                <button
                  key={slot.name}
                  type="button"
                  onClick={() =>
                    setDraft((current) => ({ ...current, theme: slot.theme }))
                  }
                  className="rounded-md border border-hairline px-2.5 py-1 text-footnote text-text-secondary transition-colors hover:border-text-tertiary hover:text-text"
                >
                  Use {slot.name}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
        <ListSection
          header="Nearest comparable events"
          footer={
            comparables.length > 0
              ? "Ranked by how close they fall to your date. This gets more useful every term."
              : undefined
          }
        >
          {comparables.length === 0 ? (
            <ListRow
              label="No past events to compare against"
              detail="The first event in a fresh install has nothing behind it. Later events will."
            />
          ) : (
            comparables.map(({ event, daysApart, isEarlier }) => (
              <ListRow
                key={event.id}
                label={event.name}
                detail={`${format(parseISO(event.date), "d MMM yyyy")} · ${describeDistance(daysApart, isEarlier)} · ${
                  event.floors === "TWO" ? "Two floors" : "One floor"
                }`}
                value={
                  event.invites !== null
                    ? `${event.invites} invites${event.approved !== null ? ` · ${event.approved} approved` : ""}${
                        event.revenue ? ` · $${Math.round(Number(event.revenue))}` : ""
                      }${
                        event.girls !== null && event.guys
                          ? ` · ${(event.girls / event.guys).toFixed(2)} ratio`
                          : ""
                      }`
                    : undefined
                }
              />
            ))
          )}
        </ListSection>
      ) : null}

      {step === 3 ? (
        <>
          <ListSection header="Confirm">
            <ListRow label="Name" value={draft.name} />
            <ListRow
              label="Date"
              value={draft.date ? format(parseISO(draft.date), "EEE d MMM yyyy") : "—"}
            />
            <ListRow label="Type" value={draft.type === "PARTY" ? "Party" : "Darty"} />
            <ListRow label="Floors" value={draft.floors === "TWO" ? "Two" : "One"} />
            <ListRow label="Theme" value={draft.theme || "—"} />
          </ListSection>

          <ListSection header="What happens next">
            <ListRow
              label="Timeline generated"
              detail={
                draft.type === "PARTY"
                  ? "T−14 through T−0, from the Manual's Planned Event Timeline."
                  : "T−7 through T−0. The darty runway is provisional — derived, not documented."
              }
              leading={<Check className="size-4 text-accent-text" aria-hidden />}
            />
            <ListRow
              label="Job posts and pricing snapshotted"
              detail="Copied onto this event, so later template edits never rewrite it."
              leading={<Check className="size-4 text-accent-text" aria-hidden />}
            />
            <ListRow
              label="Shifts created"
              detail={
                draft.type === "PARTY"
                  ? "10:00–11:30 PM and 11:30 PM–1:00 AM."
                  : "3:00–4:30 PM and 4:30–6:00 PM."
              }
              leading={<Check className="size-4 text-accent-text" aria-hidden />}
            />
          </ListSection>

          {spiritWindowClosed ? (
            <div className="mb-8 flex gap-3 rounded-card border border-warn/40 bg-warn/10 px-4 py-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
              <p className="text-subhead text-text">
                <span className="font-medium">Bulk spirit window closed.</span>{" "}
                The Spirits Direct order takes about two weeks and this event is
                sooner than that. Plan on City Liquor instead: the Beverage
                tab gives the cheapest mix of bottle sizes for the batches.
              </p>
            </div>
          ) : null}

          {error ? (
            <p className="mb-6 px-1 text-subhead text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </>
      ) : null}

      <div className="flex gap-2">
        {step > 0 ? (
          <Button
            variant="secondary"
            onClick={() => setStep((current) => current - 1)}
            disabled={saving}
          >
            Back
          </Button>
        ) : null}
        <div className="flex-1" />
        {step < STEPS.length - 1 ? (
          <Button
            onClick={() => setStep((current) => current + 1)}
            disabled={!canAdvance}
          >
            Continue
          </Button>
        ) : (
          <Button onClick={submit} loading={saving}>
            <History className="size-4" aria-hidden />
            Create event
          </Button>
        )}
      </div>
    </div>
  );
}
