/**
 * The cache tags of recently rendered pages, keyed by page path.
 *
 * The Worker entry (src/worker.ts) and the OpenNext config
 * (open-next.config.ts) are bundled separately: the config is compiled into
 * OpenNext's worker, the entry wraps that worker from outside. Neither can
 * import a value from the other, so the notes travel through globalThis.
 *
 * Keying by the page rather than by the request is deliberate. The tags
 * belong to the page's cache entry, and the entry wrapper has no request to
 * key on; two requests for the same page — a browser asking for HTML and for
 * the RSC payload at once — get the same notes, and pages never mix.
 */

type Registry = typeof globalThis & { __playblooPageTags?: Map<string, string[]> };

/** Pages remembered at once. Enough for every page in flight in one isolate; old notes are dropped first. */
const MAX_TRACKED_PAGES = 500;

/** The header Next.js writes a page's cache tags to when it stores the page. */
const CACHE_TAGS_HEADER = "x-next-cache-tags";

function registry(): Map<string, string[]> {
  const holder = globalThis as Registry;
  holder.__playblooPageTags ??= new Map();
  return holder.__playblooPageTags;
}

function pageKey(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/**
 * The page a cache key belongs to.
 *
 * Next.js 16 scopes a page's cache key to its route
 * (`/route-cache/APP_PAGE/<hash>/$/game/example`); older keys are the plain
 * path. Both end in the page path, except the root page, which Next.js caches
 * under `/index`.
 */
export function pagePathFromCacheKey(cacheKey: string): string {
  const scoped = cacheKey.lastIndexOf("/$");
  const path = scoped === -1 ? cacheKey : cacheKey.slice(scoped + 2);
  return pageKey(path === "" || path === "/index" ? "/" : path);
}

/** The tags stored with a page entry, from either header shape Next.js uses. */
export function readEntryTags(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const entry = value as { headers?: Record<string, unknown>; meta?: { headers?: Record<string, unknown> } };
  const header = entry.meta?.headers?.[CACHE_TAGS_HEADER] ?? entry.headers?.[CACHE_TAGS_HEADER];
  return typeof header === "string" ? header.split(",").filter(Boolean) : [];
}

/** Note the tags of the page an incremental-cache key belongs to. */
export function recordEntryTags(cacheKey: string, value: unknown): void {
  const tags = readEntryTags(value);
  if (!tags.length) return;
  const pages = registry();
  const key = pagePathFromCacheKey(cacheKey);
  // Re-inserting keeps the most recently touched pages at the end.
  pages.delete(key);
  pages.set(key, tags);
  if (pages.size > MAX_TRACKED_PAGES) pages.delete(pages.keys().next().value as string);
}

/** The tags noted for a page, by request path. */
export function entryTagsFor(pathname: string): string[] {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // A malformed escape matches nothing but its own spelling.
  }
  return registry().get(pageKey(decoded)) ?? [];
}
