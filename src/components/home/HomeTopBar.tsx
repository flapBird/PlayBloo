import Image from "next/image";
import Link from "next/link";
import { CoverFallback } from "@/components/games/CoverFallback";
import { shouldBypassImageOptimization } from "@/lib/game-utils";
import type { GameCardGame } from "@/components/games/GameCard";

/**
 * The homepage's top visual anchor, CrazyGames-style: a horizontally
 * scrolling strip of six groups, each one big cover beside a 2×2 of four
 * smaller ones. Cards come from the curated /admin/featured slots (30
 * positions, 6 big + 24 small) with the trending feed filling unset slots —
 * the strip never shrinks or repeats a game. Guides keep out of the first
 * screen; they are a search-engine surface, not a homepage billboard.
 *
 * Big and small cards share one cover-plus-title-strip treatment; the big
 * tile is simply larger and its art loads eagerly (first screen).
 */

const GROUP_SIZE = 5;

function CoverCard({ game, big = false }: { game: GameCardGame; big?: boolean }) {
  return (
    <Link
      href={`/game/${game.slug}`}
      prefetch={false}
      aria-label={`View ${game.title}`}
      title={game.title}
      className={`group relative block overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow] duration-150 hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none ${big ? "home-topbar-big" : "home-topbar-small"}`}
    >
      <span className="absolute inset-0" aria-hidden="true">
        {game.thumbnail_url ? (
          <Image
            src={game.thumbnail_url}
            alt=""
            fill
            loading={big ? "eager" : "lazy"}
            unoptimized={shouldBypassImageOptimization(game.thumbnail_url)}
            className="object-cover transition-transform duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:transform-none"
            sizes={big ? "(max-width: 640px) 60vw, 520px" : "(max-width: 640px) 30vw, 250px"}
          />
        ) : (
          <CoverFallback title={game.title} />
        )}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-end bg-gradient-to-t from-black/80 via-black/35 to-transparent px-2.5 pb-1.5 pt-8" aria-hidden="true"></span>
      <span className={`absolute inset-x-0 bottom-0 truncate px-2.5 pb-1.5 font-bold text-white ${big ? "text-sm md:text-base" : "text-xs"}`}>{game.title}</span>
    </Link>
  );
}

export function HomeTopBar({ games }: { games: GameCardGame[] }) {
  if (!games.length) return null;
  const groups: GameCardGame[][] = [];
  for (let i = 0; i < games.length; i += GROUP_SIZE) groups.push(games.slice(i, i + GROUP_SIZE));

  return (
    <section aria-label="Top picks" className="home-topbar">
      <div className="home-topbar-track">
        {groups.map((group, index) => {
          const [big, ...smalls] = group;
          if (!big) return null;
          return (
            <div className="home-topbar-group" key={index}>
              <CoverCard game={big} big />
              <div className="home-topbar-smalls">
                {smalls.map((game) => <CoverCard key={game.id} game={game} />)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
