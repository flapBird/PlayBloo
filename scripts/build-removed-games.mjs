// Build src/lib/removed-game-slugs.json: the game URLs that answer 410 Gone.
//
// A deleted game's row is gone from Supabase, so its URL would 404 forever
// while search engines keep retrying it. A 410 says the removal is final, and
// the proxy can return it without rendering a page. As of 2026-12-12 the
// removed games made up 98% of the game URLs requested and not found.
//
// The list is the union of
//   src/lib/removed-game-slugs.json                   the list itself: it was
//                                                     validated when written, and
//                                                     the backups may be pruned
//   reports/deleted-games-backup-<date>/games.json   the catalogue clean-ups
//   scripts/removed-games.extra.json                 every other removal
// minus every slug that still has a row in `games`, published or not: a game
// that was restored, or is merely unpublished, must never answer 410.
//
//   node scripts/build-removed-games.mjs                  rebuild and write the list
//   node scripts/build-removed-games.mjs --add slug[,slug]
//                                                         record removals made outside the clean-ups, then rebuild
//   node scripts/build-removed-games.mjs --soft           keep the current list when the database cannot be read
//   node scripts/build-removed-games.mjs --check          exit 1 when the list is out of date
//
// `npm run build:cloudflare` runs the --soft form first, so every deploy
// re-checks the list against the database. To bring a removed game back,
// restore its row and run the plain form (or deploy): both drop its slug.

import { readFile, readdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

/** Tests point these at a temporary directory; a build uses the repository paths. */
const override = (name, fallback) => (process.env[name] ? pathToFileURL(process.env[name]) : fallback);
const OUTPUT_URL = override("REMOVED_GAMES_OUTPUT", new URL("../src/lib/removed-game-slugs.json", import.meta.url));
const EXTRA_URL = override("REMOVED_GAMES_EXTRA", new URL("./removed-games.extra.json", import.meta.url));
const REPORTS_URL = override("REMOVED_GAMES_REPORTS_DIR", new URL("../reports/", import.meta.url));
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PAGE_SIZE = 1000;

const args = process.argv.slice(2);
const soft = args.includes("--soft");
const check = args.includes("--check");
const addIndex = args.indexOf("--add");
const add = addIndex === -1 ? [] : (args[addIndex + 1] || "").split(",").map((slug) => slug.trim()).filter(Boolean);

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

const readJson = async (url) => JSON.parse(await readFile(url, "utf8"));

/** Every slug the database still holds, published or not. Throws when the read is incomplete. */
async function readExistingSlugs() {
  const baseUrl = (envValue("NEXT_PUBLIC_SUPABASE_URL") || "").replace(/\/$/, "");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!baseUrl || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing (.env.local)");
  const slugs = new Set();
  let total = Infinity;
  for (let offset = 0; offset < total; offset += PAGE_SIZE) {
    const response = await fetch(`${baseUrl}/rest/v1/games?select=slug&order=id`, {
      headers: { apikey: key, authorization: `Bearer ${key}`, range: `${offset}-${offset + PAGE_SIZE - 1}`, prefer: "count=exact" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Could not read games (${response.status}): ${(await response.text()).slice(0, 200)}`);
    const rows = await response.json();
    for (const row of rows) slugs.add(row.slug);
    const range = /^(\d+)-(\d+)\/(\d+|\*)$/.exec(response.headers.get("content-range") || "");
    // Without the total the list could be cut short, and a game missing from
    // a short list is exactly the one that must not be reported as removed.
    if (!range) throw new Error("Could not read games: the response carried no total");
    if (range[3] === "*") {
      if (rows.length === 0) break;
      continue;
    }
    total = Number(range[3]);
    if (rows.length < PAGE_SIZE) break;
  }
  return slugs;
}

// --- sources ---------------------------------------------------------------

const extra = await readJson(EXTRA_URL);
const extraSlugs = new Set(extra.slugs);
for (const slug of add) {
  if (!SLUG_PATTERN.test(slug)) {
    console.error(`Not a canonical slug, not added: ${slug}`);
    process.exit(1);
  }
  extraSlugs.add(slug);
}

const candidates = new Map();
for (const slug of await readJson(OUTPUT_URL).catch(() => [])) candidates.set(slug, "list");
for (const slug of extraSlugs) candidates.set(slug, "extra");
// A pruned reports directory is a smaller list, not a failed build.
const reports = await readdir(REPORTS_URL, { withFileTypes: true }).catch(() => []);
for (const entry of reports) {
  if (!entry.isDirectory() || !entry.name.startsWith("deleted-games-backup-")) continue;
  const backup = await readJson(new URL(`${entry.name}/games.json`, REPORTS_URL));
  for (const game of backup.games || []) {
    if (!candidates.has(game.slug)) candidates.set(game.slug, entry.name);
  }
}

const malformed = [...candidates.keys()].filter((slug) => !SLUG_PATTERN.test(slug));
for (const slug of malformed) {
  console.warn(`Skipping ${slug}: not a canonical slug, so no URL can address it.`);
  candidates.delete(slug);
}

// --- validation ------------------------------------------------------------

let existing;
try {
  existing = await readExistingSlugs();
} catch (error) {
  if (!soft) {
    console.error(error.message);
    process.exit(1);
  }
  // The build must not depend on the database being reachable: the committed
  // list was validated when it was written, so it is safe to keep.
  console.warn(`Removed-game list not re-checked (${error.message}); keeping the committed list.`);
  process.exit(0);
}

const stillThere = [...candidates.keys()].filter((slug) => existing.has(slug));
for (const slug of stillThere) candidates.delete(slug);
const slugs = [...candidates.keys()].sort();

if (add.length) {
  const added = add.filter((slug) => !existing.has(slug));
  const kept = [...new Set([...extra.slugs, ...added])].sort();
  await writeFile(EXTRA_URL, `${JSON.stringify({ ...extra, slugs: kept }, null, 2)}\n`);
  console.log(`${added.length} slug(s) recorded in scripts/removed-games.extra.json.`);
}

// --- output ----------------------------------------------------------------

const content = `${JSON.stringify(slugs, null, 1)}\n`;
const current = await readFile(OUTPUT_URL, "utf8").catch(() => "");

if (check) {
  if (current !== content) {
    console.error("src/lib/removed-game-slugs.json is out of date: run node scripts/build-removed-games.mjs");
    process.exit(1);
  }
  console.log(`Removed-game list is up to date (${slugs.length} slugs).`);
  process.exit(0);
}

if (current === content) {
  console.log(`Removed-game list unchanged: ${slugs.length} slugs.`);
} else {
  await writeFile(OUTPUT_URL, content);
  console.log(
    `Removed-game list written: ${slugs.length} slugs` +
    ` (${stillThere.length} left out because the game exists: ${stillThere.join(", ") || "none"}).`,
  );
}
