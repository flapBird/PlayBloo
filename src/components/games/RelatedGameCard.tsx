import Link from "next/link";
import { ExternalLink, Play } from "lucide-react";
import type { GameCardGame } from "@/components/games/GameCard";
import { getGamePlayMode } from "@/lib/game-utils";
import { CoverFallback } from "@/components/games/CoverFallback";
import { GameCover } from "@/components/games/GameCover";

interface RelatedGameCardProps {
  game: GameCardGame & { recommendationReason?: string };
}

export function RelatedGameCard({ game }: RelatedGameCardProps) {
  const playMode = getGamePlayMode({
    iframe_url: game.iframe_url || null,
    external_url: game.external_url || null,
    original_game_url: game.original_game_url || null,
  });

  return (
    <Link href={`/game/${game.slug}`} prefetch={false} className="group block min-w-0">
      <span className="relative block aspect-[2/1] overflow-hidden rounded-lg border border-border/60 bg-muted">
        {game.thumbnail_url ? (
          <GameCover
            src={game.thumbnail_url}
            width={640}
            height={320}
            className="transition-transform duration-200 group-hover:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover:transform-none"
            sizes="(max-width: 1024px) 45vw, 180px"
          />
        ) : (
          <CoverFallback title={game.title} />
        )}
        {playMode === "embedded" && (
          <span
            title="Playable right here"
            className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white"
          >
            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
          </span>
        )}
        {playMode === "external" && (
          <span
            title="Opens on the game site"
            className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white"
          >
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </span>
        )}
      </span>
      <strong className="mt-2 line-clamp-2 block text-xs font-bold leading-4 transition-colors group-hover:text-primary" title={game.title}>
        {game.title}
      </strong>
    </Link>
  );
}
