import "server-only";

import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategory, getCategoryGames } from "@/lib/category-data";
import { queryTimeout } from "@/lib/query-timeout";
import { HOME_GAME_CARD_FIELDS, LEGACY_GAME_CARD_FIELDS, normalizePublicGameCards } from "@/lib/discovery-data";
import { topPicks } from "@/lib/top-picks";
import { HOME_PICKS } from "@/lib/priority-pages";
import type { GameCardGame } from "@/components/games/GameCard";

export type HomeFeedSort = "newest" | "trending" | "released" | "instant";
export interface HomeFeed { games: GameCardGame[]; failed: boolean }
export type HomeFeeds = Record<HomeFeedSort, HomeFeed>;

// Match the original four feed reads and 134-card budget. The all-time
// pool also supplies embedded games after filtering, avoiding a fifth read.
const FEED_LIMITS = { newest: 24, trending: 24, released: 32, popular: 54 };

async function getFeed(sort: keyof typeof FEED_LIMITS): Promise<HomeFeed> {
  try {
    const supabase = createAdminClient();
    const query = (fields: string) => {
      let request = supabase.from(sort === "trending" ? "trending_games" : "games").select(fields).eq("is_published", true);

      // Rank the entire published catalog, using the same order as Search.
      if (sort === "released") {
        request = request.not("release_date", "is", null)
          .lte("release_date", new Date().toISOString().slice(0, 10))
          .order("release_date", { ascending: false });
      } else if (sort === "popular") {
        request = request.order("play_count", { ascending: false }).order("view_count", { ascending: false });
      } else if (sort === "trending") {
        request = request.order("trend_rank");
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

async function getPinnedGames() {
  const pins = new Map<number, GameCardGame>();
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("home_featured_slots")
      .select(`position, games(${HOME_GAME_CARD_FIELDS})`)
      .eq("games.is_published", true)
      .order("position", { ascending: true });
    if (error) throw error;

    const used = new Set<string>();
    for (const row of data || []) {
      const position = Number(row?.position);
      const game = Array.isArray(row?.games) ? row.games[0] : row?.games;
      if (!Number.isInteger(position) || position < 1 || position > 30 || !game || used.has(game.id)) continue;
      pins.set(position, normalizePublicGameCards([game])[0]);
      used.add(game.id);
    }
  } catch (error) {
    console.error("Could not load curated home featured slots:", error);
  }
  return pins;
}

async function getSpotlightCategory(slug: string, page: number) {
  try {
    const category = await getCategory(slug);
    if (!category) return null;
    const { games } = await getCategoryGames(category.id, category.slug, page);
    return { category, games };
  } catch (error) {
    console.warn(`Could not load homepage category ${slug}`, error);
    return null;
  }
}

export async function getHomeContent() {
  const [newest, trending, released, popular, pins, spotlights] = await Promise.all([
    getFeed("newest"), getFeed("trending"), getFeed("released"), getFeed("popular"), getPinnedGames(),
    // New games already features most horror titles on the first page.
    Promise.all([getSpotlightCategory("simulation", 1), getSpotlightCategory("horror", 2)]),
  ]);
  const instant = { ...popular, games: popular.games.filter(game => game.iframe_url?.startsWith("http")) };
  const feeds = { newest, trending, released, instant };
  const topBar = { games: topPicks(feeds, popular.games, pins) };
  return { feeds, topBar, spotlights };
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
 *
 * The result is the editors' list as written. Which of the picks are shown,
 * and what fills the strip beside them, is decided per render by
 * `composeHomeRows`: a pick that another row already shows gives way. The
 * blurb is not sent to the homepage — the cards carry no text, like every
 * other row (2026-12-13); it stays in the admin as the editors' note.
 */
function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: string }).code;
  const text = String((error as { message?: string }).message ?? "");
  return code === "PGRST205" || /schema cache|does not exist|Could not find the table/i.test(text);
}

type HomePickRow = { game: unknown };

/** A pick as the admin entered it; an unpublished game has no row to embed and is left out. */
function editorPicks(rows: HomePickRow[]): GameCardGame[] {
  return rows.flatMap((row) => {
    const game = Array.isArray(row.game) ? row.game[0] : row.game;
    return game && typeof game === "object" ? normalizePublicGameCards([game]) : [];
  });
}

/** The static picks that are still published, in the list's own order. */
function staticPicks(games: GameCardGame[]): GameCardGame[] {
  const bySlug = new Map(games.map((game) => [game.slug, game]));
  return HOME_PICKS.flatMap((pick) => {
    const game = bySlug.get(pick.slug);
    return game ? [game] : [];
  });
}

/** The card fields of the static picks; null when the read failed. */
async function readStaticPickGames(supabase: ReturnType<typeof createAdminClient>): Promise<GameCardGame[] | null> {
  const { data, error } = await supabase
    .from("games")
    .select(HOME_GAME_CARD_FIELDS)
    .eq("is_published", true)
    .in("slug", HOME_PICKS.map((pick) => pick.slug))
    .abortSignal(AbortSignal.timeout(queryTimeout(5000)));
  if (error) {
    console.error("Could not load static home pick games:", error);
    return null;
  }
  return normalizePublicGameCards(data);
}

const PICKS_SELECT = `position, game:games(${HOME_GAME_CARD_FIELDS})`;

const loadHomePickGames = unstable_cache(async (): Promise<GameCardGame[]> => {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("home_picks")
    .select(PICKS_SELECT)
    .order("position", { ascending: true });
  if (!error) {
    // A successful read returning [] means the admin emptied the list.
    return editorPicks((data || []) as unknown as HomePickRow[]);
  }
  // A missing table (migration 00013 not applied) is the expected state
  // until /admin/picks curation goes live; anything else is a failure.
  if (!isMissingTable(error)) throw error;
  const games = await readStaticPickGames(supabase);
  if (!games) throw new Error("Could not load the static home picks");
  return staticPicks(games);
  // The key names the shape of what this returns. The cache key is made of
  // this function's own source and the key parts, so changing what the pick
  // readers above return does not change the key: a running server keeps
  // serving the old shape until the entry expires (the dev server keeps its
  // entries on disk across restarts). 2026-12-13: v1 entries held
  // `{ game, editorial }` wrappers and the strip rendered empty cards.
}, ["home-picks-db-v2"], { revalidate: 7200, tags: ["home-picks", "public-recommendations"] });

export async function getHomePickGames(): Promise<GameCardGame[]> {
  try {
    return await loadHomePickGames();
  } catch (error) {
    console.error("Could not load curated home picks:", error);
    return fallbackHomePickGames();
  }
}

/** The static picks for one render, when the curated list cannot be read. */
async function fallbackHomePickGames(): Promise<GameCardGame[]> {
  const supabase = createAdminClient();
  const games = await readStaticPickGames(supabase);
  return games ? staticPicks(games) : [];
}
