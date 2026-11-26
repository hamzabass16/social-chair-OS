"use client";

import { Check } from "lucide-react";
import * as React from "react";

import { saveRequestNote } from "@/app/request-access/actions";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";

/**
 * The optional note.
 *
 * The request is already filed by the time this renders — signing in is the
 * request. This only adds context, so it says "sent" rather than "submitted":
 * nobody should leave this page unsure whether they actually asked.
 */
export function RequestNote({
  token,
  existingNote,
}: {
  token: string;
  existingNote: string | null;
}) {
  const [note, setNote] = React.useState(existingNote ?? "");
  const [saved, setSaved] = React.useState(existingNote !== null);
  const [busy, setBusy] = React.useState(false);
  const action = useAction();
  const id = React.useId();

  /*
   * "Sent" is only shown for a note that was actually stored.
   *
   * The token expires after 30 minutes. Someone who wrote their note, walked
   * away, and came back to press Send used to get a checkmark reading "Sent"
   * for a note that was never written — and the admin then saw a bare email
   * with no context and denied it. Neither side could ever discover why. This
   * component's own comment says nobody should leave unsure whether they
   * asked, which is precisely what it was doing.
   */
  async function save() {
    setBusy(true);
    try {
      await action.run(() => saveRequestNote(token, note), {
        onSuccess: () => setSaved(true),
        // A stranger on the request screen has no app to refresh, and no
        // buzz: this page is not a signed-in surface.
        refresh: false,
        buzz: false,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6">
      <label htmlFor={id} className="section-header">
        Anything to add
      </label>
      <textarea
        id={id}
        rows={3}
        value={note}
        maxLength={500}
        onChange={(changeEvent) => {
          setNote(changeEvent.target.value);
          setSaved(false);
        }}
        placeholder="Who you are, and why you need access."
        className="mt-2 w-full resize-none rounded-card border border-hairline bg-surface px-3 py-2 text-body text-text outline-none placeholder:text-text-tertiary focus:border-text-tertiary"
      />
      <div className="mt-2 flex items-center gap-3">
        <Button size="sm" variant="secondary" onClick={save} loading={busy}>
          {saved ? <Check className="size-4" aria-hidden /> : null}
          {saved ? "Sent" : "Send with my request"}
        </Button>
        <span className="text-caption text-text-tertiary">Optional.</span>
      </div>
      {action.error ? (
        <p className="mt-2 text-caption text-danger" role="alert">
          {action.error} Your request itself was already filed when you signed
          in — this note is the only thing that did not save.
        </p>
      ) : null}
    </div>
  );
}
