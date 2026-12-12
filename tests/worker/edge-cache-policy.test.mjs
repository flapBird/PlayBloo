import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EDGE_DYNAMIC_MAX_AGE,
  EDGE_GONE_MAX_AGE,
  EDGE_PAGE_MAX_AGE,
  REVALIDATION_MARGIN,
  decideEdgeCache,
  pathnameTag,
  sanitizeTags,
  sharedDynamicPath,
  sharedMaxAge,
} from "../../src/worker/edge-cache-policy.ts";

const ORIGIN = "https://playbloo.net";

const get = (path, headers = {}) => ({ method: "GET", url: new URL(`${ORIGIN}${path}`), headers: new Headers(headers) });
const page = (headers = {}, status = 200) => ({ status, headers: new Headers({ "content-type": "text/html; charset=utf-8", ...headers }) });
/** What OpenNext answers for an intercepted ISR page with `seconds` of freshness left. */
const isr = (seconds, extra = {}) => page({ "cache-control": `s-maxage=${seconds}, stale-while-revalidate=2592000`, "x-opennext-cache": "HIT", ...extra });
/** What Next.js answers for a page rendered per request. */
/** The longest a fresh ISR page is actually kept: the cap less the revalidation margin. */
const HOUR = EDGE_PAGE_MAX_AGE - REVALIDATION_MARGIN;

const dynamic = () => page({ "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate" });

test("a fresh ISR page is kept at the edge for up to an hour", () => {
  assert.deepEqual(decideEdgeCache(get("/guides"), isr(20000)), { cacheable: true, maxAge: HOUR });
  assert.equal(HOUR, 3595);
});

test("an ISR page copy never outlives the page's remaining freshness", () => {
  // OpenNext re-renders a stale page by requesting the same URL through the
  // edge cache. A copy that outlived the page would answer that request, and
  // the page would never refresh: the copy expires first, with room to spare.
  assert.deepEqual(decideEdgeCache(get("/game/example"), isr(600)), { cacheable: true, maxAge: 595 });
  assert.deepEqual(decideEdgeCache(get("/game/example"), isr(6)), { cacheable: true, maxAge: 1 });
  assert.deepEqual(decideEdgeCache(get("/game/example"), isr(5)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/game/example"), isr(1)), { cacheable: false });
});

test("a page OpenNext reports as stale is served once and never kept", () => {
  // Stale by tag: s-maxage drops to 1 and the header says STALE.
  assert.deepEqual(decideEdgeCache(get("/game/example"), isr(1, { "x-opennext-cache": "STALE" })), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/"), page({ "cache-control": "s-maxage=5000", "x-nextjs-cache": "STALE" })), { cacheable: false });
});

test("responses that are not shared-cacheable are refused whatever else they say", () => {
  for (const cacheControl of ["private, s-maxage=500", "no-store, s-maxage=500", "no-cache, s-maxage=500", "max-age=500", "public, max-age=500"]) {
    assert.equal(sharedMaxAge(cacheControl), null, cacheControl);
    assert.deepEqual(decideEdgeCache(get("/"), page({ "cache-control": cacheControl })), { cacheable: false }, cacheControl);
  }
  assert.equal(sharedMaxAge("s-maxage=120, stale-while-revalidate=2592000"), 120);
  assert.equal(sharedMaxAge(null), null);
});

test("the bare search page and the ranking pages are shared; a query is not", () => {
  const listing = { cacheable: true, maxAge: EDGE_DYNAMIC_MAX_AGE, tags: [] };
  assert.deepEqual(decideEdgeCache(get("/search"), dynamic()), listing);
  assert.deepEqual(decideEdgeCache(get("/search?sort=popular"), dynamic()), listing);
  assert.deepEqual(decideEdgeCache(get("/search?q="), dynamic()), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/search?q=puzzle"), dynamic()), { cacheable: false });
  assert.equal(sharedDynamicPath(new URL(`${ORIGIN}/search`)), "/search");
  // The ranking pages read `searchParams`, so they are rendered on every
  // request; only the address without a page number is the same for everyone.
  // They follow the catalogue tag, so a game change drops their copies at once.
  const ranking = { cacheable: true, maxAge: EDGE_DYNAMIC_MAX_AGE, tags: ["public-recommendations"] };
  for (const path of ["/new-games", "/popular", "/trending", "/recently-released"]) {
    assert.deepEqual(decideEdgeCache(get(path), dynamic()), ranking, path);
    assert.deepEqual(decideEdgeCache(get(`${path}?page=2`), dynamic()), { cacheable: false }, `${path}?page=2`);
    assert.deepEqual(decideEdgeCache(get(`${path}?utm_source=x`), dynamic()), { cacheable: false }, `${path}?utm_source=x`);
  }
  // A path that merely starts with a listed name is another page.
  assert.deepEqual(decideEdgeCache(get("/popular-games"), dynamic()), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/searching"), dynamic()), { cacheable: false });
  assert.equal(sharedDynamicPath(new URL(`${ORIGIN}/constructor`)), null);
  // Other per-request pages stay with the Worker until they are each reviewed.
  for (const path of ["/", "/tag/puzzle", "/tag/puzzle?page=2", "/game/example", "/guides", "/category/casual?page=2"]) {
    assert.deepEqual(decideEdgeCache(get(path), dynamic()), { cacheable: false }, path);
  }
});

test("the admin and the API are never kept", () => {
  for (const path of ["/api/stats", "/api/search?q=a", "/api/admin/games", "/admin", "/admin/games"]) {
    assert.deepEqual(decideEdgeCache(get(path), isr(5000)), { cacheable: false }, path);
    assert.deepEqual(decideEdgeCache(get(path), dynamic()), { cacheable: false }, path);
  }
  // The rule matches whole path segments, not a name prefix: another path that
  // merely starts with "admin" is judged by its own response like any page.
  assert.deepEqual(decideEdgeCache(get("/administration"), isr(5000)), { cacheable: true, maxAge: HOUR });
});

test("only a page for everyone is kept: no session cookies, no draft mode", () => {
  assert.deepEqual(decideEdgeCache(get("/", { cookie: "theme=dark" }), isr(5000)), { cacheable: true, maxAge: HOUR });
  assert.deepEqual(decideEdgeCache(get("/", { cookie: "__prerender_bypass=abc" }), isr(5000)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/", { cookie: "a=1; __next_preview_data=xyz" }), isr(5000)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/"), page({ "cache-control": "s-maxage=5000", "set-cookie": "session=abc; Path=/" })), { cacheable: false });
});

test("the re-render request OpenNext sends is answered by the Worker, not by a copy", () => {
  assert.deepEqual(decideEdgeCache(get("/", { "x-prerender-revalidate": "preview-id" }), isr(5000)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/", { "x-isr": "1" }), isr(5000)), { cacheable: false });
});

test("only GET responses are stored, so a HEAD can never replace a page copy", () => {
  assert.deepEqual(decideEdgeCache({ ...get("/"), method: "HEAD" }, isr(5000)), { cacheable: false });
  assert.deepEqual(decideEdgeCache({ ...get("/"), method: "POST" }, isr(5000)), { cacheable: false });
});

test("RSC payloads, errors and redirects are not kept", () => {
  assert.deepEqual(decideEdgeCache(get("/", { rsc: "1" }), page({ "cache-control": "s-maxage=5000", "content-type": "text/x-component" })), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/game/missing"), page({ "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate" }, 404)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/game/missing"), page({}, 404)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/$"), page({ location: "/" }, 308)), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/"), page({ "cache-control": "s-maxage=5000" }, 500)), { cacheable: false });
});

test("a removed game's 410 page is kept for a day", () => {
  const gone = page({}, 410);
  assert.deepEqual(decideEdgeCache(get("/game/dont-slip"), gone), { cacheable: true, maxAge: EDGE_GONE_MAX_AGE });
  assert.deepEqual(decideEdgeCache(get("/category/dont-slip"), gone), { cacheable: false });
  assert.deepEqual(decideEdgeCache(get("/game/dont-slip/level"), gone), { cacheable: false });
});

test("pathnameTag is the tag revalidatePath writes for the path", () => {
  assert.equal(pathnameTag("/"), "_N_T_/");
  assert.equal(pathnameTag("/game/example"), "_N_T_/game/example");
  assert.equal(pathnameTag("/game/example/"), "_N_T_/game/example");
  assert.equal(pathnameTag("/category/[slug]"), "_N_T_/category/[slug]");
  assert.equal(pathnameTag("/search results"), null);
  assert.equal(pathnameTag("/游戏"), null);
});

test("sanitizeTags keeps what Workers Cache accepts, once each regardless of case", () => {
  assert.deepEqual(
    sanitizeTags(["_N_T_/game/example", "public-recommendations", "_n_t_/game/example", "has space", "", "a".repeat(1025), "guides-content"]),
    ["_N_T_/game/example", "public-recommendations", "guides-content"],
  );
  assert.equal(sanitizeTags(Array.from({ length: 1500 }, (_, index) => `tag-${index}`)).length, 1000);
});
