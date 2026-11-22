import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { GameCard, type GameCardGame } from "@/components/games/GameCard";
import type { HomeFeeds } from "@/lib/home-feeds";

/**
 * Homepage discovery as horizontal rows (one row per ranking) instead of
 * tabs: every module is server-rendered into the homepage HTML and visible
 * by scrolling. Row titles are the module's only browse entry — CrazyGames
 * style, big and clickable, linking straight to the landing page (the old
 * top-right "Browse all" is gone). The playable row is the exception: the
 * whole in-place collection fits in one strip, so its title stays plain text.
 */

const ROW_DISPLAY = 12;

interface HomeRowProps {
  title: string;
  browseHref?: string;
  dateField?: "added" | "released";
  games: GameCardGame[];
  failed: boolean;
}

function HomeRow({ title, browseHref, dateField = "added", games, failed }: HomeRowProps) {
  return (
    <section className="home-row" aria-label={title}>
      <div className="home-row-head">
        {browseHref ? (
          <Link href={browseHref} prefetch={false} className="home-row-title-link group/title">
            <h2 className="home-row-title">
              {title}
              <ChevronRight className="home-row-title-chevron" aria-hidden="true" />
            </h2>
          </Link>
        ) : (
          <h2 className="home-row-title">{title}</h2>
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
      <HomeRow title="New games" browseHref="/new-games" games={feeds.newest.games} failed={feeds.newest.failed} />
      <HomeRow title="Trending now" browseHref="/trending" games={feeds.trending.games.slice(0, ROW_DISPLAY)} failed={feeds.trending.failed} />
      <HomeRow title="Recently released" browseHref="/recently-released" dateField="released" games={feeds.released.games} failed={feeds.released.failed} />
      <HomeRow title="Playable right here" games={feeds.instant.games} failed={feeds.instant.failed} />
    </div>
  );
}
