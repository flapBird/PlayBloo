import type { Metadata } from "next";
import { GuidesRow } from "@/components/home/GuidesRow";
import { HomePicks } from "@/components/home/HomePicks";
import { HomeRow } from "@/components/home/HomeRows";
import { HomeTopBar } from "@/components/home/HomeTopBar";
import { getHomeContent, getHomePickGames } from "@/lib/home-feeds";
import { composeHomeRows } from "@/lib/home-layout";

export const revalidate = 7200;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [{ feeds, topBar, spotlights }, picks] = await Promise.all([getHomeContent(), getHomePickGames()]);
  // The row order and the "never on screen twice" rule are in composeHomeRows.
  const { newest, trending, featured, categoryRows } = composeHomeRows({ topBar: topBar.games, feeds, spotlights, picks });

  return (
    <div className="home-page pb-8">
      <div className="container mx-auto px-4 pt-5 md:pt-3">
        <h1 className="sr-only">Discover browser games</h1>
        <HomeTopBar games={topBar.games} />
        <div className="home-rows">
          {/* New games leads: it is the row that changes from one visit to the next. */}
          <HomeRow title="New games" browseHref="/new-games" games={newest} failed={feeds.newest.failed} />
          <HomeRow title="Trending now" browseHref="/trending" games={trending} failed={feeds.trending.failed} />
          <HomePicks games={featured} />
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
