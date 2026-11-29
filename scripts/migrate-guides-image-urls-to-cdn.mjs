// One-time flip: rewrite the guide image references stored in Supabase from
// the local /images/guides/... paths to the R2 CDN URLs
// (https://cdn.playbloo.net/guides/...) that scripts/
// migrate-guides-images-to-r2.mjs mirrors. Touches guide_topics.cover.src,
// guide_topics.sections[].{image,puzzle}.image.src and the same fields in
// guide_articles. Idempotent: rows already carrying CDN URLs pass through.
//
// Cache discipline: run BEFORE deploying the DB-driven guides code (while
// production still serves the compiled TS content, so nothing caches these
// rows yet). If it ever needs to run after that deploy, admin API writes
// would normally revalidate — a direct bulk write here does not, so follow
// it with revalidations or a deployment (fresh buildId namespace).
//
//   node scripts/migrate-guides-image-urls-to-cdn.mjs

import { readFile } from "node:fs/promises";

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

const LOCAL_PREFIX = "/images/guides/";
const CDN_PREFIX = "https://cdn.playbloo.net/guides/";

const mapSrc = (src) => (typeof src === "string" && src.startsWith(LOCAL_PREFIX) ? `${CDN_PREFIX}${src.slice(LOCAL_PREFIX.length)}` : src);

function mapCover(cover) {
  if (!cover?.src) return cover;
  return { ...cover, src: mapSrc(cover.src) };
}

function mapSections(sections) {
  return (sections || []).map((section) => {
    const image = section.image?.src ? { ...section.image, src: mapSrc(section.image.src) } : section.image;
    const puzzle = section.puzzle?.image?.src ? { ...section.puzzle, image: { ...section.puzzle.image, src: mapSrc(section.puzzle.image.src) } } : section.puzzle;
    if (image === section.image && puzzle === section.puzzle) return section;
    return { ...section, ...(section.image ? { image } : {}), ...(section.puzzle ? { puzzle } : {}) };
  });
}

const countLocal = (sections) => (sections || []).reduce(
  (n, s) => n + Number(Boolean(s.image?.src?.startsWith(LOCAL_PREFIX))) + Number(Boolean(s.puzzle?.image?.src?.startsWith(LOCAL_PREFIX))),
  0,
);

async function rest(method, path, body) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${method} ${path} → ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json().catch(() => null);
}

async function main() {
  const [topics, articles] = await Promise.all([
    rest("GET", "guide_topics?select=id,slug,cover,sections"),
    rest("GET", "guide_articles?select=id,slug,cover,sections"),
  ]);
  if (!Array.isArray(topics) || !Array.isArray(articles)) throw new Error("Could not read guide rows");

  let topicUpdates = 0, articleUpdates = 0, localBefore = 0;
  for (const topic of topics) {
    localBefore += Number(Boolean(topic.cover?.src?.startsWith(LOCAL_PREFIX))) + countLocal(topic.sections);
    const cover = mapCover(topic.cover);
    const sections = mapSections(topic.sections);
    if (cover !== topic.cover || sections !== topic.sections) {
      await rest("PATCH", `guide_topics?id=eq.${topic.id}`, { cover, sections });
      topicUpdates += 1;
    }
  }
  for (const article of articles) {
    localBefore += Number(Boolean(article.cover?.src?.startsWith(LOCAL_PREFIX))) + countLocal(article.sections);
    const cover = mapCover(article.cover);
    const sections = mapSections(article.sections);
    if (cover !== article.cover || sections !== article.sections) {
      await rest("PATCH", `guide_articles?id=eq.${article.id}`, { cover, sections });
      articleUpdates += 1;
    }
  }
  console.log(`patched: ${topicUpdates} topics, ${articleUpdates} articles (local-path references found before: ${localBefore})`);

  // Verification: no local prefix survives anywhere in the two tables.
  const [reTopics, reArticles] = await Promise.all([
    rest("GET", "guide_topics?select=id,slug,cover,sections"),
    rest("GET", "guide_articles?select=id,slug,cover,sections"),
  ]);
  let remaining = 0;
  for (const row of [...reTopics, ...reArticles]) {
    remaining += Number(Boolean(row.cover?.src?.startsWith(LOCAL_PREFIX))) + countLocal(row.sections);
    for (const section of row.sections || []) {
      if (typeof JSON.stringify(section) === "string" && JSON.stringify(section).includes(LOCAL_PREFIX)) remaining += 1;
    }
  }
  const cdnRefs = [...reTopics, ...reArticles].reduce((n, row) => n + Number(Boolean(row.cover?.src?.startsWith("https://cdn.playbloo.net/guides/"))), 0);
  console.log(`re-read check: remaining local paths: ${remaining}, CDN cover refs: ${cdnRefs}`);
  if (remaining > 0) { console.error("✗ local paths remain — inspect the rows above"); process.exitCode = 1; }
}

await main();
