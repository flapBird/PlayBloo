import "server-only";

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";
import { HOME_GAME_CARD_FIELDS, normalizePublicGameCards } from "@/lib/discovery-data";
import { PRIORITY_GAME_SLUGS } from "@/lib/priority-pages";
import { PAGE_SIZE } from "@/lib/constants";
import type { Category } from "@/lib/types";
import type { GameCardGame } from "@/components/games/GameCard";

// All three caches below sit at 86400s — the longest page TTL, and well above
// the category pages' own 21600s. A data cache never decides how often a
// route regenerates: Next.js lowers the route's revalidate to the shortest
// one it read, so a shorter value here would silently cap the category pages.

export const getCategory = cache((slug: string) => unstable_cache(async (): Promise<Category | null> => {
  const { data, error } = await createAdminClient()
    .from("categories")
    .select("*")
    .eq("slug", slug)
    .abortSignal(AbortSignal.timeout(queryTimeout(8000)))
    .maybeSingle();

  // Only a successful read with no row is a 404. Network/database failures
  // must reject inside the cache so they cannot persist as missing categories.
  if (error) throw new Error(`Could not load category: ${error.message}`);
  return data;
}, ["category-by-slug-v3", slug], { revalidate: 86400, tags: [`category:${slug}`] })());

/** The category's priority games, whatever their age, in priority rank order. */
function loadPriorityHits(categoryId: string, slug: string): Promise<GameCardGame[]> {
  return unstable_cache(async () => {
    const { data, error } = await createAdminClient()
      .from("games")
      .select(`${HOME_GAME_CARD_FIELDS}, category_filter:game_categories!inner(category_id)`)
      .eq("is_published", true)
      .eq("category_filter.category_id", categoryId)
      .in("slug", PRIORITY_GAME_SLUGS)
      .abortSignal(AbortSignal.timeout(queryTimeout(8000)));
    if (error) throw new Error(`Could not load category priority games: ${error.message}`);
    const hits = normalizePublicGameCards(data);
    // Priority rank order, so page 1 leads with the pages we are pushing.
    return hits.sort(
      (a, b) => PRIORITY_GAME_SLUGS.indexOf(a.slug) - PRIORITY_GAME_SLUGS.indexOf(b.slug),
    );
  }, ["category-priority-hits-v1", categoryId], { revalidate: 86400, tags: [`category:${slug}`] })();
}

/**
 * One page of a category's games. Page 1 additionally leads with the
 * category's priority games (the Search Console-indexed set), pulled forward
 * regardless of their age. Every page reads from the list with those slugs
 * excluded, so a game promoted onto page 1 never repeats deeper in the
 * pagination, and the total adds the promoted games back to the exact filtered count.
 */
export const getCategoryGames = cache((categoryId: string, slug: string, page: number) => unstable_cache(async () => {
  const hits = await loadPriorityHits(categoryId, slug);
  const hitSlugs = new Set(hits.map((game) => game.slug));

  const start = (page - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  const promoted = hits.slice(start, end);
  let request = createAdminClient()
    .from("games")
    .select(`${HOME_GAME_CARD_FIELDS}, category_filter:game_categories!inner(category_id)`, { count: "exact" })
    .eq("is_published", true)
    .eq("category_filter.category_id", categoryId);
  if (hitSlugs.size) {
    request = request.not("slug", "in", `(${[...hitSlugs].map((s) => `"${s}"`).join(",")})`);
  }
  // Priority games occupy slots at the front of the same paginated list.
  const { data, count, error } = await request
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(Math.max(0, start - hits.length), Math.max(0, end - hits.length - 1))
    .abortSignal(AbortSignal.timeout(queryTimeout(8000)));
  // PostgREST may return 416 for a page past the end. Other failures must
  // propagate so a transient database error cannot replace a valid ISR page.
  if (error?.code === "PGRST103" && start > hits.length) return { games: [], total: 0 };
  if (error) throw new Error(`Could not load category games: ${error.message}`);
  const games = [...promoted, ...normalizePublicGameCards(data).slice(0, PAGE_SIZE - promoted.length)];
  return { games, total: (count || 0) + hits.length };
}, ["category-games-v6", categoryId, slug, String(page)], {
  revalidate: 86400, tags: [`category:${slug}`],
})());
