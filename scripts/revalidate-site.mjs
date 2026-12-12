// Tell the live site that the database changed underneath it.
//
// The itch import and submission review skills write games straight into
// Supabase. The public data caches hold their entries for a day, so a game
// added that way only reaches the homepage, the category pages and the sitemap
// once those entries are dropped. This script makes the one call that does it;
// run it as the last step of any direct write.
//
//   node scripts/revalidate-site.mjs --games slug-a,slug-b
//   node scripts/revalidate-site.mjs --guides topic-slug
//   node scripts/revalidate-site.mjs --tag public-recommendations --path /
//   node scripts/revalidate-site.mjs --games slug-a --now
//
// --games takes the slugs that were inserted, updated, published, unpublished
// or deleted; each one refreshes its game page and, once for the whole call,
// every catalogue-wide entry (homepage, categories, search, sitemap). The
// default "stale" mode lets the next visitor have the cached page while the
// site re-renders behind it; --now makes that next visitor wait for a fresh
// render instead. Use --now when a page must be right on the very next load.
// The mode applies to data only: a page named with --path is rendered again
// on its next visit either way.
//
// The request is signed with SUPABASE_SERVICE_ROLE_KEY from .env.local (the
// key the import scripts already use), or REVALIDATE_SECRET when that is set.

import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";

const DEFAULT_BASE_URL = "https://playbloo.net";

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

function parseArgs(argv) {
  const options = { games: [], guides: [], tags: [], paths: [], mode: "stale", baseUrl: DEFAULT_BASE_URL };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    const value = () => {
      const next = argv[++index];
      if (!next) throw new Error(`${argument} needs a value`);
      return next;
    };
    if (argument === "--games") options.games.push(...value().split(",").filter(Boolean));
    else if (argument === "--guides") options.guides.push(...value().split(",").filter(Boolean));
    else if (argument === "--tag") options.tags.push(value());
    else if (argument === "--path") options.paths.push(value());
    else if (argument === "--now") options.mode = "now";
    else if (argument === "--base-url") options.baseUrl = value().replace(/\/$/, "");
    else throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exit(2);
}
if (!options.games.length && !options.guides.length && !options.tags.length && !options.paths.length) {
  console.error("Nothing to revalidate. Pass --games, --guides, --tag or --path (see the header of scripts/revalidate-site.mjs).");
  process.exit(2);
}

const secret = envValue("REVALIDATE_SECRET") || envValue("SUPABASE_SERVICE_ROLE_KEY");
if (!secret) {
  console.error("SUPABASE_SERVICE_ROLE_KEY (or REVALIDATE_SECRET) is missing from .env.local; cannot sign the request.");
  process.exit(1);
}

const timestamp = String(Date.now());
const signature = createHmac("sha256", secret).update(`playbloo-revalidate-v1.${timestamp}`).digest("hex");
const { games, guides, tags, paths, mode } = options;

let response;
try {
  response = await fetch(`${options.baseUrl}/api/admin/revalidate`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-playbloo-timestamp": timestamp,
      "x-playbloo-signature": signature,
    },
    body: JSON.stringify({ games, guides, tags, paths, mode }),
    signal: AbortSignal.timeout(30_000),
  });
} catch (error) {
  console.error(`Could not reach ${options.baseUrl}: ${error.message}`);
  process.exit(1);
}

const text = await response.text();
if (!response.ok) {
  console.error(`Revalidation failed (${response.status}): ${text.slice(0, 300)}`);
  process.exit(1);
}
const { revalidated } = JSON.parse(text);
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
// The mode applies to the tags alone: a page named here is rendered again on
// its next visit whichever mode was asked for.
const tagItems = revalidated.tags.map((tag) => `tag ${tag}`);
if (tagItems.length) tagItems[tagItems.length - 1] += ` (${mode})`;
const items = [
  revalidated.games.length && plural(revalidated.games.length, "game"),
  revalidated.guides.length && plural(revalidated.guides.length, "guide"),
  ...tagItems,
  revalidated.paths.length && `${plural(revalidated.paths.length, "page")} (rendered again on the next visit)`,
].filter(Boolean);
console.log(`Revalidated: ${items.join(", ")}`);
