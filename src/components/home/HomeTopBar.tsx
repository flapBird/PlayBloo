import Image from "next/image";
import Link from "next/link";
import { ExternalLink, Play } from "lucide-react";
import { CoverFallback } from "@/components/games/CoverFallback";
import { getGamePlayMode, shouldBypassImageOptimization } from "@/lib/game-utils";
import type { GameCardGame } from "@/components/games/GameCard";

/**
 * The homepage's top visual anchor, CrazyGames-style: a horizontally
 * scrolling strip of six groups, each one big cover beside a 2×2 of four
 * smaller ones. Cards come from the curated /admin/featured slots (30
 * positions, 6 big + 24 small) with the trending feed filling unset slots —
 * the strip never shrinks or repeats a game. Guides keep out of the first
 * screen; they are a search-engine surface, not a homepage billboard.
 *
 * The big tile keeps the old featured-lead treatment: a left-side gradient
 * puts the title, category and play-mode chips over the page background so
 * any cover art stays readable underneath.
 */

const GROUP_SIZE = 5;

function SmallCoverCard({ game }: { game: GameCardGame }) {
  return (
    <Link
      href={`/game/${game.slug}`}
      prefetch={false}
      aria-label={`View ${game.title}`}
      title={game.title}
      className="home-topbar-small group relative block overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow] duration-150 hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
    >
      <span className="absolute inset-0" aria-hidden="true">
        {game.thumbnail_url ? (
          <Image
            src={game.thumbnail_url}
            alt=""
            fill
            loading="lazy"
            unoptimized={shouldBypassImageOptimization(game.thumbnail_url)}
            className="object-cover transition-transform duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:transform-none"
            sizes="(max-width: 640px) 30vw, 250px"
          />
        ) : (
          <CoverFallback title={game.title} />
        )}
      </span>
      <span className="absolute inset-x-0 bottom-0 flex items-end bg-gradient-to-t from-black/80 via-black/35 to-transparent px-2.5 pb-1.5 pt-8" aria-hidden="true"></span>
      <span className="absolute inset-x-0 bottom-0 truncate px-2.5 pb-1.5 text-xs font-bold text-white">{game.title}</span>
    </Link>
  );
}

function BigCoverCard({ game }: { game: GameCardGame }) {
  const playMode = getGamePlayMode({
    iframe_url: game.iframe_url || null,
    external_url: game.external_url || null,
    original_game_url: game.original_game_url || null,
    official_website_url: game.official_website_url || null,
  });
  const category = game.categories?.[0]?.name;
  return (
    <Link
      href={`/game/${game.slug}`}
      prefetch={false}
      aria-label={`View ${game.title}`}
      title={game.title}
      className="home-topbar-big group relative block overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow] duration-150 hover:border-primary/60 hover:shadow-[0_10px_30px_rgba(0,0,0,0.25)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
    >
      <span className="absolute inset-0" aria-hidden="true">
        {game.thumbnail_url ? (
          <Image
            src={game.thumbnail_url}
            alt=""
            fill
            unoptimized={shouldBypassImageOptimization(game.thumbnail_url)}
            className="object-cover object-[right_32%]"
            sizes="(max-width: 640px) 60vw, 520px"
          />
        ) : (
          <CoverFallback title={game.title} />
        )}
      </span>
      {/* Text zone keeps the page background so white/dark text stays readable over any art. */}
      <span
        className="absolute inset-0"
        aria-hidden="true"
        style={{ background: "linear-gradient(90deg, var(--background) 22%, color-mix(in srgb, var(--background) 45%, transparent) 46%, transparent 68%)" }}
      />
      <span className="relative z-10 flex h-full flex-col justify-end gap-2 p-4">
        <span className="max-w-[75%] text-lg font-black leading-tight tracking-tight md:text-xl">{game.title}</span>
        <span className="flex flex-wrap items-center gap-1.5">
          {category && <span className="rounded-full border bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">{category}</span>}
          {playMode === "embedded" && (
            <span className="inline-flex items-center gap-1 rounded-full border bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">
              <Play className="h-3 w-3 fill-current" aria-hidden="true" /> Play here
            </span>
          )}
          {playMode === "external" && (
            <span className="inline-flex items-center gap-1 rounded-full border bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">
              <ExternalLink className="h-3 w-3" aria-hidden="true" /> External
            </span>
          )}
        </span>
        <span className="mt-0.5 inline-flex w-fit items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-extrabold text-white transition-colors group-hover:bg-primary/90 md:text-sm">
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          Play now
        </span>
      </span>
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
              <BigCoverCard game={big} />
              <div className="home-topbar-smalls">
                {smalls.map((game) => <SmallCoverCard key={game.id} game={game} />)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
