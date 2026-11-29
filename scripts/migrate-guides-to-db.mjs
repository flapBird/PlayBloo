// One-time migration: import the guide topics from src/lib/guides/*.ts into
// the guide_topics / guide_articles tables (00014_guides.sql) so the admin
// panel becomes the single source of truth and new guides stop requiring a
// deploy.
//
// Fidelity contract
// -----------------
// Every content field is copied verbatim — including the TEXT dates
// (published_at / updated_at / verified_at), which drive the sitemap
// <lastmod> values. Re-running the script upserts by slug (and fully
// replaces each topic's articles), so it is safe to re-run after edits.
// The TS files keep working until the read layer is switched over; the
// switch is a separate deploy.
//
// Running
// -------
//   node --experimental-strip-types scripts/migrate-guides-to-db.mjs --dry-run
//   node --experimental-strip-types scripts/migrate-guides-to-db.mjs
//
// Node must be >= 22.6 for native TypeScript stripping (type-only imports in
// the guide files are erased; the two cross-file value imports are rewritten
// to explicit .ts extensions in a temp copy). With nvm:
//   ~/.nvm/versions/node/v24.19.0/bin/node scripts/migrate-guides-to-db.mjs

import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFile = promisify(execFileCallback);

const envFromFile = {};
for (const file of [".env", ".env.local"]) {
  try {
    const text = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match) continue;
      if (!(match[1] in envFromFile)) envFromFile[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`Ignoring ${file}: ${error.message}`);
  }
}
const envValue = (name) => process.env[name] || envFromFile[name];

const SUPABASE_URL = (envValue("NEXT_PUBLIC_SUPABASE_URL") || "").replace(/\/$/, "");
const SUPABASE_KEY = envValue("SUPABASE_SERVICE_ROLE_KEY");
if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing (.env.local)");

const GUIDES_DIR = new URL("../src/lib/guides/", import.meta.url).pathname;
const ARGS = process.argv.slice(2);
const DRY_RUN = ARGS.includes("--dry-run");

function parseVersion(tag) {
  const match = tag.replace(/^v/, "").match(/^(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1).map(Number) : null;
}
function versionAtLeast(version, minimum) {
  if (!version) return false;
  for (let i = 0; i < 3; i += 1) if (version[i] !== minimum[i]) return version[i] > minimum[i];
  return true;
}
if (!versionAtLeast(parseVersion(process.version), [22, 6, 0])) {
  console.warn(`Note: node ${process.version} may lack TypeScript stripping; use node >= 22.6 if imports fail.`);
}

// The editorial listing order lives in the pre-migration index.ts registry
// (git HEAD, since the read layer no longer keeps one) — preserve it as
// guide_topics.sort_order. The registry references export identifiers
// (voxSeas, gta6, …), which map to files via each file's `export const NAME`.
async function registryOrder() {
  const repoRoot = new URL("../", import.meta.url).pathname;
  const { stdout } = await execFile("git", ["show", "HEAD:src/lib/guides/index.ts"], { cwd: repoRoot, timeout: 15000 });
  const line = stdout.split("\n").find((row) => row.includes("const topics: GuideTopic[]"));
  if (!line) throw new Error("Could not find the topics registry line in git HEAD's index.ts");
  const identifiers = (line.match(/\[([^\]]+)\]/)?.[1] || "").split(",").map((item) => item.trim()).filter(Boolean);

  const exportToSlug = new Map();
  for (const file of (await readdir(GUIDES_DIR)).filter((name) => name.endsWith(".ts") && name !== "index.ts" && name !== "types.ts")) {
    const text = await readFile(join(GUIDES_DIR, file), "utf8");
    const exportName = text.match(/export const (\w+)\s*:\s*GuideTopic\b/)?.[1];
    const slug = text.match(/^\s*slug:\s*"([a-z0-9-]+)"/m)?.[1];
    if (exportName && slug) exportToSlug.set(exportName, slug);
  }
  const order = identifiers.map((identifier, index) => ({ slug: exportToSlug.get(identifier), sortOrder: index }));
  const missing = order.filter((entry) => !entry.slug).map((entry, index) => identifiers[index]);
  if (missing.length) throw new Error(`Registry identifiers have no matching topic file: ${missing.join(", ")}`);
  return order;
}

// Map topic slug → source file by reading each file's `slug:` literal.
async function buildFileMap() {
  const map = new Map();
  for (const file of (await readdir(GUIDES_DIR)).filter((name) => name.endsWith(".ts") && name !== "index.ts" && name !== "types.ts")) {
    const text = await readFile(join(GUIDES_DIR, file), "utf8");
    const slug = text.match(/^\s*slug:\s*"([a-z0-9-]+)"/m)?.[1];
    if (slug) map.set(slug, file);
  }
  return map;
}

// Node's type stripping erases `import type` (extensionless is fine), but the
// cross-file value imports (enshrouded → early-game build, mw4 → dmz) need
// explicit .ts extensions. Copy the content files to a temp dir with those
// rewrites, then import through normal ESM.
async function loadTopics(order) {
  const fileBySlug = await buildFileMap();
  const workdir = await mkdtemp(join(tmpdir(), "guides-migrate-"));
  const skip = new Set(["index.ts", "db.ts"]); // index/db read through @/ aliases and are not content
  for (const file of (await readdir(GUIDES_DIR)).filter((name) => name.endsWith(".ts") && !skip.has(name))) {
    let text = await readFile(join(GUIDES_DIR, file), "utf8");
    if (text.includes("@/")) throw new Error(`${file} imports via the @/ alias — unsupported by the migration loader`);
    text = text.replace(/from "(\.[^"]+)"/g, (whole, spec) => (spec.endsWith(".ts") ? whole : `from "${spec}.ts"`));
    await writeFile(join(workdir, file), text);
  }
  const loaded = [];
  for (const { slug, sortOrder } of order) {
    const file = fileBySlug.get(slug);
    if (!file) throw new Error(`No source file found for topic slug "${slug}"`);
    const mod = await import(join(workdir, file));
    const exported = Object.values(mod).find((value) => value && typeof value === "object" && value.slug === slug);
    if (!exported) throw new Error(`Module ${file} does not export the topic "${slug}"`);
    loaded.push({ topic: exported, sortOrder });
  }
  await rm(workdir, { recursive: true, force: true });
  return loaded;
}

// camelCase content fields → snake_case columns; everything else verbatim.
const ARTICLE_COLUMNS = (article) => ({
  slug: article.slug,
  title: article.title,
  short_title: article.shortTitle,
  description: article.description,
  cover: article.cover ?? null,
  category: article.category,
  status: article.status,
  published_at: article.publishedAt,
  updated_at: article.updatedAt,
  sections: article.sections ?? [],
  related_slugs: article.relatedSlugs ?? [],
});

const TOPIC_COLUMNS = (topic, sortOrder) => ({
  slug: topic.slug,
  name: topic.name,
  official_name: topic.officialName ?? "",
  title: topic.title,
  description: topic.description,
  status: topic.status,
  kind: topic.kind ?? null,
  hero_fact: topic.heroFact ?? null,
  quick_answers: topic.quickAnswers ?? [],
  platforms: topic.platforms ?? [],
  release_date: topic.releaseDate ?? "",
  release_kind: topic.releaseKind ?? null,
  release_status: topic.releaseStatus ?? "upcoming",
  publisher: topic.publisher ?? "",
  cover: topic.cover,
  trailer: topic.trailer ?? null,
  published_at: topic.publishedAt ?? "",
  updated_at: topic.updatedAt ?? "",
  verified_at: topic.verifiedAt ?? "",
  sources: topic.sources ?? [],
  sections: topic.sections ?? [],
  sort_order: sortOrder,
});

async function rest(method, path, body) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=representation" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json().catch(() => null);
}

async function main() {
  await buildFileMap();
  const order = await registryOrder();
  console.log(`Registry order: ${order.length} topics`);
  const loaded = await loadTopics(order);
  const totalArticles = loaded.reduce((sum, entry) => sum + (entry.topic.articles?.length || 0), 0);
  console.log(`Loaded ${loaded.length} topics / ${totalArticles} articles from TypeScript source`);

  const rows = loaded.map(({ topic, sortOrder }) => ({
    columns: TOPIC_COLUMNS(topic, sortOrder),
    articles: (topic.articles ?? []).map(ARTICLE_COLUMNS),
  }));
  if (DRY_RUN) {
    console.log("Dry run — would upsert:");
    for (const { columns, articles } of rows) console.log(`  ${columns.slug} (${columns.status}, ${articles.length} articles, updated_at=${columns.updated_at})`);
    return;
  }

  const slugToId = new Map();
  const existing = await rest("GET", "guide_topics?select=id,slug");
  for (const row of existing || []) slugToId.set(row.slug, row.id);

  let articleCount = 0;
  for (const { columns, articles } of rows) {
    const result = await rest("POST", "guide_topics", columns);
    const row = Array.isArray(result) ? result[0] : result;
    if (!row?.id) throw new Error(`Upsert for topic "${columns.slug}" returned no id`);
    slugToId.set(columns.slug, row.id);
    await rest("DELETE", `guide_articles?topic_id=eq.${row.id}`);
    if (articles.length) {
      const payload = articles.map((article, index) => ({ ...article, topic_id: row.id, sort_order: index }));
      await rest("POST", "guide_articles", payload);
      articleCount += articles.length;
    }
  }

  // Verification: read back and compare against the source rows.
  console.log(`\n=== Summary ===`);
  console.log(`topics upserted: ${rows.length}, articles inserted: ${articleCount}`);
  const back = await rest("GET", "guide_topics?select=slug,status,published_at,updated_at,verified_at&order=sort_order.asc");
  const byslug = new Map((back || []).map((row) => [row.slug, row]));
  let dateMismatches = 0;
  for (const { columns } of rows) {
    const row = byslug.get(columns.slug);
    if (!row) { console.log(`  ✗ missing topic ${columns.slug}`); dateMismatches += 1; continue; }
    for (const field of ["status", "published_at", "updated_at", "verified_at"]) {
      if (String(row[field]) !== String(columns[field])) {
        console.log(`  ✗ ${columns.slug}.${field}: db=${row[field]} source=${columns[field]}`);
        dateMismatches += 1;
      }
    }
  }
  console.log(dateMismatches === 0 ? "✓ all topics verified: status + SEO dates match the TS source verbatim" : `✗ ${dateMismatches} mismatches`);
  if (dateMismatches) process.exitCode = 1;
}

await main();
