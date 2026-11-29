import type { Metadata } from "next";
import { ContinuePlayingRow } from "@/components/home/ContinuePlayingRow";
import { GuidesRow } from "@/components/home/GuidesRow";
import { HomePicks } from "@/components/home/HomePicks";
import { HomeRow } from "@/components/home/HomeRows";
import { HomeTopBar } from "@/components/home/HomeTopBar";
import { getCachedHomePickGames, getHomeContent } from "@/lib/home-feeds";

export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [{ feeds, topBar, spotlights }, pickGames] = await Promise.all([getHomeContent(), getCachedHomePickGames()]);

  const visiblePicks = new Set(topBar.games.slice(0, 10).map(game => game.id));
  const remainingTrending = feeds.trending.games.filter(game => !visiblePicks.has(game.id));
  const trending = (remainingTrending.length ? remainingTrending : feeds.trending.games).slice(0, 12);
  const shown = new Set([...topBar.games, ...trending].map(game => game.id));
  const categoryRows = spotlights.flatMap(spotlight => {
    if (!spotlight) return [];
    const games = spotlight.games.filter(game => game.thumbnail_url && !shown.has(game.id)).slice(0, 10);
    if (games.length < 8) return [];
    for (const game of games) shown.add(game.id);
    return [{ category: spotlight.category, games }];
  });
  // The featured strip skips only the games front-and-center in the hero's
  // first groups, and sinks the ones the trending row already shows to its
  // tail; beyond that it keeps its editorial list. With ~45 locally playable
  // games the picks ARE the popular games, so deduping them any harder would
  // push the favourites off the first screen entirely.
  const heroFront = new Set(topBar.games.slice(0, 10).map(game => game.slug));
  const shownAbove = new Set([...topBar.games, ...trending].map(game => game.slug));
  const featured = pickGames.filter(pick => !heroFront.has(pick.slug));
  const featuredShown = featured.length >= 6
    ? [...featured].sort((a, b) => Number(shownAbove.has(a.slug)) - Number(shownAbove.has(b.slug)))
    : pickGames;

  return (
    <div className="home-page pb-8">
      <div className="container mx-auto px-4 pt-5 md:pt-7">
        <h1 className="sr-only">Discover browser games</h1>
        <ContinuePlayingRow />
        <HomeTopBar games={topBar.games} />
        <div className="home-rows">
          <HomeRow title="Trending now" browseHref="/trending" games={trending} failed={feeds.trending.failed} />
          <HomePicks games={featuredShown} />
          <HomeRow title="New games" browseHref="/new-games" games={feeds.newest.games} failed={feeds.newest.failed} />
          {categoryRows.map(({ category, games }) => (
            <HomeRow key={category.slug} title={`${category.name} games`} browseHref={`/category/${category.slug}`} games={games} failed={false} />
          ))}
          <HomeRow title="Recently released" browseHref="/recently-released" games={feeds.released.games} failed={feeds.released.failed} />
          <HomeRow title="Playable right here" games={feeds.instant.games} failed={feeds.instant.failed} />
          <GuidesRow />
        </div>
      </div>
    </div>
  );
}
