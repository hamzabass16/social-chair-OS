"use client";

import { Camera, ImageIcon, ImagePlus, Star, Trash2 } from "lucide-react";
import * as React from "react";

import { addItemPhoto, removeItemPhoto, setMainPhoto } from "@/app/(app)/equipment/photo-actions";
import { Button } from "@/components/ui/button";
import { canAddPhoto, photoUrl, PHOTOS } from "@/lib/photo-bytes";
import type { PhotoRef } from "@/lib/photos-data";
import { redrawPhoto } from "@/lib/photo-redraw";
import { cn } from "@/lib/utils";
import { useAction } from "@/lib/use-action";

/** A list row's photo: the item's main one, small and square, or a quiet empty slot so rows stay aligned. */
export function PhotoThumb({ photo, className }: { photo: PhotoRef | null | undefined; className?: string }) {
  if (!photo) {
    return (
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-md bg-surface-2 text-text-tertiary", className)} aria-hidden>
        <ImageIcon className="size-4" />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- a signed-in route serving bytes from the database; next/image would proxy it for nothing.
  return <img src={photoUrl(photo.id, "thumb")} alt="" width={44} height={44} loading="lazy" className={cn("size-11 shrink-0 rounded-md bg-surface-2 object-cover", className)} />;
}

/**
 * An item's photos on its sheet: the one selected shown full size, the others
 * as thumbnails. An admin adds one by taking it (the camera opens directly on
 * a phone) or choosing it; it is redrawn in the browser before it is sent,
 * which also drops the location data a phone writes.
 */
export function ItemPhotos({ kind, itemId, itemName, photos, canEdit }: { kind: "equipment" | "stock"; itemId: string; itemName: string; photos: PhotoRef[]; canEdit: boolean }) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [preparing, setPreparing] = React.useState(false);
  const [prepareError, setPrepareError] = React.useState<string | null>(null);
  const upload = useAction();
  const change = useAction();
  const take = React.useRef<HTMLInputElement>(null);
  const choose = React.useRef<HTMLInputElement>(null);
  const shown = photos.find((photo) => photo.id === selectedId) ?? photos[0] ?? null;
  const room = canAddPhoto(photos.length);

  async function add(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPrepareError(null);
    setPreparing(true);
    let redrawn;
    try {
      redrawn = await redrawPhoto(file);
    } catch (thrown) {
      console.error("Photo redraw failed", thrown);
      setPrepareError("That file could not be read as a photo. Take or choose another.");
      return;
    } finally {
      setPreparing(false);
    }
    const form = new FormData();
    form.set("kind", kind);
    form.set("itemId", itemId);
    form.set("image", redrawn.image, "photo");
    form.set("thumb", redrawn.thumb, "thumb.jpg");
    await upload.run(() => addItemPhoto(form));
  }

  return (
    <section aria-label={`Photos of ${itemName}`} className="mb-6">
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- see PhotoThumb.
        <img
          src={photoUrl(shown.id)}
          alt={`${itemName}${shown.isMain ? "" : ", another photo"}`}
          width={shown.width}
          height={shown.height}
          className="max-h-80 w-full rounded-card bg-surface-2 object-contain"
        />
      ) : (
        <p className="rounded-card bg-surface-2/40 px-4 py-6 text-center text-subhead text-text-secondary">
          {canEdit ? "No photo yet. Photograph the item, not people." : "No photo yet."}
        </p>
      )}

      {photos.length > 1 ? (
        <div className="mt-2 flex gap-2" role="group" aria-label="Choose a photo">
          {photos.map((photo, index) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setSelectedId(photo.id)}
              aria-pressed={shown?.id === photo.id}
              aria-label={`Photo ${index + 1}${photo.isMain ? ", the main one" : ""}`}
              className={cn("relative rounded-md outline-offset-2", shown?.id === photo.id ? "outline outline-2 outline-accent" : "")}
            >
              <PhotoThumb photo={photo} />
              {photo.isMain ? <Star className="absolute right-0.5 top-0.5 size-3 fill-current text-text" aria-hidden /> : null}
            </button>
          ))}
        </div>
      ) : null}

      {canEdit ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <input ref={take} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={add} />
          <input ref={choose} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={add} data-testid="choose-photo" />
          {/* On a phone the camera opens directly; a computer has no camera to open, so it only chooses. */}
          <Button variant="secondary" size="sm" className="min-h-11 lg:hidden" disabled={!room || preparing || upload.pending} onClick={() => take.current?.click()}>
            <Camera className="size-4" aria-hidden />
            Take a photo
          </Button>
          <Button variant="secondary" size="sm" className="min-h-11" disabled={!room || preparing || upload.pending} loading={preparing || upload.pending} onClick={() => choose.current?.click()}>
            <ImagePlus className="size-4" aria-hidden />
            Choose a photo
          </Button>
          {shown && !shown.isMain ? (
            <Button variant="ghost" size="sm" className="min-h-11" disabled={change.pending} onClick={() => change.run(() => setMainPhoto({ id: shown.id }))}>
              <Star className="size-4" aria-hidden />
              Make it the main photo
            </Button>
          ) : null}
          {shown ? (
            <Button variant="ghost" size="sm" className="min-h-11" disabled={change.pending} onClick={() => change.run(() => removeItemPhoto({ id: shown.id }), { onSuccess: () => setSelectedId(null) })}>
              <Trash2 className="size-4" aria-hidden />
              Remove this photo
            </Button>
          ) : null}
        </div>
      ) : null}
      {canEdit && !room ? <p className="mt-2 text-footnote text-text-secondary">{PHOTOS.maxPerItem} photos is the most an item keeps. Remove one to add another.</p> : null}
      {prepareError || upload.error || change.error ? (
        <p role="alert" className="mt-2 text-footnote text-danger">
          {prepareError ?? upload.error ?? change.error}
        </p>
      ) : null}
    </section>
  );
}
