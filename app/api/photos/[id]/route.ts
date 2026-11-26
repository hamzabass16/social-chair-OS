import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { itemPhotos } from "@/lib/db/schema";
import { requireOperator } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * A photo's bytes, for anyone signed in, viewers included. `?size=thumb` is
 * the small JPEG for lists, pull lists and the report. A photo never changes
 * once stored — a new one gets a new id — so the browser may keep it.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireOperator();
  const { id } = await params;
  if (!/^[a-z0-9]{8,40}$/.test(id)) return new Response("Not found.", { status: 404 });
  const thumb = new URL(request.url).searchParams.get("size") === "thumb";
  // Only the bytes asked for: a list of thumbnails never reads the full images.
  const [photo] = await db
    .select({ bytes: thumb ? itemPhotos.thumb : itemPhotos.image, mime: itemPhotos.mime })
    .from(itemPhotos)
    .where(eq(itemPhotos.id, id));
  if (!photo) return new Response("Not found.", { status: 404 });
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "Content-Type": thumb ? "image/jpeg" : photo.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
