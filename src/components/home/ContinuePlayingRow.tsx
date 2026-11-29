"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { HomeRail } from "./HomeRail";
import { CoverFallback } from "@/components/games/CoverFallback";
import { LIBRARY_CHANGE_EVENT, getRecentPlays, type RecentPlayRecord } from "@/lib/user-library";
import { cdnCoverUrl, shouldBypassImageOptimization } from "@/lib/game-utils";

/**
 * "Continue playing": the visitor's own last games, first on the homepage
 * (CrazyGames-style resume row). localStorage-driven and rendered client-side
 * only, so first-time visitors — the search majority — render nothing and the
 * homepage stays ISR; returning visitors see their session resume after
 * hydration. Reads the same records as /recently-played and live-updates on
 * library changes.
 */
export function ContinuePlayingRow({ limit = 8 }: { limit?: number }) {
  const subscribe = useCallback((onStoreChange: () => void) => {
    window.addEventListener(LIBRARY_CHANGE_EVENT, onStoreChange);
    window.addEventListener("storage", onStoreChange);
    return () => {
      window.removeEventListener(LIBRARY_CHANGE_EVENT, onStoreChange);
      window.removeEventListener("storage", onStoreChange);
    };
  }, []);
  // The snapshot is a string so reference equality works across getSnapshot
  // calls; empty on the server and for fresh visitors, null-rendering both.
  const playsJson = useSyncExternalStore(
    subscribe,
    () => JSON.stringify(getRecentPlays(limit).filter((play) => play.snapshot)),
    () => "[]",
  );
  const plays = useMemo<RecentPlayRecord[]>(() => JSON.parse(playsJson), [playsJson]);
  // Hovered card + whether its name overflows (long names marquee below the
  // cover, short ones just show). One hovered card at a time.
  const [hovered, setHovered] = useState<{ index: number; run: boolean } | null>(null);

  if (!plays.length) return null;

  return (
    <section className="home-row mb-5" aria-label="Continue playing">
      <div className="home-row-head">
        <Link href="/recently-played" prefetch={false} className="home-row-title-link">
          <h2 className="home-row-title">
            Continue playing
            <ChevronRight className="home-row-title-chevron" aria-hidden="true" />
          </h2>
        </Link>
      </div>
      <HomeRail label="continue playing" className="home-row-track !pb-7">
        {plays.map((play, index) => (
          <Link
            key={play.gameId}
            href={`/game/${play.snapshot!.slug}`}
            prefetch={false}
            aria-label={`Continue playing ${play.snapshot!.title}`}
            className="group relative block w-24 shrink-0 snap-start"
            onMouseEnter={(event) => {
              const inner = event.currentTarget.querySelector("[data-cp-title]");
              // The track is max-content wide by design; overflow is relative
              // to its clipping parent (the 96px title layer).
              setHovered({ index, run: !!inner && inner.getBoundingClientRect().width > (inner.parentElement?.getBoundingClientRect().width ?? 0) + 1 });
            }}
            onMouseLeave={() => setHovered(null)}
          >
            <span className="relative block aspect-square overflow-hidden rounded-xl bg-muted transition-transform duration-150 motion-reduce:transition-none group-hover:scale-[1.03]">
              {play.snapshot!.thumbnailUrl ? (
                <Image
                  src={cdnCoverUrl(play.snapshot!.thumbnailUrl) || play.snapshot!.thumbnailUrl}
                  alt=""
                  fill
                  loading={index < 4 ? "eager" : "lazy"}
                  unoptimized={shouldBypassImageOptimization(play.snapshot!.thumbnailUrl)}
                  className="object-cover"
                  sizes="96px"
                />
              ) : (
                <CoverFallback title={play.snapshot!.title} />
              )}
            </span>
            {/* Hover name, laid out under the cover: the rail's extra bottom
                padding keeps it inside the scroll box. Long names loop a
                seamless marquee; short ones simply show. */}
            <span
              className={`pointer-events-none absolute inset-x-0 top-full mt-1.5 overflow-hidden text-xs font-semibold text-muted-foreground transition-opacity duration-150 motion-reduce:transition-none ${hovered?.index === index ? "opacity-100" : "opacity-0"}`}
            >
              <span
                data-cp-title
                data-run={hovered?.index === index && hovered.run ? "true" : undefined}
                className="cp-marquee-track"
              >
                <span className="whitespace-nowrap">{play.snapshot!.title}</span>
                {hovered?.index === index && hovered.run && (
                  <span aria-hidden="true" className="whitespace-nowrap">{play.snapshot!.title}</span>
                )}
              </span>
            </span>
          </Link>
        ))}
      </HomeRail>
    </section>
  );
}
