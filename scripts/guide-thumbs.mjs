// Regenerate the 88x64 search-suggestion thumbnails for guide covers.
// Covers now live in Supabase (guide_topics / guide_articles) and their
// public URLs point at the R2 CDN (cdn.playbloo.net/guides/...), so this
// script reads the DB, downloads each cover, resizes it with sharp and
// uploads the result to cdn-assets at guides/thumbs/<name>.webp — the path
// src/lib/guides/index.ts (guideThumb) serves to the header search UI.
//
// Covers that are neither remote nor present under public/images/guides/ are
// skipped with a warning (the search UI falls back to an icon for them).
// Re-running regenerates everything (a few dozen small images — cheap).
//
//   npm run guide:thumbs

import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

const execFile = promisify(execFileCallback);

const envFromFile = {};
for (const file of [".env", ".env.local"]) {
  try {
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !(match[1] in envFromFile)) envFromFile[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`Ignoring ${file}: ${error.message}`);
  }
}
const envValue = (name) => process.env[name] || envFromFile[name];
const SUPABASE_URL = (envValue("NEXT_PUBLIC_SUPABASE_URL") || "").replace(/\/$/, "");
const SUPABASE_KEY = envValue("SUPABASE_SERVICE_ROLE_KEY");
if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing (.env.local)");

const BUCKET = "cdn-assets";
const THUMBS_CDN = "https://cdn.playbloo.net/guides/thumbs/";
const LOCAL_GUIDES_DIR = new URL("../public/images/guides/", import.meta.url).pathname;
const WRANGLER_ENTRY = new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url).pathname;

const restGet = async (path) => {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`Supabase ${path} → ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
};

function versionAtLeast(tag, minimum) {
  const version = (tag || "").replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < minimum.length; i += 1) {
    if ((version[i] || 0) !== minimum[i]) return (version[i] || 0) > minimum[i];
  }
  return true;
}

async function resolveRunnerNode() {
  if (versionAtLeast(process.versions.node, [22, 12, 0])) return process.execPath;
  const nvmRoot = join(process.env.HOME || "", ".nvm/versions/node");
  const candidates = (await readdir(nvmRoot).catch(() => []))
    .filter((tag) => versionAtLeast(tag, [22, 12, 0]))
    .sort((a, b) => Number(b.replace(/^v/, "")) - Number(a.replace(/^v/, "")));
  if (candidates.length) return join(nvmRoot, candidates[0], "bin/node");
  throw new Error("Wrangler needs Node >= 22.12; run the script with a newer Node.");
}

async function putObject(key, filePath, runnerNode) {
  await execFile(runnerNode, [
    WRANGLER_ENTRY, "r2", "object", "put", `${BUCKET}/${key}`,
    "--file", filePath,
    "--content-type", "image/webp",
    "--cache-control", "public, max-age=86400",
    "--remote",
  ], { timeout: 60000 }).catch((error) => {
    throw new Error(String(error.stderr || error.message || "").split("\n").filter(Boolean).slice(-2).join(" | ") || `wrangler put failed for ${key}`);
  });
}

const topics = await restGet("guide_topics?select=id,slug,status,cover");
const articles = await restGet("guide_articles?select=topic_id,slug,status,cover");
const topicSlugById = new Map(topics.map((row) => [row.id, row.slug]));

// One thumb per distinct cover file (topic covers + article covers of
// published topics; drafts/previews keep their fallback icon).
const covers = new Map(); // thumb name (no ext) → downloadable source
for (const row of [...topics, ...articles]) {
  const src = row.cover?.src;
  if (!src) continue;
  if (row.status === "draft") continue;
  const parentTopic = topics.find((topic) => topic.id === (row.topic_id || row.id));
  if (!parentTopic || parentTopic.status !== "published") continue;
  if (src.startsWith("https://cdn.playbloo.net/guides/")) {
    const file = src.slice("https://cdn.playbloo.net/guides/".length);
    if (file.includes("/")) continue; // thumbs themselves are never sources
    covers.set(file.replace(/\.[^.]+$/, ""), src);
  } else if (src.startsWith("/images/guides/")) {
    const file = src.slice("/images/guides/".length);
    if (file.includes("/")) continue;
    covers.set(file.replace(/\.[^.]+$/, ""), join(LOCAL_GUIDES_DIR, file));
  }
}

if (!covers.size) throw new Error("No covers found in the guides tables");
console.log(`${covers.size} distinct covers found in the guides tables`);
const runnerNode = await resolveRunnerNode();
const workdir = await mkdtemp(join(tmpdir(), "guide-thumbs-"));

let created = 0;
const failed = [];
for (const [name, source] of [...covers.entries()].sort()) {
  try {
    const bytes = source.startsWith("http")
      ? Buffer.from(await (await fetch(source, { signal: AbortSignal.timeout(30000) })).arrayBuffer())
      : await readFile(source);
    const output = join(workdir, `${name}.webp`);
    await sharp(bytes).resize(88, 64, { fit: "cover", position: sharp.strategy.attention }).webp({ quality: 70 }).toFile(output);
    await putObject(`guides/thumbs/${name}.webp`, output, runnerNode);
    created += 1;
  } catch (error) {
    failed.push(`${name}: ${error.message || error}`);
  }
}
await rm(workdir, { recursive: true, force: true }).catch(() => {});

console.log(`guide thumbs: ${created} uploaded to ${THUMBS_CDN}, ${failed.length} failed`);
for (const item of failed) console.log(`  ✗ ${item}`);
if (failed.length) process.exitCode = 1;
