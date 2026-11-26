"use client";

import { Megaphone, Plus, Trash2 } from "lucide-react";
import * as React from "react";

import { deletePost, logPost } from "@/app/actions/posts";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { CHANNELS, type Channel } from "@/lib/posts";
import { fromHouseWallClock, houseTime } from "@/lib/timeline";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

export type PostRow = { id: string; channel: Channel; postedAt: string; link: string | null };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

/** Channel, time (now by default, in house time), and an optional link. Built for a phone. */
export function LogPostSheet({
  eventId,
  taskId = null,
  open,
  onOpenChange,
}: {
  eventId: string;
  taskId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const action = useAction();
  const [channel, setChannel] = React.useState<Channel>("INSTAGRAM_STORY");
  // Empty means "now": the default is read when the sheet renders, not stored.
  const [edited, setWhen] = React.useState("");
  const [link, setLink] = React.useState("");
  const when = edited || houseTime(new Date(), "yyyy-MM-dd'T'HH:mm");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const [date, time] = when.split("T");
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = time.split(":").map(Number);
    const postedAt = fromHouseWallClock(y, m, d, hh, mm).toISOString();
    void action.run(() => logPost({ eventId, channel, postedAt, link, taskId }), {
      onSuccess: () => {
        setLink("");
        setWhen("");
        onOpenChange(false);
      },
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Log a post" description="When a promotion went out, so its effect on invites can be measured.">
      <form onSubmit={submit} className="grid gap-4 px-4 pb-4">
        {action.error ? (
          <p role="alert" className="text-subhead text-danger">
            {action.error}
          </p>
        ) : null}
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-footnote text-text-secondary">Channel</legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(CHANNELS) as Channel[]).map((key) => (
              <label
                key={key}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center justify-center rounded-control border px-3 text-body has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-text",
                  channel === key ? "border-accent bg-accent/15 text-text" : "border-hairline text-text-secondary",
                )}
              >
                <input type="radio" name="channel" value={key} checked={channel === key} onChange={() => setChannel(key)} className="sr-only" />
                {CHANNELS[key].label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1 text-footnote text-text-secondary">
          When, house time
          <input type="datetime-local" className={cn(field, "data")} value={when} required onChange={(e) => setWhen(e.target.value)} />
        </label>
        <label className="grid gap-1 text-footnote text-text-secondary">
          Link, if there is one
          <input type="url" inputMode="url" className={cn(field, "data")} placeholder="https://" value={link} maxLength={500} onChange={(e) => setLink(e.target.value)} />
        </label>
        <Button type="submit" className="min-h-11" disabled={action.pending}>
          Log it
        </Button>
      </form>
    </Sheet>
  );
}

/** The event page's list of posts, and the button to log one. */
export function PostLog({ eventId, posts, canEdit }: { eventId: string; posts: PostRow[]; canEdit: boolean }) {
  const [open, setOpen] = React.useState(false);
  const action = useAction();
  return (
    <ListSection
      header="Posts"
      footer="Logged posts mark the arrival chart. Once two events have them, Analytics measures which kinds move invites."
    >
      {action.error ? (
        <p role="alert" className="px-4 py-2 text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      {posts.length === 0 ? (
        <p className="px-4 py-3 text-subhead text-text-secondary">None logged. Log each post as it goes out.</p>
      ) : (
        posts.map((post) => (
          <div key={post.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
            <Megaphone className="size-4 shrink-0 text-text-tertiary" aria-hidden />
            <span className="min-w-0 flex-1 text-body">
              {CHANNELS[post.channel].label}
              {post.link ? (
                <a href={post.link} target="_blank" rel="noreferrer" className="ml-2 text-footnote text-accent-text hover:underline">
                  Open
                </a>
              ) : null}
            </span>
            <span className="data shrink-0 text-footnote text-text-secondary">{houseTime(post.postedAt, "EEE d MMM, h:mm a")}</span>
            {canEdit ? (
              <button
                type="button"
                aria-label={`Delete the ${CHANNELS[post.channel].label.toLowerCase()} logged ${houseTime(post.postedAt, "EEE h:mm a")}`}
                className="-mr-3 flex size-11 shrink-0 items-center justify-center rounded-full text-text-tertiary hover:text-danger"
                onClick={() => {
                  if (window.confirm("Delete this logged post?")) void action.run(() => deletePost(post.id));
                }}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
        ))
      )}
      {canEdit ? (
        <div className="px-4 py-2">
          <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setOpen(true)}>
            <Plus className="size-4" aria-hidden /> Log a post
          </Button>
          <LogPostSheet eventId={eventId} open={open} onOpenChange={setOpen} />
        </div>
      ) : null}
    </ListSection>
  );
}
