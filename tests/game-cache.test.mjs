import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/game-cache.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function load(result = { data: null, error: null }) {
  const paths = [], tags = [], exports = {};
  const query = { select() { return this; }, eq() { return this; }, maybeSingle: async () => result };
  vm.runInNewContext(compiled, { exports, require(name) {
    if (name === "next/cache") return {
      revalidatePath: (...args) => paths.push(args), revalidateTag: (...args) => tags.push(args),
    };
    if (name === "@/lib/supabase/admin") return { createAdminClient: () => ({ from: () => query }) };
    throw new Error(`Unexpected import: ${name}`);
  } });
  return { ...exports, paths, tags };
}
const tagNames = (app) => app.tags.map(([tag]) => tag).sort();
const pathNames = (app) => app.paths.map(([path]) => path);
const EXISTENCE_TAGS = ["public-category-catalog", "public-game-aliases", "public-game-slugs", "public-search-options"];

const game = (slug = "example") => ({ slug, is_published: true,
  categories: [{ categories: { slug: "puzzle" } }], tags: [{ tags: { slug: "logic" } }],
  series: [{ series: { slug: "example-series" } }],
});
/** The same game with two walkthroughs, which live on routes of their own. */
const withLevels = (levels = [{ slug: "level-1" }, { slug: "level-2" }]) => ({ ...game(), levels });

test("editing content invalidates the affected taxonomy paths and the shared listings, not the existence lookups", () => {
  const app = load();
  app.revalidateGameChange(game(), game());
  assert.deepEqual(app.paths.filter(([path]) => path.startsWith("/game/")), [["/game/example"]]);
  for (const path of ["/category/puzzle", "/tag/logic", "/series/example-series", "/sitemap.xml"]) {
    assert.ok(app.paths.some(([value]) => value === path));
  }
  assert.ok(app.paths.every(([path]) => !path.includes("[slug]")));
  // Cards show the title and cover, so every listing refreshes on any edit;
  // which games exist has not changed, so those lookups are left alone.
  assert.deepEqual(tagNames(app), ["category:puzzle", "public-recommendations", "sitemap-games", "tag:logic"]);
});

test("moving a game invalidates old and new taxonomy memberships and both slug subtrees", () => {
  const app = load();
  const after = { ...game("renamed"), categories: [{ categories: [{ slug: "arcade" }] }], tags: [], series: [] };
  app.revalidateGameChange(game(), after);
  for (const path of ["/game/example", "/game/renamed", "/category/puzzle", "/category/arcade", "/tag/logic", "/series/example-series"]) {
    assert.ok(app.paths.some(([value]) => value === path), path);
  }
  for (const tag of ["public-category-catalog", "public-recommendations", "public-search-options"]) {
    assert.ok(app.tags.some(([value, profile]) => value === tag && profile.expire === 0));
  }
});

test("publish, unpublish and delete invalidate sitemap, shared catalog and dependent walkthroughs", () => {
  for (const [before, after] of [[null, game()], [game(), { ...game(), is_published: false }], [game(), null]]) {
    const app = load();
    app.revalidateGameChange(before, after);
    assert.ok(app.paths.some(([path, type]) => path === "/game/example" && type === undefined));
    assert.ok(app.paths.some(([path]) => path === "/sitemap.xml"));
    assert.ok(app.tags.some(([tag]) => tag === "public-recommendations"));
    // The sitemap reads its own cached game list, keyed by this tag.
    assert.ok(app.tags.some(([tag]) => tag === "sitemap-games"));
    assert.deepEqual(tagNames(app).filter((tag) => EXISTENCE_TAGS.includes(tag)), EXISTENCE_TAGS);
  }
});

test("the game page is invalidated by its own pathname, the tag Next 16 stores on it", () => {
  // Next 16 derives a page's implicit tags from the route pattern plus the
  // concrete pathname. A "/layout" suffix on a concrete path only matches
  // routes nested under a layout at that exact path, which a [slug] page is
  // not, so the old call invalidated nothing.
  const app = load();
  app.revalidateGameChange(game(), game());
  assert.deepEqual(app.paths.filter(([path]) => path === "/game/example"), [["/game/example"]]);
});

test("walkthrough pages follow their game, one path per level", () => {
  const app = load();
  app.revalidateGameChange(withLevels(), withLevels());
  for (const path of ["/game/example/level", "/game/example/level/level-1", "/game/example/level/level-2"]) {
    assert.ok(pathNames(app).includes(path), path);
  }
  assert.ok(pathNames(app).every((path) => !path.startsWith("/game/[slug]")));
});

test("a game without walkthroughs touches no walkthrough page", () => {
  const app = load();
  app.revalidateGameChange(game(), game());
  assert.ok(pathNames(app).every((path) => !path.includes("/level")));
});

test("a long level list is invalidated through the route pattern rather than path by path", () => {
  const many = Array.from({ length: 31 }, (_, index) => ({ slug: `level-${index + 1}` }));
  const app = load();
  app.revalidateGameChange(withLevels(many), null);
  for (const pattern of ["/game/[slug]/level", "/game/[slug]/level/[levelSlug]"]) {
    assert.ok(app.paths.some(([path, type]) => path === pattern && type === "page"), pattern);
  }
  assert.ok(pathNames(app).every((path) => !path.includes("level-31")));
});

test("a removed game's walkthroughs are invalidated from the snapshot taken before the delete", () => {
  const app = load();
  app.revalidateGameChange(withLevels(), null);
  assert.ok(pathNames(app).includes("/game/example/level/level-1"));
});

test("revalidateCatalogChange drops every catalogue-wide entry at once", () => {
  const app = load();
  app.revalidateCatalogChange();
  assert.deepEqual(tagNames(app), ["public-category-catalog", "public-game-aliases", "public-game-slugs", "public-recommendations", "public-search-options", "sitemap-games"]);
  assert.ok(app.tags.every(([, profile]) => profile.expire === 0));
  assert.deepEqual(pathNames(app), ["/", "/search", "/category", "/series", "/sitemap.xml"]);
});

test("revalidateCatalogChange can leave the current page up while the next one renders", () => {
  const app = load();
  app.revalidateCatalogChange("stale");
  assert.ok(app.tags.every(([, profile]) => profile === "max"));
});

test("failed dependency reads do not masquerade as missing games", async () => {
  const app = load({ data: null, error: { message: "database unavailable" } });
  await assert.rejects(app.getGameCacheSnapshot("id"), /database unavailable/);
  assert.equal(app.paths.length, 0);
  assert.equal(await load().getGameCacheSnapshot("missing"), null);
});
