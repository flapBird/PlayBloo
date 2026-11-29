"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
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

  if (!plays.length) return null;

  return (
    <section className="home-row" aria-label="Continue playing">
      <div className="home-row-head">
        <Link href="/recently-played" prefetch={false} className="home-row-title-link">
          <h2 className="home-row-title">
            Continue playing
            <ChevronRight className="home-row-title-chevron" aria-hidden="true" />
          </h2>
        </Link>
      </div>
      <HomeRail label="continue playing">
        {plays.map((play, index) => (
          <Link
            key={play.gameId}
            href={`/game/${play.snapshot!.slug}`}
            prefetch={false}
            aria-label={`Continue playing ${play.snapshot!.title}`}
            className="group block w-[7.25rem] shrink-0 snap-start"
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
                  sizes="116px"
                />
              ) : (
                <CoverFallback title={play.snapshot!.title} />
              )}
            </span>
            <span className="mt-1 block truncate text-xs font-semibold text-muted-foreground transition-colors group-hover:text-foreground">
              {play.snapshot!.title}
            </span>
          </Link>
        ))}
      </HomeRail>
    </section>
  );
}
