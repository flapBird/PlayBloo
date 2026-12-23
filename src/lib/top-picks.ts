import type { GameCardGame as Card } from "@/components/games/GameCard";
import type { HomeFeeds } from "@/lib/home-feeds";

const EMBEDDED_BONUS = 3;

// Six groups of five. Each begins with a favourite or a trending game.
// 12 long-term favourites, 8 trending, 6 new, 4 discoveries.
const groups = [
  ["popular", "new", "trending", "popular", "discovery"],
  ["trending", "popular", "new", "trending", "popular"],
  ["popular", "discovery", "new", "popular", "trending"],
  ["trending", "popular", "new", "popular", "discovery"],
  ["popular", "new", "trending", "popular", "trending"],
  ["popular", "trending", "discovery", "new", "popular"],
] as const;

export function topPicks(feeds: HomeFeeds, popular: Card[], pins: Map<number, Card>) {
  const chart = new Set(feeds.trending.games.slice(0, 12).map((game) => game.slug));
  const used = new Set([...pins.values()].map((game) => game.slug));
  let overlap = [...used].filter((slug) => chart.has(slug)).length;
  // Keep the newest arrivals visible in New games even if every pool overlaps.
  const latest = new Set(feeds.newest.games.slice(0, 3).map((game) => game.slug));
  const pools = {
    popular,
    trending: feeds.trending.games,
    new: feeds.newest.games,
    discovery: [...feeds.released.games, ...feeds.instant.games.slice(12)],
  };
  const backup = [...popular, ...pools.trending, ...feeds.instant.games, ...pools.new, ...pools.discovery];
  const result: Card[] = [];
  function choose(pool: Card[], relaxed = false) {
    // Spread chart entries across the rail, usually on large covers at
    // positions 1, 6, 16 and 26, instead of repeating four on the first screen.
    const overlapLimit = Math.min(4, 1 + Math.floor((result.length + 5) / 10));
    const previous = result.at(-1)?.categories?.[0]?.slug;
    let best: Card | undefined;
    let bestScore = -Infinity;
    for (let index = 0; index < pool.length; index++) {
      // The on-site bonus is the largest possible adjustment. Once even
      // that cannot beat the current best, the rest of this pool can stop.
      if (EMBEDDED_BONUS - index <= bestScore) break;
      const game = pool[index];
      if (used.has(game.slug)) continue;
      if (!relaxed && (latest.has(game.slug) || (overlap >= overlapLimit && chart.has(game.slug)))) continue;
      // Keep rank significant but give close neighbours with covers, a
      // different genre and an on-site play button a chance to move up.
      const sameGenre = previous && game.categories?.some((category) => category.slug === previous);
      const score = -index + (game.iframe_url ? EMBEDDED_BONUS : 0) - (sameGenre ? 6 : 0) - (game.thumbnail_url ? 0 : 1000);
      if (score > bestScore) { best = game; bestScore = score; }
    }
    return best;
  }
  for (const [index, source] of groups.flat().entries()) {
    const pinned = pins.get(index + 1);
    const game = pinned ?? choose(pools[source]) ?? choose(backup) ?? choose(backup, true);
    if (!game) continue;
    if (!pinned && chart.has(game.slug)) overlap++;
    result.push(game);
    used.add(game.slug);
  }
  return result;
}
