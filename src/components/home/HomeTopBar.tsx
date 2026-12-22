import { HomeRail } from "./HomeRail";
import Image from "next/image";
import Link from "next/link";
import { CoverFallback } from "@/components/games/CoverFallback";
import { cdnCoverUrl, shouldBypassImageOptimization } from "@/lib/game-utils";
import type { GameCardGame } from "@/components/games/GameCard";
import { Flame } from "lucide-react";

function CoverCard({ game, eager, rank }: { game: GameCardGame; eager: boolean; rank?: number }) {
  return (
    <Link
      href={`/game/${game.slug}`}
      prefetch={false}
      aria-label={`View ${game.title}`}
      aria-description={rank && rank <= 12 ? `Trending #${rank}` : undefined}
      title={game.title}
      className="group relative block min-w-0 overflow-hidden rounded-xl border bg-card transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span className="absolute inset-0" aria-hidden="true">
        {game.thumbnail_url ? (
          <Image
            src={cdnCoverUrl(game.thumbnail_url) || game.thumbnail_url}
            alt=""
            fill
            loading={eager ? "eager" : "lazy"}
            unoptimized={shouldBypassImageOptimization(game.thumbnail_url)}
            className="object-cover object-top transition-transform duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:transform-none"
            sizes="(max-width: 640px) 66vw, 34vw"
          />
        ) : (
          <CoverFallback title={game.title} />
        )}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-end bg-gradient-to-t from-black/80 via-black/35 to-transparent px-2.5 pb-1.5 pt-8" aria-hidden="true"></span>
      {rank && rank <= 12 && (
        <span className="home-chart-position"><Flame aria-hidden="true" className="size-4" />#{rank}</span>
      )}
      <span className="home-topbar-name absolute inset-x-0 bottom-0 truncate font-bold text-white">{game.title}</span>
    </Link>
  );
}

export function HomeTopBar({ games, ranks }: { games: GameCardGame[]; ranks: Map<string, number> }) {
  if (!games.length) return null;
  return (
    <section aria-label="Top picks" className="home-topbar">
      <HomeRail label="top picks" className="home-topbar-track">
        {games.map((game, index) => (
          <CoverCard key={game.id} game={game} eager={index < 6} rank={ranks.get(game.slug)} />
        ))}
      </HomeRail>
    </section>
  );
}
