import { getGamePlayMode } from "@/lib/game-utils";
import type { HomeFeeds } from "@/lib/home-feeds";
import type { GameCardGame } from "@/components/games/GameCard";
import type { Category } from "@/lib/types";

/**
 * What the homepage rows show, and in what order: New games, Trending now,
 * then Featured games, followed by the category rows.
 *
 * The first three rows never show a game twice. Each leaves out what the rows
 * above it already show, starting with the covers of the top bar that are
 * visible before it scrolls. The catalogue of games that run on PlayBloo is
 * small, so without this the Trending and Featured rows would be mostly the
 * same games (2026-12-13: 8 of the 12 picks). The category rows keep to the
 * rule they have always had; see `composeHomeRows`.
 */

/** A category shown as a homepage row, with the games it would show. */
export interface HomeSpotlight {
  category: Pick<Category, "id" | "name" | "slug">;
  games: GameCardGame[];
}

export interface HomeRows {
  newest: GameCardGame[];
  trending: GameCardGame[];
  /** The editors' picks still to be seen, with stand-ins after them. */
  featured: GameCardGame[];
  /** The category rows that still have enough games once everything above them is left out. */
  categoryRows: HomeSpotlight[];
}

/** Cards in the New games and Trending now rows. */
const ROW_SIZE = 12;
/** Games in a category row, and the fewest it needs to be worth showing. */
const CATEGORY_ROW_SIZE = 10;
const CATEGORY_ROW_MINIMUM = 8;
/** Covers of the top bar that are on screen before it scrolls: its first two groups of five. */
const TOPBAR_ON_SCREEN = 10;

const slugsOf = (games: GameCardGame[]) => new Set(games.map((game) => game.slug));

/** Whether a game can be played without leaving the site. */
const runsOnPlayBloo = (game: GameCardGame) =>
  getGamePlayMode({ iframe_url: game.iframe_url || null, external_url: game.external_url || null }) === "embedded";

/** The first `count` games whose slug is not in `skip`. */
function leavingOut(games: GameCardGame[], skip: Set<string>, count = Infinity): GameCardGame[] {
  return games.filter((game) => !skip.has(game.slug)).slice(0, count);
}

/**
 * The picks that are not on screen yet, in the editors' order, followed by
 * stand-ins so that the strip stays as long as the editors' list was. The
 * stand-ins are the most played games that run on PlayBloo and are not on
 * screen yet either. Nothing on the page tells them from the picks: the
 * strip is simply games worth featuring, in the same cards as every row.
 */
function featuredStrip(picks: GameCardGame[], playable: GameCardGame[], above: Set<string>): GameCardGame[] {
  const kept = picks.filter((game) => !above.has(game.slug));
  if (!kept.length) return [];
  // Filter first and cut to length after: a game that cannot run on PlayBloo
  // must not use up the place of one that can.
  const chosen = slugsOf(kept);
  return [
    ...kept,
    ...playable
      .filter((game) => !above.has(game.slug) && !chosen.has(game.slug) && runsOnPlayBloo(game))
      .slice(0, picks.length - kept.length),
  ];
}

export function composeHomeRows({ topBar, feeds, spotlights, picks }: {
  topBar: GameCardGame[];
  feeds: HomeFeeds;
  spotlights: Array<HomeSpotlight | null>;
  /** The editors' list for the Featured games strip. */
  picks: GameCardGame[];
}): HomeRows {
  const onScreen = new Set(topBar.slice(0, TOPBAR_ON_SCREEN).map((game) => game.slug));

  const newest = leavingOut(feeds.newest.games, onScreen, ROW_SIZE);
  const trending = leavingOut(feeds.trending.games, new Set([...onScreen, ...slugsOf(newest)]), ROW_SIZE);
  const featured = featuredStrip(picks, feeds.instant.games, new Set([...onScreen, ...slugsOf(newest), ...slugsOf(trending)]));

  // The category rows keep to the rule they have always had: nothing from the
  // whole top bar or the trending row, and at least eight games left.
  const shown = new Set([...topBar.map((game) => game.slug), ...slugsOf(trending)]);
  const categoryRows: HomeSpotlight[] = [];
  for (const spotlight of spotlights) {
    if (!spotlight) continue;
    const games = spotlight.games
      .filter((game) => game.thumbnail_url && !shown.has(game.slug))
      .slice(0, CATEGORY_ROW_SIZE);
    if (games.length < CATEGORY_ROW_MINIMUM) continue;
    for (const game of games) shown.add(game.slug);
    categoryRows.push({ category: spotlight.category, games });
  }
  return { newest, trending, featured, categoryRows };
}
