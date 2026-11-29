import "server-only";

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategory, getCategoryGames } from "@/lib/category-data";
import { queryTimeout } from "@/lib/query-timeout";
import { HOME_GAME_CARD_FIELDS, LEGACY_GAME_CARD_FIELDS, normalizePublicGameCards } from "@/lib/discovery-data";
import { HOME_PICKS } from "@/lib/priority-pages";
import type { GameCardGame } from "@/components/games/GameCard";

export type HomeFeedSort = "newest" | "trending" | "released" | "instant";
export interface HomeFeed { games: GameCardGame[]; failed: boolean }
export type HomeFeeds = Record<HomeFeedSort, HomeFeed>;

/** Homepage rows show a horizontal strip of ~12 cards per ranking. */
const ROW_LIMIT = 12;
/**
 * The playable row is the full in-place collection — small enough to live
 * entirely in one strip (39 games as of 2026-11-22). Like the sitemap's
 * featured query, match real embed URLs with a http prefix: neq."" lets
 * placeholder values through and would surface unplayable cards.
 */
const PLAYABLE_ROW_LIMIT = 60;
/**
 * Trending fetches deeper than its row because two modules claim from the
 * hot ranking before the trending row sees it: the top-bar fallback queue
 * (minus reserved featured picks) and the first-screen dedup against the
 * featured strip.
 */
const TRENDING_LIMIT = 56;

const FEED_LIMITS: Record<HomeFeedSort, number> = {
  // Deeper than the row: the page-wide dedup drops games shown by the modules
  // above, and the row must still fill its 12 slots.
  newest: ROW_LIMIT * 3,
  trending: TRENDING_LIMIT,
  released: ROW_LIMIT * 3,
  instant: PLAYABLE_ROW_LIMIT,
};

async function getFeed(sort: HomeFeedSort): Promise<HomeFeed> {
  try {
    const supabase = createAdminClient();
    const query = (fields: string) => {
      let request = supabase.from("games").select(fields).eq("is_published", true);

      // Rank the entire published catalog, using the same order as Search.
      if (sort === "released") {
        request = request.not("release_date", "is", null)
          .lte("release_date", new Date().toISOString().slice(0, 10))
          .order("release_date", { ascending: false });
      } else if (sort === "trending") {
        request = request.order("hot_score", { ascending: false }).order("play_count", { ascending: false });
      } else if (sort === "instant") {
        // "instant" is Popular restricted to games playable right on PlayBloo,
        // matched the same way as the sitemap (real http embed URLs only).
        request = request.like("iframe_url", "http%")
          .order("play_count", { ascending: false }).order("view_count", { ascending: false });
      } else {
        request = request.order("created_at", { ascending: false });
      }

      return request.order("id", { ascending: true }).limit(FEED_LIMITS[sort]);
    };

    let result = await query(HOME_GAME_CARD_FIELDS);
    // Preserve support for catalogs without the optional discovery migration.
    if (result.error) result = await query(LEGACY_GAME_CARD_FIELDS);
    if (result.error) throw result.error;
    return { games: normalizePublicGameCards(result.data), failed: false };
  } catch (error) {
    console.error(`Could not load ${sort} home feed:`, error);
    return { games: [], failed: true };
  }
}

export interface HomeTopBarContent {
  /** Thirty cards for the top bar: 6 groups of 1 big + 4 small covers. */
  games: GameCardGame[];
}

/**
 * The homepage top bar honours hand-picked positions from /admin/featured:
 * 30 positions in six groups of 1 big + 4 small covers. Every unset slot
 * falls back to the trending feed so the bar never shrinks or repeats a
 * game — except the "Featured games" strip's picks, which are reserved: they
 * render with their blurbs right below the trending row, so claiming them
 * here would just repeat the first screen while gutting the strip.
 */
const TOPBAR_SLOTS = 30;
/** Six groups of one big tile + four small covers per top-bar group. */
const GROUP_SIZE = 5;

async function getTopBarGames(trending: GameCardGame[], reservedPickSlugs: ReadonlySet<string>): Promise<HomeTopBarContent> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("home_featured_slots")
      .select(`position, games(${HOME_GAME_CARD_FIELDS})`)
      .eq("games.is_published", true)
      .order("position", { ascending: true });
    if (error) throw error;

    const slots: (GameCardGame | null)[] = new Array(TOPBAR_SLOTS).fill(null);
    const used = new Set<string>();
    for (const row of data || []) {
      const position = Number(row?.position);
      const game = Array.isArray(row?.games) ? row.games[0] : row?.games;
      if (!Number.isInteger(position) || position < 1 || position > TOPBAR_SLOTS || !game) continue;
      slots[position - 1] = normalizePublicGameCards([game])[0];
      used.add(slots[position - 1]!.id);
    }
    const fallbackQueue = trending.filter((game) => !used.has(game.id) && !reservedPickSlugs.has(game.slug));
    // Fill unset slots with the trending ranking, but unset BIG tiles draw
    // first: the largest surfaces should own the hottest remaining games
    // instead of whichever game happens to land on position 6, 11, 16…
    const unset = [...slots.keys()].filter((index) => !slots[index]);
    const fillOrder = [
      ...unset.filter((index) => index % GROUP_SIZE === 0),
      ...unset.filter((index) => index % GROUP_SIZE !== 0),
    ];
    for (const index of fillOrder) {
      slots[index] = fallbackQueue.shift() ?? null;
    }
    return { games: slots.filter((game): game is GameCardGame => Boolean(game)) };
  } catch (error) {
    console.error("Could not load curated home featured slots:", error);
    return { games: trending };
  }
}

async function getSpotlightCategory(slug: string) {
  try {
    const category = await getCategory(slug);
    if (!category) return null;
    const { games } = await getCategoryGames(category.id, category.slug, 1);
    return { category, games };
  } catch (error) {
    console.warn(`Could not load homepage category ${slug}`, error);
    return null;
  }
}

export async function getHomeContent() {
  const [newest, trending, released, instant, spotlights] = await Promise.all([
    getFeed("newest"), getFeed("trending"), getFeed("released"), getFeed("instant"),
    Promise.all(["simulation", "horror"].map(getSpotlightCategory)),
  ]);
  // The featured picks must be known before the top-bar fallback fills unset
  // slots: the strip owns those games (see getTopBarGames). Same cached read
  // the page render uses, so this costs nothing beyond the first call.
  const pickGames = await getCachedHomePickGames();
  const topBar = await getTopBarGames(trending.games, new Set(pickGames.map((pick) => pick.slug)));
  return { feeds: { newest, trending, released, instant } satisfies HomeFeeds, topBar, spotlights };
}

/** One row per "Featured games" pick: just enough to render its card. */
export interface HomePickGame {
  slug: string;
  title: string;
  thumbnail_url: string | null;
  blurb: string;
}

/**
 * The "Featured games" strip is admin-curated via the home_picks table
 * (position + blurb per game, edited at /admin/picks). Until the migration
 * exists (or if the read fails for any reason) the strip falls back to the
 * original static HOME_PICKS list so the homepage never loses the module.
 * Reads are tagged "home-picks": the admin save revalidates it.
 */
export const getCachedHomePickGames = () =>
  unstable_cache(async (): Promise<HomePickGame[]> => {
    try {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from("home_picks")
        .select("position, blurb, game:games(slug, title, thumbnail_url)")
        .order("position", { ascending: true });
      // An error here usually means the home_picks table hasn't been migrated
      // yet; a successful read returning [] means the admin emptied the list.
      if (error) throw error;
      return (data || []).flatMap((row: { blurb: string | null; game: unknown }) => {
        const game = Array.isArray(row.game) ? row.game[0] : row.game;
        if (!game || typeof game !== "object") return [];
        const value = game as { slug: string; title: string; thumbnail_url: string | null };
        return [{ slug: value.slug, title: value.title, thumbnail_url: value.thumbnail_url, blurb: row.blurb || "" }];
      });
    } catch (error) {
      console.error("Could not load curated home picks (falling back to the static list):", error);
    }
    try {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from("games")
        .select("slug, title, thumbnail_url")
        .eq("is_published", true)
        .in("slug", HOME_PICKS.map((pick) => pick.slug))
        .abortSignal(AbortSignal.timeout(queryTimeout(5000)));
      if (error) throw error;
      const bySlug = new Map((data || []).map((game) => [game.slug, game]));
      return HOME_PICKS.flatMap((pick) => {
        const game = bySlug.get(pick.slug);
        return game ? [{ slug: game.slug, title: game.title, thumbnail_url: game.thumbnail_url, blurb: pick.blurb }] : [];
      });
    } catch (error) {
      console.error("Could not load static home pick games:", error);
      return [];
    }
  }, ["home-picks-db-v1"], { revalidate: 3600, tags: ["home-picks", "public-recommendations"] })();
