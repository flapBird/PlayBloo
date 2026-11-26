import { HomeRail } from "./HomeRail";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { GameCard, type GameCardGame } from "@/components/games/GameCard";

interface HomeRowProps {
  title: string;
  browseHref?: string;
  games: GameCardGame[];
  failed: boolean;
}

export function HomeRow({ title, browseHref, games, failed }: HomeRowProps) {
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
        <HomeRail label={title}>
          {games.map((game) => (
            <div className="home-row-item" key={game.id}>
              <GameCard game={game} overlayMeta />
            </div>
          ))}
        </HomeRail>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {failed ? "Games could not be loaded. Please try again." : "Games will appear here soon."}
        </p>
      )}
    </section>
  );
}
