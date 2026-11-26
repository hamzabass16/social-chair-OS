"use client";

import { Check, Copy } from "lucide-react";
import * as React from "react";

import { saveIntegration, type IntegrationInput } from "@/app/(app)/more/integrations/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import { bridgePrompt, firstMessage, type BridgeInput } from "@/lib/ticketing-prompt";
import { useAction } from "@/lib/use-action";
import { cn, haptic } from "@/lib/utils";

type Brother = { id: string; name: string };
const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      haptic();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Refused: the text is selectable, which is the fallback.
    }
  }
  return (
    <div className="px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-subhead font-medium">{label}</p>
        <Button size="sm" variant="secondary" className="min-h-11" onClick={copy}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="data max-h-72 overflow-auto whitespace-pre-wrap rounded-control bg-bg p-3 text-footnote text-text-secondary">{text}</pre>
    </div>
  );
}

/**
 * The ticketing system as data — its name, its owner, how to reach them — so
 * a new owner is an edit, not a code change. Below it, the guide and the
 * words to send, built from whatever is recorded here.
 */
export function IntegrationsScreen({
  initial,
  brothers,
  guideHtml,
  contract,
  appUrl,
}: {
  initial: IntegrationInput & { ownerLabel: string | null };
  brothers: Brother[];
  guideHtml: string;
  contract: string;
  appUrl: string;
}) {
  const action = useAction();
  const [value, setValue] = React.useState<IntegrationInput>(initial);
  const set = (patch: Partial<IntegrationInput>) => setValue((current) => ({ ...current, ...patch }));
  const [mode, setMode] = React.useState<BridgeInput["mode"]>("push");
  const [stack, setStack] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const owner = value.ownerBrotherId ? (brothers.find((brother) => brother.id === value.ownerBrotherId)?.name ?? initial.ownerLabel) : value.ownerName || null;
  const systemName = value.systemName || "";
  const prompt = bridgePrompt({ systemName, ownerName: owner, mode, stack, appUrl, contract, notes });
  const message = firstMessage({ systemName, ownerName: owner });

  return (
    <>
      {action.error ? (
        <p role="alert" className="mb-4 rounded-card border border-danger/40 bg-danger/10 px-4 py-3 text-subhead text-danger">
          {action.error}
        </p>
      ) : null}

      <ListSection header="Ticketing system" footer="Change these when the system or its owner changes. The guide and the messages below follow.">
        <form
          className="grid gap-3 px-4 py-3 lg:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(() => saveIntegration("ticketing", value));
          }}
        >
          <label className="grid gap-1 text-footnote text-text-secondary">
            System
            <input className={field} value={value.systemName ?? ""} maxLength={80} placeholder="What its owner calls it" onChange={(e) => set({ systemName: e.target.value })} />
          </label>
          <label className="grid gap-1 text-footnote text-text-secondary">
            Link
            <input className={cn(field, "data")} type="url" inputMode="url" placeholder="https://" value={value.url ?? ""} maxLength={500} onChange={(e) => set({ url: e.target.value })} />
          </label>
          <label className="grid gap-1 text-footnote text-text-secondary">
            Owner
            <select className={field} value={value.ownerBrotherId ?? ""} onChange={(e) => set({ ownerBrotherId: e.target.value || null })}>
              <option value="">Not a brother on the roster</option>
              {brothers.map((brother) => (
                <option key={brother.id} value={brother.id}>
                  Br. {brother.name}
                </option>
              ))}
            </select>
          </label>
          {value.ownerBrotherId ? null : (
            <label className="grid gap-1 text-footnote text-text-secondary">
              Owner&apos;s name
              <input className={field} value={value.ownerName ?? ""} maxLength={80} onChange={(e) => set({ ownerName: e.target.value })} />
            </label>
          )}
          <label className="grid gap-1 text-footnote text-text-secondary">
            How to reach them
            <input className={field} value={value.ownerContact ?? ""} maxLength={200} placeholder="Phone, email or handle" onChange={(e) => set({ ownerContact: e.target.value })} />
          </label>
          <label className="grid gap-1 text-footnote text-text-secondary lg:col-span-2">
            Notes
            <textarea className={cn(field, "min-h-20 py-2")} value={value.notes ?? ""} maxLength={2000} placeholder="What was agreed, and when" onChange={(e) => set({ notes: e.target.value })} />
          </label>
          <div className="lg:col-span-2">
            <Button type="submit" className="min-h-11" disabled={action.pending}>
              Save
            </Button>
          </div>
        </form>
      </ListSection>

      <ListSection header="Build the bridge" footer="Paste the prompt into an LLM, or send it to the owner. It carries the app's contract verbatim, so it is right for any system.">
        <div className="grid gap-3 px-4 py-3 lg:grid-cols-2">
          <div className="grid gap-1 text-footnote text-text-secondary lg:col-span-2">
            How the system can talk
            <Segmented
              label="How the system can talk"
              value={mode}
              onChange={setMode}
              options={[
                { value: "push", label: "Sends on change" },
                { value: "poll", label: "Has an API" },
                { value: "export", label: "Exports only" },
              ]}
            />
          </div>
          <label className="grid gap-1 text-footnote text-text-secondary">
            Its stack, if known
            <input className={field} value={stack} maxLength={120} placeholder="What it is built on" onChange={(e) => setStack(e.target.value)} />
          </label>
          <label className="grid gap-1 text-footnote text-text-secondary">
            Anything else to say
            <input className={field} value={notes} maxLength={400} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>
        <CopyBlock label="The prompt" text={prompt} />
        <CopyBlock label="A first message to the owner" text={message} />
      </ListSection>

      <details className="mb-8 rounded-card bg-surface">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 py-3 text-body font-medium">The full guide</summary>
        <div className="reference-body border-t border-hairline px-4 py-3" dangerouslySetInnerHTML={{ __html: guideHtml }} />
      </details>
    </>
  );
}
