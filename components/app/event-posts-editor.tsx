"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import * as React from "react";

import { addEventJobPost, editEventJobPost, postAssignees, removeEventJobPost, type JobPostInput } from "@/app/(app)/roster/actions";
import { Button } from "@/components/ui/button";
import { ListSection } from "@/components/ui/list";
import { Sheet } from "@/components/ui/sheet";
import { formatRange } from "@/lib/headcount";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/utils";

type Post = { id: string; area: string; name: string; brothersRequired: number; brothersMax: number; brothersNote: string; description: string | null };

const field = "min-h-11 w-full rounded-control border border-hairline bg-bg px-3 text-body focus-visible:border-accent focus-visible:outline-none";

function PostForm({ eventId, post, onDone }: { eventId: string; post: Post | null; onDone: () => void }) {
  const action = useAction();
  const [value, setValue] = React.useState<JobPostInput>({
    area: post?.area ?? "",
    name: post?.name ?? "",
    brothersRequired: post?.brothersRequired ?? 1,
    brothersMax: post?.brothersMax ?? 1,
    brothersNote: post?.brothersNote ?? "",
    description: post?.description ?? "",
  });
  const set = (patch: Partial<JobPostInput>) => setValue((current) => ({ ...current, ...patch }));
  return (
    <form
      className="grid gap-4 px-4 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        void action.run(() => (post ? editEventJobPost(post.id, value) : addEventJobPost(eventId, value)), { onSuccess: onDone });
      }}
    >
      {action.error ? (
        <p role="alert" className="text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      <label className="grid gap-1 text-footnote text-text-secondary">
        Area
        <input className={field} value={value.area} maxLength={60} required onChange={(e) => set({ area: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-footnote text-text-secondary">
          Brothers, at least
          <input type="number" inputMode="numeric" min={0} max={20} className={cn(field, "data")} value={value.brothersRequired} onChange={(e) => set({ brothersRequired: Number(e.target.value) })} />
        </label>
        <label className="grid gap-1 text-footnote text-text-secondary">
          Brothers, at most
          <input type="number" inputMode="numeric" min={0} max={20} className={cn(field, "data")} value={value.brothersMax} onChange={(e) => set({ brothersMax: Number(e.target.value) })} />
        </label>
      </div>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Condition, if any
        <input className={field} value={value.brothersNote} maxLength={200} placeholder="4 at close · if needed" onChange={(e) => set({ brothersNote: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        Post
        <input className={field} value={value.name} maxLength={100} required onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label className="grid gap-1 text-footnote text-text-secondary">
        What the post does
        <textarea className={cn(field, "min-h-24 py-2")} value={value.description ?? ""} maxLength={1000} onChange={(e) => set({ description: e.target.value })} />
      </label>
      <Button type="submit" className="min-h-11" disabled={action.pending}>
        {post ? "Save" : "Add post"}
      </Button>
    </form>
  );
}

/**
 * This event's posts: add one for this event, change how many brothers a post
 * needs or what it does, or remove one. The Manual's standard and every other
 * event are untouched.
 */
export function EventPostsEditor({ eventId, posts, canEdit }: { eventId: string; posts: Post[]; canEdit: boolean }) {
  const action = useAction();
  const [editing, setEditing] = React.useState<{ post: Post | null } | null>(null);

  async function remove(post: Post) {
    const who = await postAssignees(post.id);
    if (!who.ok) return void action.run(async () => who);
    const named = who.count
      ? `${post.name} has ${who.count} ${who.count === 1 ? "assignment" : "assignments"}: ${who.names.join(", ")}. Removing the post removes them.

`
      : "";
    if (!window.confirm(`${named}Remove ${post.name} from this event? The standard keeps it.`)) return;
    void action.run(() => removeEventJobPost(post.id, who.count));
  }

  if (!canEdit) return null;
  return (
    <ListSection className="mt-8" header="This event's posts" footer="Edits change this event only. The Manual's standard, which new events copy, is unchanged.">
      {action.error ? (
        <p role="alert" className="px-4 py-2 text-subhead text-danger">
          {action.error}
        </p>
      ) : null}
      {posts.map((post) => (
        <div key={post.id} className="flex min-h-11 items-center gap-3 px-4 py-2">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body">{post.name}</span>
            <span className="block text-caption text-text-secondary">
              {post.area} · <span className="data">{formatRange({ min: post.brothersRequired, max: post.brothersMax })}</span> {post.brothersMax === 1 ? "brother" : "brothers"}
              {post.brothersNote ? ` · ${post.brothersNote}` : ""}
            </span>
          </span>
          <button type="button" aria-label={`Edit ${post.name}`} onClick={() => setEditing({ post })} className="-my-2 flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-text">
            <Pencil className="size-4" aria-hidden />
          </button>
          <button type="button" aria-label={`Remove ${post.name}`} disabled={action.pending} onClick={() => void remove(post)} className="-my-2 -mr-3 flex size-11 items-center justify-center rounded-full text-text-tertiary hover:text-danger">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      <div className="px-4 py-2">
        <Button variant="secondary" size="sm" className="min-h-11" onClick={() => setEditing({ post: null })}>
          <Plus className="size-4" aria-hidden /> Add a post
        </Button>
      </div>
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={editing?.post ? `Edit ${editing.post.name}` : "Add a post"} description="For this event only.">
        {editing ? <PostForm key={editing.post?.id ?? "new"} eventId={eventId} post={editing.post} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </ListSection>
  );
}
