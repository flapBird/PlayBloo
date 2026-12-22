import { HomeRail } from "./HomeRail";
import Link from "next/link";
import { ChevronRight, Flame, Play } from "lucide-react";
import { GameCard, type GameCardGame } from "@/components/games/GameCard";

interface HomeRowProps {
  title: string;
  browseHref?: string;
  games: GameCardGame[];
  failed: boolean;
  variant?: "new" | "playable";
  ranks?: Map<string, number>;
}

export function HomeRow({ title, browseHref, games, failed, variant, ranks }: HomeRowProps) {
  if (!games.length && !failed) return null;
  return (
    <section className="home-row" aria-label={title}>
      <div className="home-row-head">
        {browseHref ? (
          <Link href={browseHref} prefetch={false} className="home-row-title-link group/title">
            <h2 className="home-row-title">
              {ranks && <Flame className="size-5 text-orange-500" aria-hidden="true" />}
              {variant === "playable" && <Play className="size-4 fill-current text-emerald-500" aria-hidden="true" />}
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
            <div className="home-row-item relative" key={game.id}>
              <GameCard game={game} overlayMeta hideStatus={Boolean(variant || ranks)} />
              {ranks && <span className="home-chart-position">#{ranks.get(game.slug)}</span>}
            </div>
          ))}
        </HomeRail>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          Games could not be loaded. Please try again.
        </p>
      )}
    </section>
  );
}
