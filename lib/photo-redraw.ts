import { fitWithin, PHOTOS } from "@/lib/photo-bytes";

/*
 * A photo, redrawn in the browser before it is uploaded: about 1,280 px on the
 * long side, compressed to about 200 KB, plus a small JPEG thumbnail. Drawing
 * the pixels onto a canvas and encoding them again keeps nothing of the file
 * but the picture, so the location data a phone writes never leaves it.
 *
 * Orientation: `createImageBitmap` applies the EXIF orientation by default
 * (asked for explicitly below), so a portrait photo from a phone lands upright
 * and its width and height are the upright ones.
 */

export type Redrawn = { image: Blob; thumb: Blob; width: number; height: number };

function canvasFor(bitmap: ImageBitmap, max: number) {
  const size = fitWithin(bitmap.width, bitmap.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw the photo.");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  return { canvas, ...size };
}

const encode = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The photo could not be encoded."))), type, quality));

/**
 * WebP where the browser can write it (Safari cannot, and hands back a PNG
 * instead), JPEG otherwise; the quality steps down until it is near the target.
 */
async function compress(canvas: HTMLCanvasElement) {
  const webp = await encode(canvas, "image/webp", 0.82);
  const type = webp.type === "image/webp" ? "image/webp" : "image/jpeg";
  let quality = 0.82;
  let blob = type === "image/webp" ? webp : await encode(canvas, type, quality);
  while (blob.size > PHOTOS.targetBytes && quality > 0.45) {
    quality -= 0.08;
    blob = await encode(canvas, type, quality);
  }
  return blob;
}

export async function redrawPhoto(file: Blob): Promise<Redrawn> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const full = canvasFor(bitmap, PHOTOS.longSide);
    const small = canvasFor(bitmap, PHOTOS.thumbSide);
    const [image, thumb] = await Promise.all([compress(full.canvas), encode(small.canvas, "image/jpeg", 0.75)]);
    return { image, thumb, width: full.width, height: full.height };
  } finally {
    bitmap.close();
  }
}
