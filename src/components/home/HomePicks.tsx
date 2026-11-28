import { HomeRail } from "./HomeRail";
import Image from "next/image";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { CoverFallback } from "@/components/games/CoverFallback";
import { HOME_PICKS } from "@/lib/priority-pages";
import { cdnCoverUrl, shouldBypassImageOptimization } from "@/lib/game-utils";
import type { HomePickGame } from "@/lib/home-feeds";

/**
 * "Featured games" banner under the top bar (CrazyGames-style): the curated
 * editorial picks as a horizontal strip of large covers with their blurb.
 * Curated blurbs come from priority-pages; titles and covers from the
 * catalogue. Stays an editorial module — the top bar handles slot curation,
 * this strip is the week's hand-written recommendations.
 */
export function HomePicks({ games }: { games: HomePickGame[] }) {
  const bySlug = new Map(games.map((game) => [game.slug, game]));
  const picks = HOME_PICKS.flatMap((pick) => {
    const game = bySlug.get(pick.slug);
    return game ? [{ ...game, blurb: pick.blurb }] : [];
  });
  if (!picks.length) return null;

  return (
    <section aria-labelledby="home-picks-heading" className="home-row">
      <div className="home-row-head">
        <h2 id="home-picks-heading" className="home-row-title">
          <Sparkles className="home-row-title-icon" aria-hidden="true" />
          Featured games
        </h2>
        <p className="home-row-note">Hand-picked by the editors</p>
      </div>
      <HomeRail label="featured games">
        {picks.map((pick) => (
          <Link key={pick.slug} href={`/game/${pick.slug}`} prefetch={false} aria-label={`View ${pick.title}`}
            className="home-pick-card group relative flex shrink-0 flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow] duration-150 hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none">
            <span className="relative block aspect-[16/10] overflow-hidden bg-muted" aria-hidden="true">
              {pick.thumbnail_url ? (
                <Image
                  src={cdnCoverUrl(pick.thumbnail_url) || pick.thumbnail_url}
                  alt=""
                  fill
                  loading="lazy"
                  unoptimized={shouldBypassImageOptimization(pick.thumbnail_url)}
                  className="object-cover transition-transform duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:transform-none"
                  sizes="(max-width: 640px) 80vw, 260px"
                />
              ) : (
                <CoverFallback title={pick.title} />
              )}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5 p-3">
              <span className="truncate text-sm font-bold transition-colors group-hover:text-primary">{pick.title}</span>
              {pick.blurb && <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">{pick.blurb}</span>}
            </span>
          </Link>
        ))}
      </HomeRail>
    </section>
  );
}
