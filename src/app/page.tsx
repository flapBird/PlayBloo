import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { CategoryIcon } from "@/components/layout/category-icons";
import { getCategoryNav } from "@/lib/category-nav";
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

const shortcuts = ["action", "puzzle", "horror", "simulation", "idle", "strategy", "arcade", "driving", "adventure"];

export default async function HomePage() {
  const [{ feeds, topBar, spotlights }, picks, categories] = await Promise.all([
    getHomeContent(), getHomePickGames(), getCategoryNav(),
  ]);
  // The row order and the "never on screen twice" rule are in composeHomeRows.
  const { newest, trending, featured, categoryRows, instant, released, ranks } = composeHomeRows({ topBar: topBar.games, feeds, spotlights, picks });

  return (
    <div className="home-page pb-8">
      <div className="container mx-auto px-4 pt-3">
        <h1 className="sr-only">Discover browser games</h1>
        <HomeTopBar games={topBar.games} ranks={ranks} />
        <nav className="home-categories" aria-label="Game categories">
          <div>
            {shortcuts.map((slug) => {
              const category = categories.find((item) => item.slug === slug);
              return category && (
                <Link key={slug} href={`/category/${slug}`} prefetch={false}>
                  <CategoryIcon slug={slug} className="size-4" />{category.name}
                </Link>
              );
            })}
          </div>
          <Link href="/category" prefetch={false}>More <ChevronRight className="size-4" /></Link>
        </nav>
        <div className="home-rows">
          {/* New games leads: it is the row that changes from one visit to the next. */}
          <HomeRow variant="new" title="New games" browseHref="/new-games" games={newest} failed={feeds.newest.failed} />
          <HomeRow ranks={ranks} title="Trending now" browseHref="/trending" games={trending} failed={feeds.trending.failed} />
          <HomePicks games={featured} />
          {categoryRows.map(({ category, games }) => (
            <HomeRow key={category.slug} title={`${category.name} games`} browseHref={`/category/${category.slug}`} games={games} failed={false} />
          ))}
          <HomeRow variant="playable" title="Playable right here" browseHref="/search?playMode=embedded" games={instant} failed={feeds.instant.failed} />
          <HomeRow title="Recently released" browseHref="/recently-released" games={released} failed={feeds.released.failed} />
          <GuidesRow />
        </div>
      </div>
    </div>
  );
}
