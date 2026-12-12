import { getCloudflareContext } from "@opennextjs/cloudflare";
import { sanitizeTags } from "./edge-cache-policy";

/**
 * Drop Workers Cache copies when OpenNext invalidates a tag.
 *
 * A tag write is how every invalidation in the app ends up — revalidateTag,
 * revalidatePath and the imports' revalidation call all write tags. OpenNext
 * honours the write on its own next lookup, but a copy held by Workers Cache
 * is served without the Worker running, so it has to be dropped as well or
 * the edit stays invisible at the edge until the copy expires.
 */

/** Workers Cache applies the Free-tier purge limits on every plan: 100 operations a request, 5 requests a minute after a burst of 25. */
const PURGE_MAX_TAGS_PER_REQUEST = 100;
/** Tags collected this long are sent as one request, so editing a game — which writes a dozen tags in a few calls — costs one purge. */
const PURGE_COALESCE_MS = 3000;

const pendingTags = new Set<string>();
let flush: Promise<void> | null = null;
let reportedUnavailable = false;

async function purgePendingTags(purge: NonNullable<ExecutionContext["cache"]>["purge"]): Promise<void> {
  const tags = sanitizeTags(pendingTags);
  pendingTags.clear();
  for (let index = 0; index < tags.length; index += PURGE_MAX_TAGS_PER_REQUEST) {
    const batch = tags.slice(index, index + PURGE_MAX_TAGS_PER_REQUEST);
    try {
      const result = await purge({ tags: batch });
      // Refused or rate-limited is not a reason to retry: the copies expire
      // on their own within the hour the entry is allowed to stay.
      if (!result.success) {
        console.warn(`[workers-cache] purge refused for ${batch.length} tag(s): ${JSON.stringify(result.errors)}`);
      }
    } catch (error) {
      console.warn("[workers-cache] purge failed:", error instanceof Error ? error.message : error);
    }
  }
}

export function scheduleWorkersCachePurge(tags: Iterable<string>): void {
  const sizeBefore = pendingTags.size;
  for (const tag of tags) {
    if (typeof tag === "string" && tag) pendingTags.add(tag);
  }
  if (pendingTags.size === sizeBefore || flush) return;

  const { ctx } = getCloudflareContext();
  const purge = ctx.cache?.purge?.bind(ctx.cache);
  if (!purge) {
    pendingTags.clear();
    if (!reportedUnavailable) {
      reportedUnavailable = true;
      console.info("[workers-cache] Workers Cache is not enabled for this version; tags are not purged.");
    }
    return;
  }

  // The flush runs after the response, under the request that scheduled it.
  // Tags written by later requests in this isolate join the same batch.
  flush = new Promise<void>((resolve) => setTimeout(resolve, PURGE_COALESCE_MS))
    .then(() => purgePendingTags(purge))
    .finally(() => {
      flush = null;
    });
  ctx.waitUntil(flush);
}
