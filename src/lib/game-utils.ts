import type { Game, GamePlayMode, GameSource } from "@/lib/types";
import { NEW_GAME_BADGE_DAYS, UPDATED_GAME_BADGE_DAYS } from "@/lib/constants";

type PlayableGame = Pick<Game, "iframe_url" | "external_url"> &
  Partial<Pick<Game, "original_game_url" | "official_website_url">>;

export function getGamePlayMode(game: PlayableGame): GamePlayMode {
  if (game.iframe_url?.trim()) return "embedded";
  if (game.external_url?.trim() || game.original_game_url?.trim() || game.official_website_url?.trim()) return "external";
  return "unavailable";
}

export function getExternalGameUrl(game: PlayableGame): string | null {
  const value = game.external_url?.trim() || game.original_game_url?.trim() || game.official_website_url?.trim() || null;
  return isSafeWebUrl(value) ? value : null;
}

export function isSafeWebUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function isDateWithinDays(value: string | null | undefined, days: number): boolean {
  if (!value) return false;
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return false;
  const age = Date.now() - timestamp;
  return age >= 0 && age <= days * 24 * 60 * 60 * 1000;
}

export function getDiscoveryStatusBadge(game: Partial<Pick<Game, "is_trending" | "added_at" | "created_at" | "last_updated_at">>): "TRENDING" | "NEW" | "UPDATED" | null {
  if (game.is_trending) return "TRENDING";
  if (isDateWithinDays(game.added_at || game.created_at, NEW_GAME_BADGE_DAYS)) return "NEW";
  if (isDateWithinDays(game.last_updated_at, UPDATED_GAME_BADGE_DAYS)) return "UPDATED";
  return null;
}

/**
 * All remote game art is served unoptimized. Vercel bills Image Transformations
 * per unique (image, width) pair — hundreds of covers across the responsive
 * widths exhaust the Hobby quota, and once exhausted every new transformation
 * 402s and renders as a broken image. The hosts we mirror to (itch CDN,
 * Supabase, Steam CDN) already serve reasonably sized assets, so the optimizer
 * adds little. Since October 11, 2026 next.config.ts disables the optimizer
 * globally (images.unoptimized), so local /public images are unoptimized too;
 * this function remains for its existing call sites.
 */
export function shouldBypassImageOptimization(value: string | null | undefined): boolean {
  if (!value) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Game covers are mirrored from Supabase Storage to the R2 bucket behind
 * cdn.playbloo.net (scripts/migrate-covers-to-r2.mjs). Supabase serves them
 * with `cache-control: private, no-cache`, so every page view re-fetches every
 * cover from the origin and RUM shows the cover as a 3-7s LCP element; the R2
 * copies carry `public, max-age=86400` and sit on the Cloudflare edge.
 *
 * The DB keeps its Supabase URLs — this rewrite happens at render time, only
 * for URLs whose object the mirror script has uploaded (extension-normalised
 * to .webp: .png/.jpg/.jpeg sources are re-encoded, everything else passes
 * through with its original key). A Supabase cover that has never been
 * mirrored must not be rewritten, so new covers must either be pasted as
 * cdn.playbloo.net URLs directly or mirrored before they go live.
 */
const SUPABASE_COVER_MARKER = "/storage/v1/object/public/game-media/covers/";
const CDN_COVER_BASE = "https://cdn.playbloo.net/covers/";

export function cdnCoverUrl(value: string | null | undefined): string | null | undefined {
  if (!value) return value;
  const index = value.indexOf(SUPABASE_COVER_MARKER);
  if (index === -1) return value;
  const rest = value.slice(index + SUPABASE_COVER_MARKER.length).split("?")[0].split("#")[0];
  if (!rest) return value;
  return `${CDN_COVER_BASE}${rest.replace(/\.(png|jpe?g)$/i, ".webp")}`;
}

export function parseSourcesText(value: string | null | undefined): GameSource[] {
  return (value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [type, url, verifiedAt] = line.split("|").map((part) => part.trim());
      return { type, url, verifiedAt: verifiedAt || null };
    })
    .filter((source) => Boolean(source.type) && isSafeWebUrl(source.url));
}

export function formatSourcesText(sources: GameSource[] | null | undefined): string {
  return (Array.isArray(sources) ? sources : [])
    .map((source) => [source.type, source.url, source.verifiedAt || ""].join(" | "))
    .join("\n");
}
