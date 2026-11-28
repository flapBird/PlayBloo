"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import Image from "next/image";
import { Play, Maximize2, Minimize2, ExternalLink, Gamepad2, Loader2, RotateCcw, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordGameLaunch, trackExternalGameClick } from "@/lib/play-history";
import { shouldBypassImageOptimization } from "@/lib/game-utils";

interface GameIframeProps {
  src: string | null;
  title: string;
  gameId: string;
  slug: string;
  thumbnailUrl?: string | null;
  externalUrl?: string | null;
}

export function GameIframe({ src, title, gameId, slug, thumbnailUrl, externalUrl }: GameIframeProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showIframe, setShowIframe] = useState(false);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [showWakeHint, setShowWakeHint] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showRecovery, setShowRecovery] = useState(false);
  const tracked = useRef(false);
  const iframeLoaded = useRef(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const trackPlay = useCallback(() => {
    if (tracked.current) return;
    tracked.current = true;
    recordGameLaunch({ gameId, slug, title, thumbnailUrl: thumbnailUrl ?? null });
  }, [gameId, slug, title, thumbnailUrl]);

  // Gacha launch links use a fragment so the cached detail page serves both entry points.
  useEffect(() => {
    if (!src?.trim() || window.location.hash !== "#play-now") return;
    const frame = requestAnimationFrame(() => {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      trackPlay();
      setShowIframe(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [src, trackPlay]);

  const showHint = () => {
    setShowWakeHint(true);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setShowWakeHint(false), 3000);
  };

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement === playerRef.current) await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    } else {
      setIsFullscreen(true);
      // Keep the same iframe mounted so entering fullscreen preserves the game.
      await playerRef.current?.requestFullscreen?.().catch(() => {});
    }
    showHint();
  };

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(playerRef.current && document.fullscreenElement === playerRef.current));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // ESC key to exit
  useEffect(() => {
    if (!isFullscreen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.fullscreenElement === playerRef.current) void document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isFullscreen]);

  // Lock body scroll when fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("game-fullscreen");
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove("game-fullscreen");
    };
  }, [isFullscreen]);

  useEffect(() => {
    if (!showIframe) return;
    // Only flag recovery when the iframe document itself never finished loading;
    // a slow engine (game.zip etc.) loading inside a loaded iframe is not an error.
    const timer = setTimeout(() => {
      if (!iframeLoaded.current) { setShowRecovery(true); setIframeLoading(false); }
    }, 15000);
    return () => clearTimeout(timer);
  }, [showIframe, attempt]);

  useEffect(() => () => clearTimeout(hintTimer.current), []);

  const retry = () => {
    iframeLoaded.current = false;
    setIframeLoading(true);
    setShowRecovery(false);
    setAttempt((value) => value + 1);
  };

  const hasEmbeddedGame = Boolean(src?.trim());
  const hasExternalGame = Boolean(externalUrl?.trim());

  // Launch state: merely opening the detail page never counts as a play.
  if (!showIframe) {
    return (
      <div id="play-now" className="mx-auto max-w-5xl scroll-mt-20">
        {/* Same min-height as the iframe player below so the #play-now hash
            auto-launch swap (launch card → player) never shifts the layout. */}
        <section className="grid min-h-[500px] content-center gap-5 rounded-xl border bg-card p-4 sm:p-5 md:min-h-[600px] md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:items-center md:gap-8">
          <div className="relative hidden aspect-[16/10] w-full overflow-hidden sm:block rounded-lg border bg-muted">
              {thumbnailUrl ? (
                <Image
                  src={thumbnailUrl}
                  alt=""
                  fill
                  className="object-cover"
                  // Above-the-fold LCP element on the detail page: preload it
                  // from the document head instead of discovering it mid-parse.
                  priority
                  sizes="(max-width: 768px) calc(100vw - 4rem), 352px"
                  unoptimized={shouldBypassImageOptimization(thumbnailUrl)}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800">
                  <Gamepad2 className="h-16 w-16 text-slate-600" />
                </div>
              )}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">
              {hasEmbeddedGame ? "Instant play" : hasExternalGame ? "External game" : "Play status"}
            </p>
            <h2 className="mt-1.5 text-xl font-black tracking-tight md:text-2xl">
              {hasEmbeddedGame ? "Ready to play in this page" : hasExternalGame ? "Continue to the game site" : "Play link unavailable"}
            </h2>
            <p id="game-launch-note" className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
              {hasEmbeddedGame
                ? `Play ${title} here without a download.`
                : hasExternalGame
                  ? `${title} opens on the game site in a new tab.`
                  : "No working embedded or external play link has been verified yet."}
            </p>
            <button
              onClick={() => {
                if (!hasEmbeddedGame && !hasExternalGame) return;
                trackPlay();
                if (hasEmbeddedGame) setShowIframe(true);
                else if (hasExternalGame) { trackExternalGameClick(gameId); window.open(externalUrl as string, "_blank", "noopener,noreferrer"); }
              }}
              disabled={!hasEmbeddedGame && !hasExternalGame}
              aria-describedby="game-launch-note"
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-extrabold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-white" />
              <span>{hasEmbeddedGame ? "Launch game" : hasExternalGame ? "Open game site" : "Currently unavailable"}</span>
              {!hasEmbeddedGame && hasExternalGame && <ExternalLink className="h-4 w-4" />}
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={isFullscreen ? "" : "mx-auto max-w-5xl"}>
      <div
        ref={playerRef}
        className={
          isFullscreen
            ? "fixed inset-0 z-50 bg-black"
            : "relative rounded-xl overflow-hidden border bg-black"
        }
      >
        {/* Controls */}
        <div className="absolute top-3 right-3 z-20 flex gap-2">
          <Button
            variant="secondary"
            size="icon"
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            onClick={toggleFullscreen}
            className="h-11 w-11 bg-black/80 hover:bg-black/80 text-white border-0"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
        </div>

        {/* Loading spinner - only on initial load */}
        {iframeLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
            <div role="status" className="text-center text-white"><Loader2 className="mx-auto h-8 w-8 animate-spin" /><p className="mt-3 text-sm">Loading game…</p></div>
          </div>
        )}

        {/* Wake hint */}
        {showWakeHint && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="bg-black/70 text-white text-sm px-4 py-2 rounded-full animate-pulse">
              Click the game to continue
            </div>
          </div>
        )}

        <iframe
          key={attempt}
          ref={iframeRef}
          src={src || undefined}
          className={
            isFullscreen
              ? "w-full h-full"
              : "w-full min-h-[500px] md:min-h-[600px]"
          }
          allow="autoplay; fullscreen; gamepad; microphone; camera; clipboard-read; clipboard-write; accelerometer; gyroscope; xr-spatial-tracking"
          allowFullScreen
          title={title}
          onLoad={() => { iframeLoaded.current = true; setIframeLoading(false); }}
          onError={() => { setIframeLoading(false); setShowRecovery(true); }}
        />
      </div>
      {!isFullscreen && (
        <div className="mt-3 space-y-2 rounded-lg border bg-card p-3">
          {showRecovery && <p role="status" className="text-sm text-muted-foreground">Still not seeing a playable game? Try reloading or open the game site.</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={retry}><RotateCcw className="mr-2 h-4 w-4" />Reload game</Button>
            <Button variant="outline" onClick={() => { setShowIframe(false); setIsFullscreen(false); setIframeLoading(true); setShowRecovery(false); }}><ArrowLeft className="mr-2 h-4 w-4" />Back to launch</Button>
            {showRecovery && externalUrl && <a href={externalUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackExternalGameClick(gameId)} className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-bold text-primary">Open game site<ExternalLink className="h-4 w-4" /></a>}
          </div>
        </div>
      )}
    </div>
  );
}
