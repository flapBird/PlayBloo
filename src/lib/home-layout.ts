import { getGamePlayMode } from "@/lib/game-utils";
import type { HomeFeeds } from "@/lib/home-feeds";
import type { GameCardGame } from "@/components/games/GameCard";
import type { Category } from "@/lib/types";

export interface HomeSpotlight {
  category: Pick<Category, "id" | "name" | "slug">;
  games: GameCardGame[];
}

const ROW_SIZE = 12;
const CATEGORY_ROW_SIZE = 10;
const CATEGORY_ROW_MINIMUM = 8;

/** Reserve the chart first, including off-screen cards. A row that cannot
 * reach its minimum must not reserve any games from the following rows. */
export function composeHomeRows({ topBar, feeds, spotlights, picks }: {
  topBar: GameCardGame[];
  feeds: HomeFeeds;
  spotlights: Array<HomeSpotlight | null>;
  /** The editors' list for the Featured games strip. */
  picks: GameCardGame[];
}) {
  const shown = new Set(topBar.map((game) => game.slug));

  function take(games: GameCardGame[], limit = ROW_SIZE, minimum = 1) {
    const row = new Map<string, GameCardGame>();
    for (const game of games) {
      if (row.size >= limit) break;
      if (!shown.has(game.slug) && !row.has(game.slug)) row.set(game.slug, game);
    }
    if (row.size < minimum) return [];
    for (const slug of row.keys()) shown.add(slug);
    return [...row.values()];
  }

  // Only Top Picks can repeat a chart entry. Keep #1 through #12 intact.
  const trending = feeds.trending.games.slice(0, ROW_SIZE);
  for (const game of trending) shown.add(game.slug);
  const newest = take(feeds.newest.games);
  const playable = feeds.instant.games.filter((game) =>
    getGamePlayMode({ iframe_url: game.iframe_url || null, external_url: game.external_url || null }) === "embedded"
  );
  // Don't invent a Featured row if no editorial picks remain.
  const featured = picks.some((game) => !shown.has(game.slug))
    ? take([...picks, ...playable], Math.min(ROW_SIZE, picks.length))
    : [];

  const categoryRows: HomeSpotlight[] = [];
  for (const spotlight of spotlights) {
    if (!spotlight) continue;
    const games = take(spotlight.games.filter((game) => game.thumbnail_url), CATEGORY_ROW_SIZE, CATEGORY_ROW_MINIMUM);
    if (games.length) categoryRows.push({ category: spotlight.category, games });
  }

  const instant = take(playable);
  const released = take(feeds.released.games);
  const ranks = new Map(trending.map((game, i) => [game.slug, i + 1]));
  return { newest, trending, featured, categoryRows, instant, released, ranks };
}
