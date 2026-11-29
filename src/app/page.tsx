import type { Metadata } from "next";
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

  // First-screen modules claim covers top-down so the same game never repeats
  // on the first screen: the hero bar (its fallback already reserves the
  // featured picks), then the editorial strip, then the hot ranking, then the
  // fresh rows. The playable, high-view games the bar showcases continue
  // through the deep hot ranks, so dedup only moves a repeat off the page —
  // it never hides a game entirely. A module that would come up empty shows
  // its unfiltered feed instead: one visible repeat beats a missing row.
  const claimed = new Set(topBar.games.map(game => game.slug));
  const featured = pickGames.filter(pick => !claimed.has(pick.slug));
  const featuredShown = featured.length >= 4 ? featured : pickGames;
  for (const pick of featuredShown) claimed.add(pick.slug);
  const trendingPool = feeds.trending.games.filter(game => !claimed.has(game.slug));
  const trending = (trendingPool.length ? trendingPool : feeds.trending.games).slice(0, 12);
  for (const game of trending) claimed.add(game.slug);
  const newest = feeds.newest.games.filter(game => !claimed.has(game.slug)).slice(0, 12);
  for (const game of newest) claimed.add(game.slug);
  const categoryRows = spotlights.flatMap(spotlight => {
    if (!spotlight) return [];
    const games = spotlight.games.filter(game => game.thumbnail_url && !claimed.has(game.slug)).slice(0, 10);
    if (games.length < 8) return [];
    for (const game of games) claimed.add(game.slug);
    return [{ category: spotlight.category, games }];
  });
  // "Playable right here" deliberately skips the claim set: it is the full
  // in-place catalogue, so its overlap with the rows above is the point.
  const released = feeds.released.games.filter(game => !claimed.has(game.slug)).slice(0, 12);

  return (
    <div className="home-page pb-8">
      <div className="container mx-auto px-4 pt-5 md:pt-7">
        <h1 className="sr-only">Discover browser games</h1>
        <HomeTopBar games={topBar.games} />
        <div className="home-rows">
          <HomeRow title="Trending now" browseHref="/trending" games={trending} failed={feeds.trending.failed} />
          <HomePicks games={featuredShown} />
          <HomeRow title="New games" browseHref="/new-games" games={newest} failed={feeds.newest.failed} />
          {categoryRows.map(({ category, games }) => (
            <HomeRow key={category.slug} title={`${category.name} games`} browseHref={`/category/${category.slug}`} games={games} failed={false} />
          ))}
          <HomeRow title="Recently released" browseHref="/recently-released" games={released} failed={feeds.released.failed} />
          <HomeRow title="Playable right here" games={feeds.instant.games} failed={feeds.instant.failed} />
          <GuidesRow />
        </div>
      </div>
    </div>
  );
}
