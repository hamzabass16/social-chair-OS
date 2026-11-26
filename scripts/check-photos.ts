/**
 * Photos: the size a redraw aims for, reading a picture's format and size from
 * its header, finding and stripping the metadata a phone writes (GPS included),
 * what the server refuses, the three-photo limit, and the storage warning.
 * The browser's redraw itself is exercised by the smoke test, in a real browser.
 *
 *   npm run check:photos
 */
import { canAddPhoto, fitWithin, hasMetadata, imageInfo, photoProblem, PHOTOS, stripMetadata } from "../lib/photo-bytes";
import { formatBytes, FREE_DATABASE_BYTES, storageStanding } from "../lib/storage";

let failed = 0;
let checks = 0;
function is(actual: unknown, expected: unknown, what: string) {
  checks++;
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  failed++;
  console.error(`FAIL ${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const bytes = (...parts: (number[] | string | Uint8Array)[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : [...part])));
const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const le24 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
const segment = (marker: number, payload: Uint8Array) => bytes([0xff, marker], u16(payload.length + 2), payload);

// An EXIF block with GPS in it, as a phone writes one: the payload is the TIFF data after "Exif\0\0".
const exif = bytes("Exif", [0, 0], "MM", [0, 42], [0, 0, 0, 8], "GPS 40.7128N 74.0060W");
const jfif = bytes("JFIF", [0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const sof = (width: number, height: number) => bytes([8], u16(height), u16(width), [3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const jpeg = (width: number, height: number, withExif: boolean) =>
  bytes([0xff, 0xd8], segment(0xe0, jfif), withExif ? segment(0xe1, exif) : [], segment(0xc0, sof(width, height)), [0xff, 0xda, 0, 2], [1, 2, 3, 4], [0xff, 0xd9]);

/* ── The redraw's size ───────────────────────────────────────────────────── */
is(fitWithin(4032, 3024, PHOTOS.longSide), { width: 1280, height: 960 }, "a landscape phone photo: the long side to 1,280");
is(fitWithin(3024, 4032, PHOTOS.longSide), { width: 960, height: 1280 }, "a portrait one, the same");
is(fitWithin(800, 600, PHOTOS.longSide), { width: 800, height: 600 }, "a small one is never enlarged");
is(fitWithin(4032, 3024, PHOTOS.thumbSide), { width: 240, height: 180 }, "the thumbnail's long side is 240");

/* ── Reading the header ──────────────────────────────────────────────────── */
is(imageInfo(jpeg(1280, 960, false)), { mime: "image/jpeg", height: 960, width: 1280 }, "a JPEG's format and size");
// Five bytes of payload, and the pad byte RIFF adds to an odd-length chunk.
const vp8l = bytes("VP8L", le32(5), [0x2f], le32((959 << 14) | 1279), [0]);
const webpSimple = bytes("RIFF", le32(4 + vp8l.length), "WEBP", vp8l);
is(imageInfo(webpSimple), { mime: "image/webp", width: 1280, height: 960 }, "a WebP's format and size");
is(imageInfo(bytes("GIF89a", [0, 0, 0, 0])), null, "anything else is not a photo the app keeps");

/* ── Location data: found, and stripped ──────────────────────────────────── */
const withGps = jpeg(1280, 960, true);
is(hasMetadata(withGps), true, "a JPEG with an EXIF block (where GPS lives) is found");
const stripped = stripMetadata(withGps);
is(hasMetadata(stripped), false, "stripped: no EXIF block left");
is(new TextDecoder().decode(stripped).includes("GPS"), false, "and none of its bytes");
is(imageInfo(stripped), imageInfo(withGps), "the picture itself is untouched");
is(stripped.length, withGps.length - (exif.length + 4), "only the EXIF segment is gone");
is(stripMetadata(jpeg(10, 10, false)), jpeg(10, 10, false), "a JPEG without one comes back as it was");
is(hasMetadata(bytes([0xff, 0xd8], segment(0xed, bytes("Photoshop 3.0")), segment(0xc0, sof(10, 10)), [0xff, 0xd9])), true, "IPTC (Photoshop's block) counts too");

const exifChunk = bytes("EXIF", le32(exif.length), exif);
const vp8x = bytes("VP8X", le32(10), [0x08, 0, 0, 0], le24(1279), le24(959));
const webpBody = bytes("WEBP", vp8x, vp8l, exifChunk);
const webpWithGps = bytes("RIFF", le32(webpBody.length), webpBody);
is(hasMetadata(webpWithGps), true, "a WebP with an EXIF chunk is found");
const webpStripped = stripMetadata(webpWithGps);
is(hasMetadata(webpStripped), false, "stripped: no EXIF chunk left");
is(webpStripped[20] & 0x08, 0, "and its EXIF flag cleared");
is(webpStripped[4] | (webpStripped[5] << 8) | (webpStripped[6] << 16), webpStripped.length - 8, "the RIFF size still adds up");
is(imageInfo(webpStripped), { mime: "image/webp", width: 1280, height: 960 }, "the picture itself is untouched");

/* ── What the server refuses ─────────────────────────────────────────────── */
const thumb = jpeg(240, 180, false);
is(photoProblem(jpeg(1280, 960, false), thumb), null, "a redrawn photo and its thumbnail are kept");
is(photoProblem(webpSimple, thumb), null, "a WebP too");
is(photoProblem(jpeg(4032, 3024, false), thumb) !== null, true, "a photo that was never redrawn is refused");
is(photoProblem(jpeg(1280, 960, false), webpSimple) !== null, true, "a thumbnail that is not a JPEG is refused");
is(photoProblem(bytes("GIF89a"), thumb) !== null, true, "a file that is not a photo is refused");
is(photoProblem(bytes(jpeg(1280, 960, false), new Uint8Array(PHOTOS.maxImageBytes)), thumb) !== null, true, "one too large to keep is refused");

/* ── Three photos an item ────────────────────────────────────────────────── */
is([0, 1, 2, 3].map(canAddPhoto), [true, true, true, false], "a first, second and third photo; never a fourth");

/* ── Storage ─────────────────────────────────────────────────────────────── */
is(storageStanding(FREE_DATABASE_BYTES * 0.3).level, "ok", "30% full: nothing said");
is(storageStanding(FREE_DATABASE_BYTES * 0.6).level, "warn", "60%: warned, well before the ceiling");
is(storageStanding(FREE_DATABASE_BYTES * 0.9).level, "full", "90%: said plainly");
is([formatBytes(240_000), formatBytes(12.4 * 1024 * 1024), formatBytes(512 * 1024 * 1024)], ["234 KB", "12.4 MB", "512 MB"], "sizes in the units a chair reads");

if (failed > 0) {
  console.error(`\n${failed} of ${checks} photo checks failed.`);
  process.exit(1);
}
console.log(`check:photos: all passed (${checks} assertions)`);
