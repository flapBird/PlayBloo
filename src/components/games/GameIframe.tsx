"use client";

import { useRef, useState, useEffect, useCallback, type ReactNode } from "react";
import Image from "next/image";
import { Play, Maximize2, Minimize2, ExternalLink, Gamepad2, Loader2, RotateCcw, Expand, Shrink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recordGameLaunch, trackExternalGameClick } from "@/lib/play-history";
import { shouldBypassImageOptimization } from "@/lib/game-utils";
import { FavoriteButton } from "@/components/games/FavoriteButton";
import { ShareButton } from "@/components/games/ShareButton";

interface GameIframeProps {
  src: string | null;
  title: string;
  gameId: string;
  slug: string;
  thumbnailUrl?: string | null;
  externalUrl?: string | null;
  clickToLoad?: boolean | null;
  children?: ReactNode;
}

// Heavy WebGL builds stay unloaded until Play is pressed. Auto-loading them keeps a
// renderer's main thread busy for 15+ seconds (PageSpeed mobile, 2026-12-28: 80 ms of
// blocking with the overlay on Skittering Pines, 15.7 s without it on Eyebrow Salon
// Simulator), and Search Console's URL inspection failed on the auto-loading page.
// Since 2026-12-29 the overlay is driven by games.click_to_load (migration 00017,
// editable in the admin game editor), so marking a heavy game no longer needs a
// code change. This set remains a fallback for slugs flagged before the column
// existed and for the window before the migration is applied.
// The initial value depends on props only, so server markup and hydration agree.
const CLICK_TO_LOAD_GAMES = new Set(["skittering-pines", "eyebrow-salon-simulator", "muterin-jakarta"]);

export function GameIframe({ src, title, gameId, slug, thumbnailUrl, externalUrl, clickToLoad, children }: GameIframeProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  // "Fill window": the player breaks out of the page column and takes the whole
  // content canvas below the header. Unlike native fullscreen the page keeps
  // scrolling, so the description stays readable — the player simply scrolls
  // away with it instead of being pinned over the page.
  const [isTheater, setIsTheater] = useState(false);
  const [started, setStarted] = useState(!(clickToLoad ?? CLICK_TO_LOAD_GAMES.has(slug)));
  const [iframeLoading, setIframeLoading] = useState(true);
  const [showWakeHint, setShowWakeHint] = useState(false);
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

  // Reload the embedded game by remounting the iframe (bump `key`). The game
  // keeps its own state, so a fresh frame is the reliable way to restart it.
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => {
    iframeLoaded.current = false;
    setIframeLoading(true);
    setShowRecovery(false);
    setReloadKey((value) => value + 1);
  }, []);

  useEffect(() => {
    if (started && src?.trim()) trackPlay();
  }, [src, started, trackPlay]);

  const showHint = () => {
    if (!started) return;
    setShowWakeHint(true);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setShowWakeHint(false), 3000);
  };

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement === playerRef.current) await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    } else {
      // Native fullscreen covers the whole window and the page cannot scroll, so
      // the two modes are mutually exclusive.
      setIsTheater(false);
      setIsFullscreen(true);
      // Keep the same iframe mounted so entering fullscreen preserves the game.
      await playerRef.current?.requestFullscreen?.().catch(() => {});
    }
    showHint();
  };

  const toggleTheater = async () => {
    if (!isTheater) {
      // Leaving native fullscreen first: the breakout layout is meaningless
      // while the browser paints only the player's subtree.
      if (document.fullscreenElement === playerRef.current) await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
    setIsTheater((value) => !value);
    showHint();
  };

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(Boolean(playerRef.current && document.fullscreenElement === playerRef.current));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // ESC exits whichever of the two player modes is active
  useEffect(() => {
    if (!isFullscreen && !isTheater) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.fullscreenElement === playerRef.current) void document.exitFullscreen().catch(() => {});
        setIsFullscreen(false);
        setIsTheater(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isFullscreen, isTheater]);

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

  // Reserving the filled player's space reflows the page, and the browser's
  // scroll anchoring answers that by jumping down. The player sits at the top of
  // the page, so the filled layout is only in the right place from there.
  const wasTheater = useRef(false);
  useEffect(() => {
    if (isTheater) {
      wasTheater.current = true;
      if (!isFullscreen) window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    if (wasTheater.current) {
      wasTheater.current = false;
      // Back to the in-page layout: keep the player in view instead of leaving
      // the visitor scrolled past a page that just got shorter.
      const player = playerRef.current;
      if (player) window.scrollTo({ top: Math.max(0, player.getBoundingClientRect().top + window.scrollY - 64), behavior: "auto" });
    }
  }, [isTheater, isFullscreen]);

  useEffect(() => {
    if (!started || !src?.trim()) return;
    // Only flag recovery when the iframe document itself never finished loading;
    // a slow engine (game.zip etc.) loading inside a loaded iframe is not an error.
    const timer = setTimeout(() => {
      if (!iframeLoaded.current) { setShowRecovery(true); setIframeLoading(false); }
    }, 15000);
    return () => clearTimeout(timer);
  }, [src, started]);

  useEffect(() => () => clearTimeout(hintTimer.current), []);

  const hasEmbeddedGame = Boolean(src?.trim());
  const hasExternalGame = Boolean(externalUrl?.trim());

  if (!hasEmbeddedGame) {
    return (
      <div id="play-now" className="scroll-mt-20">
        <section className="grid gap-5 rounded-t-xl border bg-card p-4 sm:p-5 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:items-center md:gap-8">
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
              {hasExternalGame ? "External game" : "Play status"}
            </p>
            <h2 className="mt-1.5 text-xl font-black tracking-tight md:text-2xl">
              {hasExternalGame ? "Continue to the game site" : "Play link unavailable"}
            </h2>
            <p id="game-launch-note" className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
              {hasExternalGame
                ? // The title is rendered as the page h1 right below; repeating
                  // it here made long names dominate the launch card.
                  "Opens on the game site in a new tab."
                : "No working embedded or external play link has been verified yet."}
            </p>
            <button
              onClick={() => {
                if (hasExternalGame) { trackExternalGameClick(gameId); window.open(externalUrl as string, "_blank", "noopener,noreferrer"); }
              }}
              disabled={!hasExternalGame}
              aria-describedby="game-launch-note"
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-extrabold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-white" />
              <span>{hasExternalGame ? "Open game site" : "Currently unavailable"}</span>
              {hasExternalGame && <ExternalLink className="h-4 w-4" />}
            </button>
          </div>
        </section>
        <div className="flex flex-wrap items-center gap-2 border-t bg-card p-3">
          {children && <div className="min-w-0 basis-full sm:flex-1">{children}</div>}
          <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
            <FavoriteButton gameId={gameId} gameTitle={title} compact className="h-9 w-9 rounded-md border border-input bg-background shadow-sm hover:text-primary" />
            <ShareButton gameTitle={title} slug={slug} compact className="h-9 w-9 rounded-md border border-input bg-background shadow-sm hover:text-primary" />
          </div>
        </div>
      </div>
    );
  }

  // The header is 4rem tall (plus its 1px border) and sticky, and the page adds
  // 1.5rem of top padding; below those the player owns the rest of the window.
  // `100dvh` keeps mobile browser chrome from clipping the toolbar.
  const theaterHeight = "calc(100dvh - 4rem - 1px - 1.5rem)";

  return (
    // `data-player-fill` reflows the page grid (see globals.css): the player spans
    // the whole content canvas and the right column drops below it instead of
    // being covered. The negative margins cancel the column's padding so the
    // player runs edge to edge, and the height reserves the filled player's space
    // in flow, which keeps the rest of the page scrollable below it.
    <div
      data-player-fill={isTheater && !isFullscreen ? "" : undefined}
      className={isTheater && !isFullscreen ? "-mx-4 sm:-mx-8" : undefined}
      style={isTheater && !isFullscreen ? { height: theaterHeight } : undefined}
    >
      <div
        className={
          isFullscreen
            ? ""
            : isTheater
              ? "flex h-full flex-col bg-black"
              : "overflow-hidden rounded-xl border bg-black"
        }
      >
        <div
          ref={playerRef}
          className={
            isFullscreen
              ? "fixed inset-0 z-50 bg-black"
              : isTheater
                ? "relative min-h-0 flex-1 bg-black"
                : "relative bg-black"
          }
        >
          {isFullscreen && (
            <div className="absolute top-3 right-3 z-20">
              <Button
                variant="secondary"
                size="icon"
                aria-label="Exit fullscreen"
                title="Exit fullscreen"
                onClick={toggleFullscreen}
                className="h-11 w-11 bg-black/80 hover:bg-black/80 text-white border-0"
              >
                <Minimize2 className="h-4 w-4" />
              </Button>
            </div>
          )}

          {started && iframeLoading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
              <div role="status" className="text-center text-white"><Loader2 className="mx-auto h-8 w-8 animate-spin" /><p className="mt-3 text-sm">Loading game…</p></div>
            </div>
          )}

          {showWakeHint && (
            <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
              <div className="bg-black/70 text-white text-sm px-4 py-2 rounded-full animate-pulse">
                Click the game to continue
              </div>
            </div>
          )}

          {started ? (
            <iframe
              key={reloadKey}
              ref={iframeRef}
              src={src || undefined}
              className={
                isFullscreen
                  ? "absolute inset-0 h-full w-full"
                  : isTheater
                    ? "block h-full w-full"
                    : "block aspect-video min-h-[420px] w-full"
              }
              allow="autoplay; fullscreen; gamepad; microphone; camera; clipboard-read; clipboard-write; web-share; accelerometer; gyroscope; xr-spatial-tracking"
              allowFullScreen
              title={title}
              onLoad={() => { iframeLoaded.current = true; setIframeLoading(false); }}
              onError={() => { setIframeLoading(false); setShowRecovery(true); }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setStarted(true)}
              aria-label={`Play ${title}`}
              className={`group relative flex w-full cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white ${
                isFullscreen || isTheater ? "h-full" : "aspect-video sm:min-h-[420px]"
              }`}
            >
              {thumbnailUrl && (
                <Image src={thumbnailUrl} alt="" fill unoptimized loading="eager" className="object-cover opacity-65" />
              )}
              <span className="relative inline-flex items-center gap-2 rounded-full bg-primary px-8 py-3 text-lg font-bold text-primary-foreground shadow-lg motion-safe:transition-transform motion-safe:group-hover:scale-105">
                <Play className="size-5 fill-current" /> Play
              </span>
            </button>
          )}
        </div>
        {!isFullscreen && (
          <div className={isTheater ? "shrink-0 space-y-2 border-t bg-card px-3 py-2" : "space-y-2 border-t bg-card p-3"}>
            <div className="flex flex-wrap items-center gap-2">
              {children && <div className="min-w-0 basis-full sm:flex-1">{children}</div>}
              <div className="flex shrink-0 items-center gap-2 sm:gap-1.5">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Reload game"
                  title="Reload game"
                  onClick={reload}
                  disabled={!started}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <FavoriteButton gameId={gameId} gameTitle={title} compact className="h-9 w-9 rounded-md border border-input bg-background shadow-sm hover:text-primary" />
                <ShareButton gameTitle={title} slug={slug} compact className="h-9 w-9 rounded-md border border-input bg-background shadow-sm hover:text-primary" />
                {/* Fills the window without leaving the page: the rest of the page
                    stays scrollable below the player. */}
                <Button
                  variant={isTheater ? "default" : "outline"}
                  size="icon"
                  aria-label={isTheater ? "Exit window view" : "Fill window"}
                  aria-pressed={isTheater}
                  title={isTheater ? "Exit window view (Esc)" : "Fill window"}
                  onClick={toggleTheater}
                >
                  {isTheater ? <Shrink className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
                </Button>
                {/* Fullscreen sits last, where player controls conventionally live. */}
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Enter fullscreen"
                  title="Enter fullscreen"
                  onClick={toggleFullscreen}
                >
                  <Maximize2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {showRecovery && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="status" className="text-sm text-muted-foreground">Still not seeing a playable game? Try reloading the page or open the game site.</p>
                {externalUrl && <a href={externalUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackExternalGameClick(gameId)} className="inline-flex min-h-11 items-center gap-2 px-3 text-sm font-bold text-primary">Open game site<ExternalLink className="h-4 w-4" /></a>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
