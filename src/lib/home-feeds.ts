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
/** Trending fetches deeper than its row: the top-bar fallback queue draws from it. */
const TRENDING_LIMIT = 40;

const FEED_LIMITS: Record<HomeFeedSort, number> = {
  newest: ROW_LIMIT,
  trending: TRENDING_LIMIT,
  released: ROW_LIMIT,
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
 * 30 positions in six groups of 1 big + 4 small covers, and every unset slot
 * falls back to the trending feed so the bar never shrinks or repeats a game.
 */
const TOPBAR_SLOTS = 30;
/** Six groups of one big tile + four small covers per top-bar group. */
const GROUP_SIZE = 5;

async function getTopBarGames(trending: GameCardGame[]): Promise<HomeTopBarContent> {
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
    const fallbackQueue = trending.filter((game) => !used.has(game.id));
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
  const topBar = await getTopBarGames(trending.games);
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
 * exists the strip shows the original static HOME_PICKS list instead. Reads
 * are tagged "home-picks": the admin save revalidates it.
 *
 * A failed read throws out of the cached function, so it is not kept for the
 * two hours a result is good for; `getHomePickGames` catches it and shows the
 * static list for that one render.
 */
function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string }).code;
  const text = String((error as { message?: string }).message ?? "");
  return code === "PGRST205" || /schema cache|does not exist|Could not find the table/i.test(text);
}

type HomePickRow = { blurb: string | null; game: unknown };
type PickGameRow = { slug: string; title: string; thumbnail_url: string | null };

/** One entry per curated row, in the admin's order. */
function curatedPickGames(rows: HomePickRow[]): HomePickGame[] {
  return rows.flatMap((row) => {
    const game = Array.isArray(row.game) ? row.game[0] : row.game;
    if (!game || typeof game !== "object") return [];
    const value = game as PickGameRow;
    return [{ slug: value.slug, title: value.title, thumbnail_url: value.thumbnail_url, blurb: row.blurb || "" }];
  });
}

/** The static picks that are still published, in the list's own order. */
function staticPickGames(games: PickGameRow[] | null): HomePickGame[] {
  const bySlug = new Map((games || []).map((game) => [game.slug, game]));
  return HOME_PICKS.flatMap((pick) => {
    const game = bySlug.get(pick.slug);
    return game ? [{ slug: game.slug, title: game.title, thumbnail_url: game.thumbnail_url, blurb: pick.blurb }] : [];
  });
}

const loadHomePickGames = unstable_cache(async (): Promise<HomePickGame[]> => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("home_picks")
    .select("position, blurb, game:games(slug, title, thumbnail_url)")
    .order("position", { ascending: true });
  if (!error) {
    // A successful read returning [] means the admin emptied the list.
    return curatedPickGames((data || []) as HomePickRow[]);
  }
  // A missing table (migration 00013 not applied) is the expected state
  // until /admin/picks curation goes live; anything else is a failure.
  if (!isMissingTable(error)) throw error;
  const { data: games, error: gamesError } = await supabase
    .from("games")
    .select("slug, title, thumbnail_url")
    .eq("is_published", true)
    .in("slug", HOME_PICKS.map((pick) => pick.slug))
    .abortSignal(AbortSignal.timeout(queryTimeout(5000)));
  if (gamesError) throw gamesError;
  return staticPickGames(games as PickGameRow[] | null);
}, ["home-picks-db-v1"], { revalidate: 7200, tags: ["home-picks", "public-recommendations"] });

export async function getHomePickGames(): Promise<HomePickGame[]> {
  try {
    return await loadHomePickGames();
  } catch (error) {
    console.error("Could not load curated home picks:", error);
    return fallbackHomePickGames();
  }
}

/** The static picks for one render, when the curated list cannot be read. */
async function fallbackHomePickGames(): Promise<HomePickGame[]> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("games")
      .select("slug, title, thumbnail_url")
      .eq("is_published", true)
      .in("slug", HOME_PICKS.map((pick) => pick.slug))
      .abortSignal(AbortSignal.timeout(queryTimeout(5000)));
    if (error) throw error;
    return staticPickGames(data as PickGameRow[] | null);
  } catch (error) {
    console.error("Could not load static home pick games:", error);
    return [];
  }
}
