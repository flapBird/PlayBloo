import assert from "node:assert/strict";
import { test } from "node:test";
import { entryTagsFor, pagePathFromCacheKey, readEntryTags, recordEntryTags } from "../../src/worker/edge-cache-slot.ts";

/** The header Next.js stores on a page entry, as a Worker receives it from R2. */
const stored = (tags) => ({ type: "app", meta: { headers: { "x-next-cache-tags": tags.join(",") } } });
/** The shape Next.js hands to the cache when it writes a page it just rendered. */
const rendered = (tags) => ({ kind: "APP_PAGE", headers: { "x-next-cache-tags": tags.join(",") } });

test("a route-scoped cache key reduces to the page path", () => {
  assert.equal(pagePathFromCacheKey("/route-cache/APP_PAGE/33df713e753d7b50e1150220ad926564ae975c786a322a48f75bc9eda82798a5/$/game/007"), "/game/007");
  assert.equal(pagePathFromCacheKey("/route-cache/APP_PAGE/fa1989b1/$/guides/"), "/guides");
  // Next.js caches the root page under "/index"; the request for it is "/".
  assert.equal(pagePathFromCacheKey("/route-cache/APP_PAGE/c6377dd9/$/index"), "/");
  assert.equal(pagePathFromCacheKey("/route-cache/APP_PAGE/fa1989b1/$/"), "/");
  // Keys that are already a plain path pass through.
  assert.equal(pagePathFromCacheKey("/game/example"), "/game/example");
  assert.equal(pagePathFromCacheKey("/"), "/");
});

test("tags are read from a stored page and from a freshly rendered one", () => {
  assert.deepEqual(readEntryTags(stored(["_N_T_/layout", "guides-content"])), ["_N_T_/layout", "guides-content"]);
  assert.deepEqual(readEntryTags(rendered(["_N_T_/game/example", "public-recommendations"])), ["_N_T_/game/example", "public-recommendations"]);
  // Data-cache (fetch) and image entries carry no page tags.
  assert.deepEqual(readEntryTags({ kind: "FETCH", data: { tags: ["public-recommendations"] } }), []);
  assert.deepEqual(readEntryTags(null), []);
  assert.deepEqual(readEntryTags({ type: "app", meta: { headers: {} } }), []);
});

test("the Worker entry finds a page's tags by request path", () => {
  recordEntryTags("/route-cache/APP_PAGE/hash/$/game/example", stored(["_N_T_/game/example", "public-recommendations"]));
  assert.deepEqual(entryTagsFor("/game/example"), ["_N_T_/game/example", "public-recommendations"]);
  assert.deepEqual(entryTagsFor("/game/example/"), ["_N_T_/game/example", "public-recommendations"]);
  assert.deepEqual(entryTagsFor("/game/other"), []);
});

test("notes are shared between the two bundles and follow the latest render of a page", () => {
  // Both bundles resolve the same registry through globalThis.
  const holder = globalThis;
  recordEntryTags("/route-cache/APP_PAGE/hash/$/about", rendered(["_N_T_/about", "old"]));
  recordEntryTags("/route-cache/APP_PAGE/hash/$/about", rendered(["_N_T_/about", "new"]));
  assert.deepEqual(holder.__playblooPageTags.get("/about"), ["_N_T_/about", "new"]);
  assert.equal([...holder.__playblooPageTags.keys()].filter((key) => key === "/about").length, 1);
});

test("a page without tags leaves no note, and the registry stays bounded", () => {
  const before = globalThis.__playblooPageTags.size;
  recordEntryTags("/route-cache/APP_PAGE/hash/$/empty", { type: "app" });
  assert.equal(globalThis.__playblooPageTags.size, before);
  for (let index = 0; index < 1200; index++) recordEntryTags(`/route-cache/APP_PAGE/hash/$/page-${index}`, stored(["tag"]));
  assert.ok(globalThis.__playblooPageTags.size <= 500);
  assert.deepEqual(entryTagsFor("/page-0"), []);
  assert.deepEqual(entryTagsFor("/page-1199"), ["tag"]);
});
