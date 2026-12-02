// Build the Fortnite Infinite topic covers from the fan-site key art (the
// fortniteinfinite.net editorial artwork the content was sourced from),
// cropped to the site's 1600x900 WebP cover spec. These are editorial/key
// art, not PlayBloo originals; the guide's cover `credit` field attributes
// them. New filenames (…-cover.webp) are used on purpose: the R2 CDN serves
// covers with a 24h cache, so overwriting an existing object name would keep
// showing the old image; a fresh name is immediate.
//
// Usage: node scripts/gen-fortnite-infinite-covers.mjs
// Then mirror to R2 (scripts/migrate-guides-images-to-r2.mjs) and regenerate
// search thumbs (npm run guide:thumbs).

import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const OUT = new URL("../public/images/guides/", import.meta.url).pathname;
await mkdir(OUT, { recursive: true });

const BASE = "https://img.fortniteinfinite.net/s_5l2m0n3y230g0w/";
const W = 1600;
const H = 900;

// out file -> source art (matches each page's subject as closely as the
// available art allows).
const PAGES = [
  { out: "fortnite-infinite-cover.webp", src: "hero-giant-wall.9a3a2d1a41.jpg" },          // hub — Giant Wall / Barrier Bay key art
  { out: "fortnite-infinite-map-cover.webp", src: "hero-giant-wall.9a3a2d1a41.jpg" },       // map — the continent/wall landscape
  { out: "fortnite-infinite-codes-cover.webp", src: "portal-anomaly-hero.4e6a81a45d.jpg" },  // codes — portal anomaly
  { out: "fortnite-infinite-skins-cover.webp", src: "winterfest-2026-lodge.e5a895bac0.webp" }, // skins — cosmetics / winterfest lodge
  { out: "fortnite-infinite-weapons-cover.webp", src: "out-of-time-rift.f717d829eb.jpg" },   // weapons — action/rift art
  { out: "fortnite-infinite-update-cover.webp", src: "infinite-system-requirements.39ba92c6da.webp" }, // update — download/requirements
];

async function fetchBuf(url) {
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(45000) });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

for (const page of PAGES) {
  const input = await fetchBuf(BASE + page.src);
  const buf = await sharp(input)
    .resize({ width: W, height: H, fit: "cover", position: "centre" })
    .webp({ quality: 82 })
    .toBuffer();
  await writeFile(join(OUT, page.out), buf);
  console.log(`wrote ${page.out} (${(buf.length / 1024).toFixed(0)} KB) from ${page.src}`);
}
