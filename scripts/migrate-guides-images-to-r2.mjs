// Mirror the guide images from public/images/guides/ into the R2 bucket
// behind cdn.playbloo.net, under the guides/ prefix (sibling of covers/ and
// games/). The render layer (src/lib/guides/db.ts) rewrites
// `/images/guides/<path>` to `cdn.playbloo.net/guides/<path>`, so every file
// in the local folder must exist in the bucket or guides render broken
// images. DB rows keep their local paths — the rewrite is render-time and
// reversible; new guides can also paste cdn.playbloo.net URLs directly.
//
// Files upload byte-for-byte (they are already pre-compressed WebP per the
// image pipeline convention) with `cache-control: public, max-age=86400`.
// Re-running the script overwrites with identical content.
//
// Uploads go through the Wrangler OAuth session (the R2 S3 token is
// bucket-scoped to playbloo-next-cache), exactly like
// scripts/migrate-covers-to-r2.mjs — see that script for the Node >= 22.12
// resolution details.
//
// Usage
// -----
//   node scripts/migrate-guides-images-to-r2.mjs --dry-run
//   node scripts/migrate-guides-images-to-r2.mjs

import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);

const SOURCE_DIR = new URL("../public/images/guides/", import.meta.url).pathname;
const BUCKET = "cdn-assets";
const CDN_BASE = "https://cdn.playbloo.net";
const CACHE_CONTROL = "public, max-age=86400";

const DRY_RUN = process.argv.includes("--dry-run");

const WRANGLER_ENTRY = new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url).pathname;
const MIN_NODE = [22, 12, 0];

function parseVersion(tag) {
  const match = tag.replace(/^v/, "").match(/^(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1).map(Number) : null;
}
function versionAtLeast(version, minimum) {
  if (!version) return false;
  for (let i = 0; i < 3; i += 1) if (version[i] !== minimum[i]) return version[i] > minimum[i];
  return true;
}
async function resolveRunnerNode() {
  if (versionAtLeast(parseVersion(process.version), MIN_NODE)) return process.execPath;
  const nvmRoot = join(process.env.HOME || "", ".nvm/versions/node");
  const candidates = (await readdir(nvmRoot).catch(() => []))
    .map((tag) => ({ tag, version: parseVersion(tag) }))
    .filter((entry) => versionAtLeast(entry.version, MIN_NODE))
    .sort((a, b) => b.version[0] - a.version[0] || b.version[1] - a.version[1]);
  if (candidates.length) return join(nvmRoot, candidates[0].tag, "bin/node");
  throw new Error(`Wrangler needs Node >= ${MIN_NODE.join(".")}; run the script with a newer Node.`);
}

const runnerNode = await resolveRunnerNode();

async function putObject(key, filePath) {
  await execFile(runnerNode, [
    WRANGLER_ENTRY, "r2", "object", "put", `${BUCKET}/${key}`,
    "--file", filePath,
    "--content-type", "image/webp",
    "--cache-control", CACHE_CONTROL,
    // wrangler defaults r2 object commands to the local Miniflare simulator.
    "--remote",
  ], { timeout: 60000 }).catch((error) => {
    const stderr = String(error.stderr || error.message || "").split("\n").filter(Boolean).slice(-2).join(" | ");
    throw new Error(stderr || `wrangler put failed for ${key}`);
  });
}

async function collectFiles(dir, prefix = "") {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(...await collectFiles(join(dir, entry.name), `${prefix}${entry.name}/`));
    else if (entry.name.endsWith(".webp")) files.push(`${prefix}${entry.name}`);
  }
  return files;
}

async function main() {
  const files = await collectFiles(SOURCE_DIR);
  console.log(`${files.length} guide images (covers + thumbs) found in public/images/guides/`);

  const workdir = await mkdtemp(join(tmpdir(), "guides-images-mirror-"));
  const uploaded = [], failed = [];
  let bytes = 0;

  async function uploadOne(file) {
    const key = `guides/${file}`;
    if (DRY_RUN) { uploaded.push(key); return; }
    const source = join(SOURCE_DIR, file);
    const staged = join(workdir, file.replace(/\//g, "_"));
    await writeFile(staged, await readFile(source));
    try {
      await putObject(key, staged);
      uploaded.push(key);
      bytes += (await readFile(source)).byteLength;
    } finally {
      await rm(staged, { force: true }).catch(() => {});
    }
  }

  async function worker(queue) {
    while (queue.length) {
      const file = queue.shift();
      try {
        await uploadOne(file);
      } catch (firstError) {
        try {
          await uploadOne(file); // one retry per object
        } catch {
          failed.push({ file, error: String(firstError.message || firstError) });
        }
      }
      const done = uploaded.length + failed.length;
      if (done % 40 === 0) console.log(`  ${done}/${files.length} processed (uploaded ${uploaded.length}, failed ${failed.length})`);
    }
  }

  if (DRY_RUN) {
    console.log(`Dry run — would upload ${files.length} objects to ${BUCKET}/guides/`);
    for (const file of files.slice(0, 10)) console.log(`  guides/${file}`);
    if (files.length > 10) console.log(`  … and ${files.length - 10} more`);
  } else {
    console.log(`Uploading ${files.length} objects with concurrency 6 (wrangler, node ${runnerNode.split("/").slice(-2)[0]})...`);
    const queue = [...files];
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, () => worker(queue)));
    await rm(workdir, { recursive: true, force: true }).catch(() => {});

    console.log(`\n=== Summary ===`);
    console.log(`uploaded: ${uploaded.length} (${(bytes / 1024).toFixed(0)} KB), failed: ${failed.length}`);
    for (const item of failed) console.log(`  ✗ ${item.file}: ${item.error}`);
    if (failed.length) process.exitCode = 1;

    // Spot-check through the public CDN (cache-buster: a previously-probed
    // 404 can sit in the edge cache for hours).
    for (const file of files.slice(0, 3)) {
      const response = await fetch(`${CDN_BASE}/guides/${file}?spotcheck=${Date.now()}`, { signal: AbortSignal.timeout(20000) }).catch((error) => ({ error: String(error) }));
      const ok = response.status === 200;
      console.log(`  ${ok ? "✓" : "✗"} ${CDN_BASE}/guides/${file} ${response.status || response.error} ${response.headers?.get?.("content-type") || ""}`);
      if (!ok) process.exitCode = 1;
    }
  }
}

await main();
