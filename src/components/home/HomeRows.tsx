import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GameCard, type GameCardGame } from "@/components/games/GameCard";
import type { HomeFeeds } from "@/lib/home-feeds";

/**
 * Homepage discovery as horizontal rows (one row per ranking) instead of
 * tabs: every module is server-rendered into the homepage HTML and visible
 * by scrolling, and each row's "Browse all" hands deep browsing to the
 * module's indexable landing page. The playable row is the exception — the
 * whole in-place collection fits in one strip, so it carries no browse link.
 */

interface HomeRowProps {
  title: string;
  browseHref?: string;
  browseLabel?: string;
  dateField?: "added" | "released";
  games: GameCardGame[];
  failed: boolean;
}

function HomeRow({ title, browseHref, browseLabel, dateField = "added", games, failed }: HomeRowProps) {
  return (
    <section className="home-row" aria-label={title}>
      <div className="home-row-head">
        <h2>{title}</h2>
        {browseHref && browseLabel && (
          <Link href={browseHref} prefetch={false} className="home-row-browse">
            Browse all {browseLabel}<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
      {games.length ? (
        <div className="home-row-track">
          {games.map((game, index) => (
            <div className="home-row-item" key={game.id}>
              <GameCard game={game} eagerImage={index < 4} showDate={dateField === "released"} dateField={dateField} />
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {failed ? "Games could not be loaded. Please try again." : "Games will appear here soon."}
        </p>
      )}
    </section>
  );
}

export function HomeRows({ feeds }: { feeds: HomeFeeds }) {
  return (
    <div className="home-rows">
      <HomeRow title="New games" browseHref="/new-games" browseLabel="new games" games={feeds.newest.games} failed={feeds.newest.failed} />
      <HomeRow title="Trending now" browseHref="/trending" browseLabel="trending games" games={feeds.trending.games} failed={feeds.trending.failed} />
      <HomeRow title="Recently released" browseHref="/recently-released" browseLabel="recently released games" dateField="released" games={feeds.released.games} failed={feeds.released.failed} />
      <HomeRow title="Playable right here" games={feeds.instant.games} failed={feeds.instant.failed} />
    </div>
  );
}
