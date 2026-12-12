/**
 * What Workers Cache may keep, decided per response.
 *
 * Workers Cache sits in front of the Worker: on a hit the Worker does not run
 * at all. That is where the saving comes from, and it is also why nothing in
 * the Worker — the proxy, the admin session check, a tag invalidation — gets
 * to look at the request first. So the rule is deny by default, and a response
 * is stored only when it is a public HTML page that can safely be shown to
 * everyone who asks for that URL.
 */

/** Longest a page copy stays at the edge before the Worker is asked again. */
export const EDGE_PAGE_MAX_AGE = 3600;
/**
 * Pages rendered per request (no `s-maxage`) that are still the same for
 * every visitor, held for a shorter spell because nothing else bounds them.
 */
export const EDGE_DYNAMIC_MAX_AGE = 900;
/** A removed game's 410 page: the removal only changes with a deploy. */
export const EDGE_GONE_MAX_AGE = 86400;
/**
 * Seconds a page copy is dropped before the page itself would count as stale.
 *
 * OpenNext re-renders a stale page by asking the Worker for the same URL, and
 * that request arrives through the same edge cache. A copy is therefore never
 * kept up to the page's own expiry: if it were, the re-render request could
 * be answered from the copy, the page would stay stale, and nothing would
 * ever refresh it. See `decideEdgeCache`.
 */
export const REVALIDATION_MARGIN = 5;
export const MAX_TAGS_PER_RESPONSE = 1000;
const MAX_TAG_LENGTH = 1024;

export interface EdgeCacheRequest {
  method: string;
  url: URL;
  headers: Headers;
}

export interface EdgeCacheResponse {
  status: number;
  headers: Headers;
}

export type EdgeCacheDecision =
  | { cacheable: true; maxAge: number; tags?: string[] }
  | { cacheable: false };

const NOT_CACHEABLE: EdgeCacheDecision = { cacheable: false };

/**
 * Pages rendered per request that are still identical for everyone, and the
 * data tags such a page depends on.
 *
 * Such a page leaves no cache entry for OpenNext to read tags from, so the
 * tags have to be listed here: without them a copy could only be purged by
 * path. The ranking pages need `public-recommendations`, the tag of the query
 * behind them; the bare search page is revalidated by path whenever the
 * catalogue changes.
 */
const SHARED_DYNAMIC_PAGES: Record<string, string[]> = {
  "/search": [],
  "/new-games": ["public-recommendations"],
  "/popular": ["public-recommendations"],
  "/trending": ["public-recommendations"],
  "/recently-released": ["public-recommendations"],
};

/**
 * The page rendered per request that a URL addresses, or null.
 *
 * The bare search page qualifies: it lists the catalogue. A query does not:
 * the results belong to that search, and every distinct search would be its
 * own entry. The ranking pages qualify without a page number for the same
 * reason. Each of them reads `searchParams`, so it is rendered on every
 * request however long its declared `revalidate` — the edge copy is the only
 * thing standing between a visit and a full render of a 36-card page.
 */
export function sharedDynamicPath(url: URL): string | null {
  const page = Object.hasOwn(SHARED_DYNAMIC_PAGES, url.pathname) ? url.pathname : null;
  if (page === null) return null;
  if (page === "/search") return url.searchParams.has("q") ? null : page;
  return url.search ? null : page;
}

/** Seconds from a `s-maxage` directive, or null when the response says it is not shared-cacheable. */
export function sharedMaxAge(cacheControl: string | null): number | null {
  if (!cacheControl) return null;
  let seconds: number | null = null;
  for (const directive of cacheControl.split(",")) {
    const normalized = directive.trim().toLowerCase();
    if (normalized === "private" || normalized === "no-store" || normalized === "no-cache") return null;
    const match = /^s-maxage=(\d+)$/.exec(normalized);
    if (match) seconds = Number(match[1]);
  }
  return seconds;
}

function isInternalPath(pathname: string): boolean {
  return ["/api", "/admin"].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Next.js draft mode renders per visitor; a copy made for the editor must not be served to everyone. */
function hasPreviewCookie(cookie: string | null): boolean {
  return Boolean(cookie && (/__prerender_bypass/.test(cookie) || /__next_preview_data/.test(cookie)));
}

export function decideEdgeCache(request: EdgeCacheRequest, response: EdgeCacheResponse): EdgeCacheDecision {
  // Only a GET response is ever stored, so a HEAD never replaces a page copy
  // with an empty one.
  if (request.method !== "GET") return NOT_CACHEABLE;
  // OpenNext's background re-render asks for the page with these headers; its
  // answer belongs to the cache, not to visitors.
  if (request.headers.has("x-prerender-revalidate") || request.headers.has("x-isr")) return NOT_CACHEABLE;
  if (hasPreviewCookie(request.headers.get("cookie"))) return NOT_CACHEABLE;
  if (isInternalPath(request.url.pathname)) return NOT_CACHEABLE;
  // Workers Cache refuses these itself; deciding it here keeps the rule in one place.
  if (response.headers.has("set-cookie")) return NOT_CACHEABLE;

  const { status, headers } = response;
  const isHtml = (headers.get("content-type") || "").toLowerCase().startsWith("text/html");

  if (status === 410) {
    const isGamePage = /^\/game\/[^/]+$/.test(request.url.pathname);
    return isHtml && isGamePage ? { cacheable: true, maxAge: EDGE_GONE_MAX_AGE } : NOT_CACHEABLE;
  }
  if (status !== 200 || !isHtml) return NOT_CACHEABLE;
  // A stale page is served once and re-rendered behind it; holding a copy
  // would keep serving the old page after the new one exists.
  if (headers.get("x-opennext-cache") === "STALE" || headers.get("x-nextjs-cache") === "STALE") return NOT_CACHEABLE;

  const remaining = sharedMaxAge(headers.get("cache-control"));
  if (remaining !== null) {
    // An ISR page. Its copy never outlives the page's remaining freshness
    // (less the margin): while any copy is usable the page behind it is
    // still fresh, so the re-render request cannot be answered from one.
    const maxAge = Math.min(remaining, EDGE_PAGE_MAX_AGE) - REVALIDATION_MARGIN;
    return maxAge > 0 ? { cacheable: true, maxAge } : NOT_CACHEABLE;
  }
  // A page rendered per request is bounded by nothing but the edge copy.
  const sharedPage = sharedDynamicPath(request.url);
  return sharedPage === null
    ? NOT_CACHEABLE
    : { cacheable: true, maxAge: EDGE_DYNAMIC_MAX_AGE, tags: SHARED_DYNAMIC_PAGES[sharedPage] };
}

/**
 * The tag Next.js invalidates when `revalidatePath` is called for this path,
 * so a page that was rendered per request can still be purged by path. Slugs
 * are plain ASCII; anything else is left to the tags stored with the page.
 */
export function pathnameTag(pathname: string): string | null {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@/[\]%]*$/.test(normalized) ? `_N_T_${normalized}` : null;
}

/** Tags Workers Cache will accept: printable ASCII without spaces, within its length and count limits. */
export function sanitizeTags(tags: Iterable<string>): string[] {
  const accepted: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const key = tag.toLowerCase();
    if (seen.has(key) || tag.length > MAX_TAG_LENGTH || !/^[\x21-\x7E]+$/.test(tag)) continue;
    seen.add(key);
    accepted.push(tag);
    if (accepted.length === MAX_TAGS_PER_RESPONSE) break;
  }
  return accepted;
}
