"use client";

import { Sparkles } from "lucide-react";
import * as React from "react";

import { addIdea } from "@/app/(app)/summer/actions";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { brainstormPrompt, parsePastedIdeas, stressFor, type Draft, type StressInput } from "@/lib/generator";
import type { BrainstormContext } from "@/lib/plan";
import type { IdeaArea } from "@/lib/seed-data/idea-seed";
import { useAction } from "@/lib/use-action";
import { haptic } from "@/lib/utils";

/**
 * Brainstorm with an AI assistant — whichever one the chair uses. The app
 * assembles the context; the chair pastes it in, and pastes the ideas back.
 * No key, no billing account, no external account to hand over.
 */
export function BrainstormExport({
  context,
  event,
}: {
  context: BrainstormContext;
  event?: (StressInput & { name: string }) | null;
}) {
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<"copy" | "paste">("copy");
  const [copied, setCopied] = React.useState(false);
  const [pasted, setPasted] = React.useState("");
  const [drafts, setDrafts] = React.useState<(Draft & { id: number })[]>([]);
  const [unmatched, setUnmatched] = React.useState<string[]>([]);

  const prompt = brainstormPrompt({
    ...context,
    event: event ? { name: event.name, date: event.date, stress: stressFor(event) } : null,
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt.text);
      haptic();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Refused: the preview is selectable, which is the fallback.
    }
  }

  function read() {
    const result = parsePastedIdeas(pasted);
    setDrafts(result.drafts.map((draft, id) => ({ ...draft, id })));
    setUnmatched(result.unmatched);
  }

  return (
    <>
      <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setOpen(true)}>
        <Sparkles className="size-4" aria-hidden />
        Brainstorm with an AI assistant
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Brainstorm with an AI assistant"
        description="Copy the context into the assistant you use, then paste its ideas back here to review."
      >
        <div className="px-4 pb-6">
          <Segmented
            label="Step"
            value={step}
            onChange={setStep}
            options={[
              { value: "copy", label: "1 · Copy the context" },
              { value: "paste", label: "2 · Paste ideas back" },
            ]}
          />

          {step === "copy" ? (
            <>
              <p className="mt-4 text-footnote text-text-secondary">
                No guest data and no brother names — roles instead.
                {prompt.lean ? ` The board leans away from ${prompt.lean}, so this asks mostly for ${prompt.lean} ideas.` : ""}
              </p>
              <Button size="lg" className="mt-3" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy"}
              </Button>
              <pre className="data mt-4 max-h-[50vh] overflow-auto rounded-md bg-surface-2 p-3 text-footnote whitespace-pre-wrap select-all">
                {prompt.text}
              </pre>
            </>
          ) : (
            <>
              <label htmlFor="paste-ideas" className="mt-4 block text-body">
                The assistant&apos;s answer
              </label>
              <textarea
                id="paste-ideas"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={6}
                placeholder="Title | description | spectacle or system | area"
                className="mt-2 w-full rounded-md bg-surface-2 px-3 py-2.5 text-subhead placeholder:text-text-tertiary"
              />
              <Button variant="secondary" size="lg" className="mt-2" disabled={!pasted.trim()} onClick={read}>
                Read the ideas
              </Button>

              {drafts.length > 0 ? (
                <>
                  <p className="section-header mt-6">Drafts · nothing is added until you add it</p>
                  <ul className="mt-2 space-y-3">
                    {drafts.map((draft) => (
                      <DraftCard key={draft.id} draft={draft} areas={context.areas} onDone={() => setDrafts((current) => current.filter((d) => d.id !== draft.id))} />
                    ))}
                  </ul>
                </>
              ) : null}

              {unmatched.length > 0 ? (
                <>
                  <p className="section-header mt-6">Not in the format — add these by hand</p>
                  <ul className="mt-2 space-y-2">
                    {unmatched.map((line, index) => (
                      <li key={index} className="flex items-start gap-2 rounded-md bg-surface-2 px-3 py-2 text-subhead">
                        <span className="min-w-0 flex-1">{line}</span>
                        <button
                          type="button"
                          className="min-h-11 shrink-0 px-2 text-footnote text-accent-text hover:underline"
                          onClick={() => {
                            setDrafts((current) => [...current, { id: Date.now() + index, title: line.slice(0, 120), description: "", kind: "SYSTEM", areas: [] }]);
                            setUnmatched((current) => current.filter((_, i) => i !== index));
                          }}
                        >
                          Make a draft
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}

function DraftCard({ draft, onDone, areas }: { draft: Draft & { id: number }; onDone: () => void; areas: string[] }) {
  const [title, setTitle] = React.useState(draft.title);
  const [description, setDescription] = React.useState(draft.description);
  const [kind, setKind] = React.useState(draft.kind);
  const [area, setArea] = React.useState<IdeaArea | "">(draft.areas[0] ?? "");
  const save = useAction();
  return (
    <li className="rounded-card border border-hairline p-3">
      <input aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="h-11 w-full rounded-md bg-surface-2 px-3 text-body" />
      <textarea
        aria-label="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={2}
        className="mt-2 w-full rounded-md bg-surface-2 px-3 py-2 text-subhead"
      />
      <div className="mt-2">
        <Segmented
          label="Kind"
          value={kind}
          onChange={setKind}
          options={[
            { value: "SPECTACLE", label: "Spectacle" },
            { value: "SYSTEM", label: "System" },
          ]}
        />
      </div>
      <select
        aria-label="Area"
        value={area}
        onChange={(e) => setArea(e.target.value as IdeaArea | "")}
        className="mt-2 h-11 w-full rounded-md bg-surface-2 px-3 text-body"
      >
        <option value="">No area</option>
        {areas.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      {save.error ? <p className="mt-2 text-footnote text-danger">{save.error}</p> : null}
      <div className="mt-2 flex gap-2">
        <Button
          size="sm"
          className="min-h-11"
          loading={save.pending}
          disabled={title.trim().length < 3}
          onClick={() =>
            save.run(() => addIdea({ title, description: description.trim() || null, kind, areas: area ? [area] : [] }), { onSuccess: onDone })
          }
        >
          Add to the board
        </Button>
        <Button variant="ghost" size="sm" className="min-h-11" onClick={onDone}>
          Discard
        </Button>
      </div>
    </li>
  );
}
