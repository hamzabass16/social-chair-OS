"use client";

import { Lock, Shuffle, Unlock } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { addIdea, adoptIdea } from "@/app/(app)/summer/actions";
import { BrainstormExport } from "@/components/app/brainstorm-export";
import { Button } from "@/components/ui/button";
import { SelectRow } from "@/components/ui/select-row";
import { ideaKey } from "@/lib/footprints";
import { drawPair, stressFor, type DrawIdea, type StressInput } from "@/lib/generator";
import type { BrainstormContext } from "@/lib/plan";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type EventOption = StressInput & { id: string; name: string };
type Kind = "SPECTACLE" | "SYSTEM";

/**
 * One spectacle and one system, drawn from the open ideas and weighted toward
 * what the chosen night stresses. The Footprints rule as a tool: every idea
 * that makes a party look better, paired with one that makes it run better.
 */
export function IdeaGenerator({
  ideas,
  events,
  canEdit,
  brainstorm,
}: {
  ideas: DrawIdea[];
  events: EventOption[];
  canEdit: boolean;
  brainstorm: BrainstormContext | null;
}) {
  const [eventId, setEventId] = React.useState("");
  const [seed, setSeed] = React.useState(1);
  const [kept, setKept] = React.useState<{ spectacle?: string; system?: string }>({});
  const [own, setOwn] = React.useState<Partial<Record<Kind, { title: string; description: string }>>>({});
  const adopt = useAction();
  const router = useRouter();

  const event = events.find((candidate) => candidate.id === eventId) ?? null;
  const stress = stressFor(event);
  const pair = drawPair(ideas, stress, seed, kept);

  const shuffle = () => setSeed((current) => current + 1);
  const toggleKeep = (side: "spectacle" | "system", key: string | undefined) =>
    setKept((current) => ({ ...current, [side]: current[side] ? undefined : key }));

  /*
   * Two ideas, two or four writes. If one fails part way, what already landed
   * is shown at once, and a retry picks up where it stopped: an idea the chair
   * wrote that is already on the board is adopted, not added a second time.
   */
  async function adoptPair() {
    const result = await adoptBoth();
    if (!result.ok) router.refresh();
    return result;
  }
  async function adoptBoth() {
    for (const kind of ["SPECTACLE", "SYSTEM"] as const) {
      const written = own[kind];
      const drawn = kind === "SPECTACLE" ? pair.spectacle : pair.system;
      if (written?.title.trim()) {
        const key = ideaKey(written.title);
        if (!ideas.some((idea) => idea.key === key)) {
          const added = await addIdea({ title: written.title, description: written.description.trim() || null, kind, areas: [] });
          if (!added.ok) return added;
        }
        const result = await adoptIdea(key, eventId || null);
        if (!result.ok) return result;
      } else if (drawn) {
        const result = await adoptIdea(drawn.key, eventId || null);
        if (!result.ok) return result;
      }
    }
    return { ok: true as const };
  }

  const side = (kind: Kind) => {
    const drawn = kind === "SPECTACLE" ? pair.spectacle : pair.system;
    const sideKey = kind === "SPECTACLE" ? "spectacle" : "system";
    const written = own[kind];
    const isKept = Boolean(kept[sideKey]);
    return (
      <article className="flex flex-col rounded-card border border-hairline bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="section-header">{kind === "SPECTACLE" ? "Spectacle · looks better" : "System · runs better"}</p>
          {drawn && !written ? (
            <button
              type="button"
              aria-pressed={isKept}
              onClick={() => toggleKeep(sideKey, drawn.key)}
              className={cn("flex min-h-11 items-center gap-1 px-2 text-footnote", isKept ? "text-accent-text" : "text-text-secondary hover:text-text")}
            >
              {isKept ? <Lock className="size-3.5" aria-hidden /> : <Unlock className="size-3.5" aria-hidden />}
              {isKept ? "Kept" : "Keep"}
            </button>
          ) : null}
        </div>
        {written ? (
          <div className="mt-2 space-y-2">
            <input
              aria-label={`Your ${kind.toLowerCase()} idea`}
              value={written.title}
              onChange={(e) => setOwn((current) => ({ ...current, [kind]: { ...written, title: e.target.value } }))}
              placeholder="Title"
              maxLength={120}
              className="h-11 w-full rounded-md bg-surface-2 px-3 text-body"
            />
            <textarea
              aria-label={`What your ${kind.toLowerCase()} idea is`}
              value={written.description}
              onChange={(e) => setOwn((current) => ({ ...current, [kind]: { ...written, description: e.target.value } }))}
              placeholder="What it is"
              rows={2}
              className="w-full rounded-md bg-surface-2 px-3 py-2 text-subhead"
            />
            <button type="button" className="min-h-11 text-footnote text-text-secondary hover:underline" onClick={() => setOwn((current) => ({ ...current, [kind]: undefined }))}>
              Back to the drawn idea
            </button>
          </div>
        ) : drawn ? (
          <>
            <h3 className="mt-2 text-title-3 font-semibold text-balance">{drawn.title}</h3>
            {drawn.description ? <p className="mt-1 text-subhead text-pretty text-text-secondary">{drawn.description}</p> : null}
            {drawn.areas.length > 0 ? <p className="mt-2 text-caption text-text-tertiary">{drawn.areas.join(" · ")}</p> : null}
          </>
        ) : (
          <p className="mt-2 text-subhead text-text-secondary">
            No open {kind === "SPECTACLE" ? "spectacle" : "system"} ideas on the board. Write one.
          </p>
        )}
        {canEdit && !written ? (
          <button
            type="button"
            className="mt-auto flex min-h-11 items-center pt-2 text-subhead text-accent-text hover:underline"
            onClick={() => setOwn((current) => ({ ...current, [kind]: { title: "", description: "" } }))}
          >
            Write your own
          </button>
        ) : null}
      </article>
    );
  };

  const ready = (pair.spectacle || own.SPECTACLE?.title.trim()) && (pair.system || own.SYSTEM?.title.trim());

  return (
    <section aria-labelledby="generator" className="mb-10 px-4 lg:px-0">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 id="generator" className="section-header min-w-0 flex-1">
          Draw a pair
        </h2>
        {brainstorm ? <BrainstormExport context={brainstorm} event={event} /> : null}
      </div>
      <div className="-mx-4 mb-3 lg:mx-0 lg:max-w-md">
        <SelectRow
          label="For"
          value={eventId}
          onChange={(value) => {
            setEventId(value);
            setKept({});
          }}
          options={[{ value: "", label: "Any event" }, ...events.map((ev) => ({ value: ev.id, label: ev.name }))]}
        />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {side("SPECTACLE")}
        {side("SYSTEM")}
      </div>
      <p className="mt-3 text-footnote text-text-secondary">{pair.why}</p>
      {adopt.error ? <p className="mt-2 text-footnote text-danger">{adopt.error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-3">
        <Button variant="secondary" className="min-h-11" onClick={shuffle}>
          <Shuffle className="size-4" aria-hidden />
          {kept.spectacle || kept.system ? "Reroll the other" : "Shuffle"}
        </Button>
        {canEdit ? (
          <Button
            className="min-h-11"
            disabled={!ready}
            loading={adopt.pending}
            onClick={() =>
              adopt.run(adoptPair, {
                onSuccess: () => {
                  setOwn({});
                  setKept({});
                  shuffle();
                },
              })
            }
          >
            Adopt the pair{event ? ` for ${event.name}` : ""}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
