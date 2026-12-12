import "server-only";

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";
import type { SlugIndex } from "./slug-rescue";

/**
 * The alias table and the published slug list behind one data-cache entry.
 *
 * The game page runs the paste rescue (slug-rescue.ts) for every slug it
 * cannot find, and the rescue reads both tables in full to judge prefixes,
 * glued tails and title aliases. Not-found URLs are the bulk of what reaches
 * that path, so without this each one cost four Supabase round trips to learn
 * that nothing matches. Errors are not cached: a failed read falls back to the
 * resolver's own lookups for that request and retries on the next one.
 *
 * Both tags are invalidated together when a game starts or stops existing
 * (game-cache.ts); the alias side also has to be dropped after aliases are
 * written to the database directly, which is what /api/admin/revalidate is
 * for.
 */
const PAGE_SIZE = 1000;
const MAX_PAGES = 5;

async function loadSlugIndex(): Promise<SlugIndex> {
  const supabase = createAdminClient();
  const pageThrough = async <T>(
    build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>,
  ): Promise<T[]> => {
    const rows: T[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE;
      const { data } = await build(from, from + PAGE_SIZE - 1);
      const chunk = data || [];
      rows.push(...chunk);
      if (chunk.length < PAGE_SIZE) break;
    }
    return rows;
  };
  const signal = () => AbortSignal.timeout(queryTimeout(4000));

  const [aliases, slugs] = await Promise.all([
    pageThrough((from, to) =>
      supabase
        .from("game_aliases")
        .select("alias, games!inner(slug)")
        .eq("games.is_published", true)
        .order("id")
        .range(from, to)
        .abortSignal(signal()),
    ),
    pageThrough((from, to) =>
      supabase.from("games").select("slug").eq("is_published", true).order("id").range(from, to).abortSignal(signal()),
    ),
  ]);

  return {
    aliases: (aliases as Array<{ alias: string; games: { slug: string } | { slug: string }[] | null }>).flatMap((row) => {
      const games = Array.isArray(row.games) ? row.games : row.games ? [row.games] : [];
      return games.map((game) => ({ alias: row.alias, slug: game.slug }));
    }),
    slugs: (slugs as Array<{ slug: string }>).map((row) => row.slug),
  };
}

const cachedSlugIndex = unstable_cache(loadSlugIndex, ["public-slug-index-v1"], {
  // Same floor as every public data cache: this runs while a page renders.
  revalidate: 86400,
  tags: ["public-game-slugs", "public-game-aliases"],
});

export async function getSlugIndex(): Promise<SlugIndex | undefined> {
  try {
    return await cachedSlugIndex();
  } catch (error) {
    console.warn("[slug-index] unavailable, resolving the slug against the database directly:", error);
    return undefined;
  }
}
