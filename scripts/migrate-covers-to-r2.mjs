// Mirror the game covers referenced by games.thumbnail_url / games.cover_url
// from Supabase Storage into the R2 bucket behind cdn.playbloo.net.
//
// Why this exists
// ---------------
// Supabase Storage serves the covers with `cache-control: private, no-cache`
// (the upload default — fix-storage-cache-control.mjs only fixed objects that
// existed when it ran), so every page view re-fetches every cover from the
// Supabase origin. RUM shows those covers as the LCP element at 3-7s. The R2
// copies are served via the cdn.playbloo.net custom domain with
// `cache-control: public, max-age=86400`, so both the Cloudflare edge and the
// browser can cache them.
//
// Database contract
// -----------------
// DB rows keep their Supabase URLs untouched. The rewrite happens at render
// time in src/lib/game-utils.ts (cdnCoverUrl): any
// `/storage/v1/object/public/game-media/covers/<path>` URL maps to
// `cdn.playbloo.net/covers/<path>` with the extension normalised to .webp
// (.png/.jpg/.jpeg sources are re-encoded here; webp sources pass through
// byte-for-byte when they are already small enough — animated webp covers
// pass through at ANY size, because a sharp re-encode reads only the first
// frame and would silently flatten GIF-derived animated covers). A Supabase
// cover URL that has never been mirrored by this script would 404 on the CDN
// (GameCover has no onError fallback), so new covers must either be pasted as
// cdn.playbloo.net URLs directly or mirrored by re-running this script.
//
// Usage
// -----
//   node scripts/migrate-covers-to-r2.mjs                       # mirror the whole inventory
//   node scripts/migrate-covers-to-r2.mjs --prefix covers/2026-11-29/   # only one batch folder
//   node scripts/migrate-covers-to-r2.mjs --dry-run             # report only
//   node scripts/migrate-covers-to-r2.mjs --limit 20            # small batch
//   node scripts/migrate-covers-to-r2.mjs --conc 8              # parallelism
//
// There is no LIST step (the S3 token cannot list cdn-assets), so "missing"
// means "not yet inventoried in the DB" — every matching key is re-PUT with
// identical content. Use --prefix after a batch import to touch only that
// batch instead of re-uploading the whole catalog.
//
// Uploads go through the Wrangler OAuth session (`npx wrangler r2 object put`)
// because the R2 S3 token in .env.local is bucket-scoped to playbloo-next-cache
// and cannot touch cdn-assets. Wrangler needs Node >= 22.12, so the script
// picks the newest matching Node from the local nvm installations. There is no
// LIST step (the S3 token cannot list cdn-assets either): uploads are plain
// idempotent PUTs, so re-running the script simply overwrites with identical
// content.

import { execFile as execFileCallback } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);

// Standalone runs don't go through the OpenNext CLI, which is what loads
// .env* files; parse the same files manually. Real environment variables
// keep precedence.
const envFromFile = {};
for (const file of [".env", ".env.local"]) {
  try {
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      const value = match[2].replace(/^["']|["']$/g, "");
      if (!(match[1] in envFromFile)) envFromFile[match[1]] = value;
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`Ignoring ${file}: ${error.message}`);
  }
}
const envValue = (name) => process.env[name] || envFromFile[name];

const SUPABASE_URL = (envValue("NEXT_PUBLIC_SUPABASE_URL") || "").replace(/\/$/, "");
const SUPABASE_KEY = envValue("SUPABASE_SERVICE_ROLE_KEY");
const BUCKET = "cdn-assets";
const CDN_BASE = "https://cdn.playbloo.net";

const STORAGE_MARKER = "/storage/v1/object/public/game-media/covers/";
const COVER_CACHE_CONTROL = "public, max-age=86400";
const MAX_WIDTH = 1200;
const PASS_THROUGH_BYTES = 60 * 1024; // already-small webp covers are kept byte-for-byte

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const limitIndex = args.indexOf("--limit");
const LIMIT = limitIndex >= 0 ? Number(args[limitIndex + 1]) : Infinity;
const concIndex = args.indexOf("--conc");
const CONCURRENCY = concIndex >= 0 ? Math.max(1, Number(args[concIndex + 1]) || 6) : 6;
const prefixIndex = args.indexOf("--prefix");
const PREFIX = prefixIndex >= 0 ? args[prefixIndex + 1] : "";

if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing (.env.local)");

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  throw new Error("sharp is not installed — run: npm i -D sharp");
}

// --- Wrangler runner: needs Node >= 22.12, pick the newest local nvm Node ---
const WRANGLER_ENTRY = new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url).pathname;
const MIN_NODE = [22, 12, 0];

function parseVersion(tag) {
  const match = tag.replace(/^v/, "").match(/^(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1).map(Number) : null;
}
function versionAtLeast(version, minimum) {
  if (!version) return false;
  for (let i = 0; i < 3; i += 1) {
    if (version[i] !== minimum[i]) return version[i] > minimum[i];
  }
  return true;
}

async function resolveRunnerNode() {
  const current = parseVersion(process.version);
  if (versionAtLeast(current, MIN_NODE)) return process.execPath;
  const nvmRoot = join(process.env.HOME || "", ".nvm/versions/node");
  const candidates = (await readdir(nvmRoot).catch(() => []))
    .map((tag) => ({ tag, version: parseVersion(tag) }))
    .filter((entry) => versionAtLeast(entry.version, MIN_NODE))
    .sort((a, b) => b.version[0] - a.version[0] || b.version[1] - a.version[1]);
  if (candidates.length) return join(nvmRoot, candidates[0].tag, "bin/node");
  throw new Error(
    `Wrangler needs Node >= ${MIN_NODE.join(".")} but this shell runs ${process.version}; install a newer Node via nvm or run the script with one.`,
  );
}

const runnerNode = await resolveRunnerNode();

async function putObject(key, filePath) {
  // `r2 object put` prints progress to stderr even on success, so judge by
  // exit code only (same pattern as the rclone runner in cleanup-r2-cache.mjs).
  await execFile(runnerNode, [
    WRANGLER_ENTRY, "r2", "object", "put", `${BUCKET}/${key}`,
    "--file", filePath,
    "--content-type", "image/webp",
    "--cache-control", COVER_CACHE_CONTROL,
    // wrangler defaults r2 object commands to the local Miniflare simulator;
    // without this flag every "Upload complete" silently lands on disk.
    "--remote",
  ], { timeout: 60000 }).catch((error) => {
    const stderr = String(error.stderr || error.message || "").split("\n").filter(Boolean).slice(-2).join(" | ");
    throw new Error(stderr || `wrangler put failed for ${key}`);
  });
}

// --- source inventory ---
async function fetchGames() {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/games?select=slug,thumbnail_url,cover_url&limit=1000&offset=${offset}`,
      { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
    );
    if (!response.ok) throw new Error(`Supabase games ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const page = await response.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

// `covers/2026-10-27/abattlacus.webp` → `covers/2026-10-27/abattlacus.webp`
// `covers/fiole-rage.png`           → `covers/fiole-rage.webp`
function coverKey(sourceUrl) {
  const index = sourceUrl.indexOf(STORAGE_MARKER);
  if (index === -1) return null;
  const rest = sourceUrl.slice(index + STORAGE_MARKER.length).split("?")[0].split("#")[0];
  if (!rest || rest.endsWith("/")) return null;
  return `covers/${rest.replace(/\.(png|jpe?g)$/i, ".webp")}`;
}

async function transform(sourceUrl) {
  const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`download ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const image = sharp(buffer, { failOn: "none" });
  const metadata = await image.metadata();
  const key = coverKey(sourceUrl);
  // Animated webp (GIF-derived covers) must pass through byte-for-byte at any
  // size: a sharp re-encode reads only the first frame and would silently
  // flatten the animation.
  const passthrough =
    (metadata.format === "webp" && (metadata.pages || 1) > 1) ||
    (metadata.format === "webp" &&
      (metadata.width || 0) <= MAX_WIDTH &&
      buffer.byteLength <= PASS_THROUGH_BYTES);
  if (passthrough) return { key, body: buffer, reencoded: false };
  const body = await image
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
  return { key, body, reencoded: true };
}

async function main() {
  console.log(`Fetching games inventory from Supabase...`);
  const games = await fetchGames();
  const sourceToKey = new Map();
  const keysSeen = new Set();
  const keyCollisions = new Map();
  let otherGameMedia = 0;
  for (const game of games) {
    for (const url of [game.thumbnail_url, game.cover_url]) {
      if (!url || !url.includes("/storage/v1/object/public/game-media/")) continue;
      if (!url.includes(STORAGE_MARKER)) { otherGameMedia += 1; continue; }
      const key = coverKey(url);
      if (!key) continue;
      if (sourceToKey.has(url)) continue;
      if (keysSeen.has(key)) {
        keyCollisions.set(key, url);
        continue;
      }
      keysSeen.add(key);
      sourceToKey.set(url, key);
    }
  }
  if (keyCollisions.size) {
    console.warn(`⚠ ${keyCollisions.size} basename collisions skipped (would overwrite another cover):`);
    for (const [key, url] of keyCollisions) console.warn(`  ${url} → ${key}`);
  }
  if (otherGameMedia) console.log(`${otherGameMedia} game-media references outside covers/ are inventoried but not migrated.`);

  console.log(`${games.length} game rows → ${sourceToKey.size} distinct cover URLs`);

  const pending = [...sourceToKey.entries()]
    .filter(([, key]) => !PREFIX || key.startsWith(PREFIX))
    .slice(0, LIMIT === Infinity ? Infinity : LIMIT);
  if (PREFIX && pending.length === 0) {
    console.log(`No covers match prefix "${PREFIX}" — nothing to do.`);
  }
  const uploaded = [], reencoded = [], failed = [];
  let uploadedBytes = 0;

  console.log(DRY_RUN ? `Dry run: would upload ${pending.length} covers.` : `Uploading ${pending.length} covers with concurrency ${CONCURRENCY} (wrangler, node ${runnerNode.split("/").slice(-2)[0]})...`);

  const workdir = join(tmpdir(), `cover-mirror-${Date.now()}`);
  if (!DRY_RUN && pending.length) await mkdir(workdir, { recursive: true });

  async function uploadOne(url, key, index) {
    const { body, reencoded: wasReencoded } = await transform(url);
    const file = join(workdir, `${index}-${key.replace(/\//g, "_")}`);
    await writeFile(file, body);
    try {
      await putObject(key, file);
    } finally {
      await rm(file, { force: true }).catch(() => {});
    }
    uploaded.push(key);
    if (wasReencoded) reencoded.push(key);
    uploadedBytes += body.byteLength;
  }

  async function worker(queue, index) {
    while (queue.length) {
      const [url, key] = queue.shift();
      if (DRY_RUN) { uploaded.push(key); continue; }
      try {
        await uploadOne(url, key, index);
      } catch (firstError) {
        try {
          // one retry — transient fetch/wrangler hiccups are common at this volume
          await uploadOne(url, key, index);
        } catch {
          failed.push({ url, key, error: String(firstError.message || firstError) });
        }
      }
      const done = uploaded.length + failed.length;
      if (done % 50 === 0) console.log(`  ${done}/${pending.length} processed (uploaded ${uploaded.length}, failed ${failed.length})`);
    }
  }

  if (pending.length) {
    const queue = [...pending];
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, (_, index) => worker(queue, index)));
  }
  await rm(workdir, { recursive: true, force: true }).catch(() => {});

  console.log(`\n=== Summary ===`);
  console.log(`source URLs: ${sourceToKey.size}, uploaded: ${uploaded.length} (${(uploadedBytes / 1024).toFixed(0)} KB), re-encoded: ${reencoded.length}, failed: ${failed.length}`);
  if (failed.length) {
    console.log(`FAILED items:`);
    for (const item of failed) console.log(`  ${item.url}\n    → ${item.key}: ${item.error}`);
  }
  if (!DRY_RUN && uploaded.length) {
    const sample = uploaded.slice(0, 3);
    console.log(`\nSpot-checking ${sample.length} objects via the public CDN (cache-buster query, since a previously-probed 404 can sit in the edge cache for hours)...`);
    for (const key of sample) {
      const response = await fetch(`${CDN_BASE}/${key}?spotcheck=${Date.now()}`, { method: "GET", signal: AbortSignal.timeout(20000) }).catch((error) => ({ error: String(error) }));
      const ok = response.status === 200;
      console.log(`  ${ok ? "✓" : "✗"} ${CDN_BASE}/${key} ${response.status || response.error} ${response.headers?.get?.("content-type") || ""} ${response.headers?.get?.("cache-control") || ""}`);
      if (!ok) process.exitCode = 1;
    }
  }
  if (failed.length) process.exitCode = 1;
}

await main();
