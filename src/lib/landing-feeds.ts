import "server-only";

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { HOME_GAME_CARD_FIELDS, LEGACY_GAME_CARD_FIELDS, normalizePublicGameCards } from "@/lib/discovery-data";
import { trendingPage } from "@/lib/trending-feed";
import { LANDING_PAGE_SIZE } from "@/lib/constants";
import type { GameCardGame } from "@/components/games/GameCard";

export type LandingSort = "new" | "popular" | "trending" | "released";

function buildQuery(sort: LandingSort, fields: string, from: number) {
  if (sort === "trending") return trendingPage(fields, from, LANDING_PAGE_SIZE);
  const request = createAdminClient()
    .from("games")
    .select(fields, { count: "exact" })
    .eq("is_published", true)
    .range(from, from + LANDING_PAGE_SIZE - 1);
  if (sort === "popular") {
    return request.order("play_count", { ascending: false }).order("view_count", { ascending: false });
  }
  if (sort === "released") {
    // Same ranking as the search page's sort=released and the home feed: games
    // with a known launch date, most recent first. lte today keeps future
    // announcements (release_date > today) out of the "released" list.
    return request
      .not("release_date", "is", null)
      .lte("release_date", new Date().toISOString().slice(0, 10))
      .order("release_date", { ascending: false });
  }
  return request.order("created_at", { ascending: false });
}

export interface LandingFeed {
  games: GameCardGame[];
  total: number;
  failed: boolean;
}

/**
 * How long each ranking's query is reused: the life its page declares (one
 * hour; half an hour for trending). A shorter life here re-renders the page
 * that much sooner, whatever the page itself says.
 */
const LANDING_REVALIDATE: Record<LandingSort, number> = { new: 3600, popular: 3600, trending: 1800, released: 3600 };

const FAILED_FEED: LandingFeed = { games: [], total: 0, failed: true };

export const getCachedLandingPage = (sort: LandingSort, page: number) =>
  unstable_cache(async (): Promise<LandingFeed> => {
    const from = (page - 1) * LANDING_PAGE_SIZE;
    let result = await buildQuery(sort, HOME_GAME_CARD_FIELDS, from);
    // Preserve support for catalogs without the optional discovery migration.
    if (result.error) {
      result = await buildQuery(sort, LEGACY_GAME_CARD_FIELDS, from);
    }
    // Thrown, not returned: a failed query must not be kept for the hour.
    if (result.error) throw result.error;
    return { games: normalizePublicGameCards(result.data), total: result.count || 0, failed: false };
  }, ["landing-page-v4", sort, String(page)], { revalidate: LANDING_REVALIDATE[sort], tags: ["public-recommendations"] })()
    .catch((error: unknown): LandingFeed => {
      console.error(`Could not load ${sort} landing page ${page}:`, error);
      return FAILED_FEED;
    });

/** Weekly additions count used in the Trending page's editorial section. */
export const getCachedRecentAdditions = () =>
  unstable_cache(async () => {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { count, error } = await createAdminClient()
      .from("games").select("id", { count: "exact", head: true })
      .eq("is_published", true).gte("created_at", since);
    if (error) throw error;
    return { weekCount: count || 0 };
  }, ["landing-recent-additions-v2"], { revalidate: LANDING_REVALIDATE.trending, tags: ["public-recommendations"] })()
    .catch((error: unknown) => {
      console.error("Could not load recent additions:", error);
      return { weekCount: 0 };
    });
