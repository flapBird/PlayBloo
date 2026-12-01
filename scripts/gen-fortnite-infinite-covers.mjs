// Generate on-brand placeholder WebP covers for the fortnite-infinite guide
// topic. These are NOT real screenshots — they are solid-color placeholders
// with the page name, so the pages render (the schema requires a cover) while
// the real artwork is sourced. Each file is clearly captioned "Placeholder".
//
// Usage: node scripts/gen-fortnite-infinite-covers.mjs
// Then mirror to R2 with scripts/migrate-guides-images-to-r2.mjs (byte pass).

import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OUT = new URL("../public/images/guides/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });

// Fortnite-ish palette per page so the cards are visually distinct.
const PAGES = [
  { file: "fortnite-infinite.webp", label: "Fortnite Infinite", sub: "Chapter 6 · Overview", bg: "#1b2a4a", accent: "#4fc3ff" },
  { file: "fortnite-infinite-codes.webp", label: "Daily Puzzle Codes", sub: "Verification status", bg: "#2a1b4a", accent: "#c58bff" },
  { file: "fortnite-infinite-map.webp", label: "Map and POIs", sub: "New locations", bg: "#0f3a2e", accent: "#4fffb0" },
  { file: "fortnite-infinite-skins.webp", label: "Skins and Battle Pass", sub: "New cosmetics", bg: "#4a1b2a", accent: "#ff8bb0" },
  { file: "fortnite-infinite-weapons.webp", label: "Weapons", sub: "New guns and gear", bg: "#3a2e0f", accent: "#ffd24f" },
  { file: "fortnite-infinite-update.webp", label: "Update and Downtime", sub: "Patch schedule", bg: "#1b1b1b", accent: "#ff6b6b" },
];

const W = 1600;
const H = 900;

for (const page of PAGES) {
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${page.bg}"/>
      <stop offset="1" stop-color="#0a0a0a"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <circle cx="1320" cy="180" r="120" fill="${page.accent}" opacity="0.18"/>
  <rect x="120" y="300" width="360" height="14" rx="7" fill="${page.accent}" opacity="0.9"/>
  <text x="120" y="470" font-family="Arial, Helvetica, sans-serif" font-size="120" font-weight="700" fill="#ffffff">${page.label}</text>
  <text x="120" y="560" font-family="Arial, Helvetica, sans-serif" font-size="56" font-weight="400" fill="${page.accent}">${page.sub}</text>
  <text x="120" y="820" font-family="Arial, Helvetica, sans-serif" font-size="34" fill="#ffffff" opacity="0.55">PLACEHOLDER — replace with official artwork</text>
</svg>`;
  const buf = await sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
  await writeFile(join(OUT, page.file), buf);
  console.log(`wrote ${page.file} (${(buf.length / 1024).toFixed(0)} KB)`);
}
