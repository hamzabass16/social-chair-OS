/*
 * Photos of what the house owns: the limits, and the checks the server makes
 * on every upload. Pure, over bytes, so the browser's redraw, the upload
 * action and `npm run check:photos` share them.
 *
 * The browser redraws every photo before it leaves the phone, which drops the
 * EXIF block a camera writes — GPS included, which would give away the
 * house's address. The server does not trust that: it strips any EXIF, XMP or
 * IPTC block left (a browser may add its own small one) before storing.
 */

export const PHOTOS = {
  /** Per item. */
  maxPerItem: 3,
  /** The long side of the stored image, in pixels. */
  longSide: 1280,
  /** The long side of the thumbnail used in lists, pull lists and the report. */
  thumbSide: 240,
  /** What the redraw aims for. */
  targetBytes: 200_000,
  /** What the server accepts: the target with room for a busy picture. */
  maxImageBytes: 450_000,
  maxThumbBytes: 60_000,
} as const;

export const canAddPhoto = (count: number) => count < PHOTOS.maxPerItem;

/** Where a photo is served: full size, or the small JPEG thumbnail. */
export const photoUrl = (id: string, size: "full" | "thumb" = "full") => `/api/photos/${id}${size === "thumb" ? "?size=thumb" : ""}`;

/** The size a picture is drawn at so its long side is at most `max`; never enlarged. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const u16be = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u16le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
const u24le = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
const u32le = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isWebp = (b: Uint8Array) => b.length > 16 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP";

/** A JPEG's segments before the image data: marker and payload. */
function* jpegSegments(b: Uint8Array) {
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1];
    if (marker === 0xd9 || marker === 0xda) return; // end, or start of scan: no more headers
    const length = u16be(b, at + 2);
    yield { marker, start: at + 4, length: length - 2 };
    at += 2 + length;
  }
}

/** A WebP's RIFF chunks: id and payload. */
function* webpChunks(b: Uint8Array) {
  let at = 12;
  while (at + 8 <= b.length) {
    const id = ascii(b, at, 4);
    const size = u32le(b, at + 4);
    yield { id, start: at + 8, size };
    at += 8 + size + (size % 2);
  }
}

/** The format and size of a JPEG or WebP, read from its header; null for anything else. */
export function imageInfo(b: Uint8Array): { mime: "image/jpeg" | "image/webp"; width: number; height: number } | null {
  if (isJpeg(b)) {
    for (const segment of jpegSegments(b)) {
      // SOF0–SOF15, less DHT (C4), JPG (C8) and DAC (CC): the frame header holds the size.
      if (segment.marker >= 0xc0 && segment.marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(segment.marker)) {
        return { mime: "image/jpeg", height: u16be(b, segment.start + 1), width: u16be(b, segment.start + 3) };
      }
    }
    return null;
  }
  if (isWebp(b)) {
    for (const chunk of webpChunks(b)) {
      if (chunk.id === "VP8X") return { mime: "image/webp", width: u24le(b, chunk.start + 4) + 1, height: u24le(b, chunk.start + 7) + 1 };
      if (chunk.id === "VP8 ") return { mime: "image/webp", width: u16le(b, chunk.start + 6) & 0x3fff, height: u16le(b, chunk.start + 8) & 0x3fff };
      if (chunk.id === "VP8L") {
        const bits = u32le(b, chunk.start + 1);
        return { mime: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
  }
  return null;
}

/**
 * Whether the file still carries metadata a camera writes: EXIF (where GPS
 * lives), XMP, or Photoshop's IPTC block. A redrawn picture has none.
 */
export function hasMetadata(b: Uint8Array): boolean {
  if (isJpeg(b)) {
    for (const segment of jpegSegments(b)) {
      if (segment.marker === 0xe1) return true; // APP1: Exif or XMP
      if (segment.marker === 0xed) return true; // APP13: Photoshop, IPTC
    }
    return false;
  }
  if (isWebp(b)) {
    for (const chunk of webpChunks(b)) if (chunk.id === "EXIF" || chunk.id === "XMP ") return true;
    return false;
  }
  return true; // not a picture this app writes: treat as unsafe
}

/** Why an uploaded pair is refused, in the chair's words; null when it is fine. */
export function photoProblem(image: Uint8Array, thumb: Uint8Array): string | null {
  const info = imageInfo(image);
  const small = imageInfo(thumb);
  if (!info || !small) return "That file is not a photo the app can keep. Take or choose it again.";
  if (small.mime !== "image/jpeg") return "The thumbnail must be a JPEG.";
  if (Math.max(info.width, info.height) > PHOTOS.longSide || Math.max(small.width, small.height) > PHOTOS.thumbSide) return "The photo is larger than the app keeps. Take or choose it again.";
  if (image.length > PHOTOS.maxImageBytes || thumb.length > PHOTOS.maxThumbBytes) return "The photo is too large to keep. Take or choose it again.";
  return null;
}

/**
 * The same picture without its metadata blocks: a JPEG's APP1 (EXIF, XMP) and
 * APP13 (IPTC) segments, a WebP's EXIF and XMP chunks with their flags. The
 * pixels are untouched. Anything else comes back as it was.
 */
export function stripMetadata(b: Uint8Array): Uint8Array {
  if (isJpeg(b)) {
    const keep: Uint8Array[] = [b.subarray(0, 2)];
    let at = 2;
    for (const segment of jpegSegments(b)) {
      const end = segment.start + segment.length;
      if (segment.marker !== 0xe1 && segment.marker !== 0xed) keep.push(b.subarray(at, end));
      at = end;
    }
    keep.push(b.subarray(at));
    return concat(keep);
  }
  if (isWebp(b)) {
    const keep: Uint8Array[] = [];
    for (const chunk of webpChunks(b)) {
      if (chunk.id === "EXIF" || chunk.id === "XMP ") continue;
      const whole = b.slice(chunk.start - 8, chunk.start + chunk.size + (chunk.size % 2));
      if (chunk.id === "VP8X") whole[8] &= ~0x0c; // the EXIF and XMP flags
      keep.push(whole);
    }
    const body = concat(keep);
    const out = new Uint8Array(12 + body.length);
    out.set(b.subarray(0, 12));
    out.set(body, 12);
    const size = out.length - 8;
    out[4] = size & 0xff;
    out[5] = (size >> 8) & 0xff;
    out[6] = (size >> 16) & 0xff;
    out[7] = (size >>> 24) & 0xff;
    return out;
  }
  return b;
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
