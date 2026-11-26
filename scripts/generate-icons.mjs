/**
 * Renders the app icons from a drawn mark: three rules of a run sheet, the
 * timeline every event runs on. Paths, not text, so no font is needed.
 * A chapter that wants its letters swaps `glyphs` for its own paths.
 * Run with: node scripts/generate-icons.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const BG = "#16181C";
const INK = "#F2F0EA";
const ACCENT = "#1E5B3E";

/** The mark, drawn in a 336 × 120 box. */
function glyphs(stroke) {
  const common = `fill="none" stroke="${INK}" stroke-width="${stroke}" stroke-linecap="square"`;
  return `
    <path d="M 0,8 L 336,8" ${common} />
    <path d="M 0,60 L 240,60" ${common} />
    <path d="M 0,112 L 290,112" ${common} />`;
}

function icon({ size, scale = 1, background = BG }) {
  // Mark is 336 wide × 120 tall in its own units.
  const markWidth = 336;
  const markHeight = 120;
  const targetWidth = size * 0.62 * scale;
  const k = targetWidth / markWidth;
  const x = (size - markWidth * k) / 2;
  const y = (size - markHeight * k) / 2 - size * 0.03;
  const ruleWidth = targetWidth * 0.42;

  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${background}" />
  <g transform="translate(${x},${y}) scale(${k})">${glyphs(10)}</g>
  <rect x="${(size - ruleWidth) / 2}" y="${y + markHeight * k + size * 0.07}" width="${ruleWidth}" height="${Math.max(2, size * 0.016)}" fill="${ACCENT}" />
</svg>`);
}

const targets = [
  { path: "public/icons/icon-192.png", size: 192 },
  { path: "public/icons/icon-512.png", size: 512 },
  { path: "public/icons/icon-maskable-512.png", size: 512, scale: 0.72 },
  { path: "app/icon.png", size: 256 },
  { path: "app/apple-icon.png", size: 180 },
];

await mkdir("public/icons", { recursive: true });

for (const target of targets) {
  const png = await sharp(icon(target)).png().toBuffer();
  await writeFile(target.path, png);
  console.log(`wrote ${target.path} (${target.size}px)`);
}

// favicon.ico: an ICO container holding one 32px PNG, which every browser reads.
const favicon = await sharp(icon({ size: 32 })).png().toBuffer();
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(favicon.length, 14);
header.writeUInt32LE(22, 18);
await writeFile("app/favicon.ico", Buffer.concat([header, favicon]));
console.log("wrote app/favicon.ico (32px)");
