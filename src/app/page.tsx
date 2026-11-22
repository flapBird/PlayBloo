import type { Metadata } from "next";
import { GuidesRow } from "@/components/home/GuidesRow";
import { HomePicks } from "@/components/home/HomePicks";
import { HomeRows } from "@/components/home/HomeRows";
import { HomeTopBar } from "@/components/home/HomeTopBar";
import { getCachedHomePickGames, getHomeContent } from "@/lib/home-feeds";

export const revalidate = 3600;

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [{ feeds, topBar }, pickGames] = await Promise.all([getHomeContent(), getCachedHomePickGames()]);

  return (
    <div className="home-page pb-8">
      <div className="container mx-auto px-4 pt-5 md:pt-7">
        <section className="home-intro">
          <div className="max-w-2xl">
            <h1 className="home-title">
              Discover your <span className="text-primary">next game.</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              New browser games, ready to play. No download required.
            </p>
          </div>
        </section>

        {/* CrazyGames-style top bar: six curated 1-big-4-small groups (30 slots,
            trending fills unset positions). Discovery rows follow, then the
            editorial "Featured games" strip. Guides stay off the first screen. */}
        <HomeTopBar games={topBar.games} />
        <HomePicks games={pickGames} />
        <HomeRows feeds={feeds} />
        <div className="mt-9">
          <GuidesRow />
        </div>
      </div>
    </div>
  );
}
