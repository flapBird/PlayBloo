import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";
import queueCache from "@opennextjs/cloudflare/overrides/queue/queue-cache";
import doShardedTagCache from "@opennextjs/cloudflare/overrides/tag-cache/do-sharded-tag-cache";
import type { NextModeTagCacheWriteInput } from "@opennextjs/aws/types/overrides.js";
import { scheduleWorkersCachePurge } from "./src/worker/edge-cache-purge";
import { recordEntryTags } from "./src/worker/edge-cache-slot";

// Workers Cache support (see src/worker.ts for the entry that applies the
// caching rule to responses). Two hooks live on this side, because this is
// where OpenNext reads and invalidates its cache:
//
//  - the page cache notes the tags of every page it hands out or stores, and
//    the entry stamps them on the response so a purge can find the copy;
//  - the tag cache drops the Workers Cache copies of everything it
//    invalidates, so an edit is visible at the edge as soon as it is here.
//
// Both go through a Proxy rather than a copy of the object: the overrides are
// class instances with private state that only works when called on the
// instance itself.

const incrementalCache = new Proxy(r2IncrementalCache, {
  get(target, property) {
    if (property === "get") {
      return async (...args: Parameters<typeof r2IncrementalCache.get>) => {
        const entry = await target.get(...args);
        recordEntryTags(args[0], entry?.value);
        return entry;
      };
    }
    if (property === "set") {
      return async (...args: Parameters<typeof r2IncrementalCache.set>) => {
        recordEntryTags(args[0], args[1]);
        return target.set(...args);
      };
    }
    const value = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

const tagCache = new Proxy(doShardedTagCache({ baseShardSize: 4, regionalCache: false }), {
  get(target, property) {
    if (property === "writeTags") {
      return async (tags: NextModeTagCacheWriteInput[]) => {
        await target.writeTags(tags);
        // The purge is a courtesy on top of a write that already succeeded: it
        // must never turn a valid invalidation into a failed one.
        try {
          scheduleWorkersCachePurge(tags.map((tag) => (typeof tag === "string" ? tag : tag.tag)));
        } catch (error) {
          console.warn("[workers-cache] purge could not be scheduled:", error instanceof Error ? error.message : error);
        }
      };
    }
    const value = Reflect.get(target, property, target);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

export default defineCloudflareConfig({
  incrementalCache,
  enableCacheInterception: true,
  // Coalesce repeated stale-page visits before they reach the DO queue.
  queue: queueCache(doQueue, { regionalCacheTtlSec: 30, waitForQueueAck: true }),
  // Read invalidations directly so admin changes do not require a zone purge token.
  tagCache,
});
