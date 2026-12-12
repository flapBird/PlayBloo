import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const tagNames = (app) => app.tags.map(([tag]) => tag).sort();
const pathNames = (app) => app.paths.map(([path]) => path);
const snapshot = (slug, gameSlugs = []) => ({ slug, gameSlugs });
/** Values produced inside the test sandbox have a foreign Object.prototype. */
const plain = (value) => JSON.parse(JSON.stringify(value));

/**
 * Load a cache helper with Next's cache functions recorded. `result` is what
 * the dependency read answers; `error` is what it fails with.
 */
async function load(path, { result = { data: null, error: null }, error = null } = {}) {
  const paths = [], tags = [], exports = {};
  const query = {
    select() { return this; }, eq() { return this; },
    maybeSingle: async () => { if (error) throw error; return result; },
  };
  vm.runInNewContext(await compile(path), { exports, console, require(name) {
    if (name === "server-only") return {};
    if (name === "next/cache") return {
      revalidatePath: (...args) => paths.push(args), revalidateTag: (...args) => tags.push(args),
    };
    if (name === "@/lib/supabase/admin") return { createAdminClient: () => ({ from: () => query }) };
    throw new Error(`Unexpected import: ${name}`);
  } });
  return { ...exports, paths, tags };
}

async function compile(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}

const taxonomy = (options) => load("../src/lib/taxonomy-cache.ts", options);
const levels = (options) => load("../src/lib/level-cache.ts", options);

test("a tag rename reaches the old and new tag page and every game that lists the tag", async () => {
  const app = await taxonomy();
  app.revalidateTagChange(snapshot("old-name", ["game-a", "game-b"]), snapshot("new-name", ["game-a", "game-b"]));
  assert.deepEqual(tagNames(app), ["public-recommendations", "public-tag-rows", "tag:new-name", "tag:old-name"]);
  assert.deepEqual(pathNames(app), ["/tag/old-name", "/tag/new-name", "/game/game-a", "/game/game-b"]);
  assert.ok(app.tags.every(([, profile]) => profile.expire === 0));
});

test("deleting a tag reaches the pages of the games that had it, read before the delete", async () => {
  const app = await taxonomy();
  app.revalidateTagChange(snapshot("logic", ["game-a"]), null);
  assert.ok(pathNames(app).includes("/tag/logic"));
  assert.ok(pathNames(app).includes("/game/game-a"));
  assert.ok(!pathNames(app).includes("/game/[slug]"));
});

test("unknown members fall back to the route pattern instead of leaving game pages stale", async () => {
  const app = await taxonomy();
  app.revalidateTagChange(null, null);
  assert.ok(app.paths.some(([path, type]) => path === "/game/[slug]" && type === "page"));
  const series = await taxonomy();
  series.revalidateSeriesChange(null, null);
  assert.ok(series.paths.some(([path, type]) => path === "/game/[slug]" && type === "page"));
});

test("a new tag or series has no members yet and touches no game page", async () => {
  const app = await taxonomy();
  app.revalidateTagChange(null, snapshot("fresh"));
  app.revalidateSeriesChange(null, snapshot("fresh-series"));
  assert.ok(pathNames(app).every((path) => !path.startsWith("/game/")));
  assert.ok(pathNames(app).includes("/tag/fresh"));
  assert.ok(pathNames(app).includes("/series/fresh-series"));
});

test("a series write reaches the series index, its own page, the sitemap and its games", async () => {
  const app = await taxonomy();
  app.revalidateSeriesChange(snapshot("classics", ["game-a"]), snapshot("classics", ["game-a", "game-b"]));
  assert.deepEqual(pathNames(app), ["/series", "/sitemap.xml", "/series/classics", "/game/game-a", "/game/game-b"]);
  assert.deepEqual(tagNames(app), ["public-recommendations"]);
});

test("a series with many games is invalidated through the route pattern", async () => {
  const app = await taxonomy();
  const members = Array.from({ length: 201 }, (_, index) => `game-${index}`);
  app.revalidateSeriesChange(snapshot("big", members), snapshot("big", members));
  assert.deepEqual(app.paths.filter(([path]) => path.startsWith("/game/")), [["/game/[slug]", "page"]]);
});

test("a series membership change reaches the game whether it was added or removed", async () => {
  const app = await taxonomy();
  // The two shapes /api/admin/series/games builds around its write.
  app.revalidateSeriesChange(snapshot("classics", ["game-a"]), snapshot("classics", ["game-a", "game-b"]));
  app.revalidateSeriesChange(snapshot("classics", ["game-a", "game-b"]), snapshot("classics", ["game-a"]));
  assert.equal(app.paths.filter(([path]) => path === "/game/game-b").length, 2);
  assert.equal(app.paths.filter(([path]) => path === "/series/classics").length, 2);
});

test("snapshots list the member games and survive a failed read", async () => {
  const ok = await taxonomy({ result: { data: {
    slug: "logic", game_tags: [{ games: { slug: "game-a" } }, { games: [{ slug: "game-b" }] }, { games: null }],
  }, error: null } });
  assert.deepEqual(plain(await ok.getTagCacheSnapshot("id")), { slug: "logic", gameSlugs: ["game-a", "game-b"] });

  const missing = await taxonomy();
  assert.equal(await missing.getTagCacheSnapshot("id"), null);

  const failing = await taxonomy({ result: { data: null, error: { message: "database unavailable" } } });
  await assert.rejects(failing.getSeriesCacheSnapshot("id"), /database unavailable/);
});

test("a walkthrough write reaches the level, its index, its game page and the sitemap", async () => {
  const app = await levels();
  app.revalidateLevelChange({ slug: "level-1", gameSlug: "example" }, { slug: "level-1", gameSlug: "example" });
  assert.deepEqual(pathNames(app), [
    "/sitemap.xml", "/game/example", "/game/example/level", "/game/example/level/level-1",
  ]);
  assert.deepEqual(tagNames(app), ["sitemap-levels"]);
});

test("moving a walkthrough invalidates the page at its old and its new address", async () => {
  const app = await levels();
  app.revalidateLevelChange({ slug: "level-1", gameSlug: "example" }, { slug: "level-one", gameSlug: "other" });
  for (const path of ["/game/example/level/level-1", "/game/other/level/level-one", "/game/other", "/game/other/level"]) {
    assert.ok(pathNames(app).includes(path), path);
  }
});

test("a deleted walkthrough's page is dropped so the URL stops answering", async () => {
  const app = await levels();
  app.revalidateLevelChange({ slug: "level-1", gameSlug: "example" }, null);
  assert.ok(pathNames(app).includes("/game/example/level/level-1"));
});

test("level snapshots read the owning game's slug and reject failed reads", async () => {
  const ok = await levels({ result: { data: { slug: "level-1", games: [{ slug: "example" }] }, error: null } });
  assert.deepEqual(plain(await ok.getLevelCacheSnapshot("id")), { slug: "level-1", gameSlug: "example" });

  const orphan = await levels({ result: { data: { slug: "level-1", games: null }, error: null } });
  assert.equal(await orphan.getLevelCacheSnapshot("id"), null);

  const failing = await levels({ result: { data: null, error: { message: "timeout" } } });
  await assert.rejects(failing.getLevelCacheSnapshot("id"), /timeout/);
});
