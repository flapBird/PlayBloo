import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import { revalidateCatalogChange, revalidateGameMemberships, type RevalidateMode } from "@/lib/game-cache";

export const dynamic = "force-dynamic";

/**
 * Cache invalidation for writes that never pass through the admin routes.
 * The itch imports and reviewed submissions write to the database directly,
 * and the public data caches hold entries for 86400s, so without this call a
 * newly imported game would take a day to reach the homepage and the sitemap.
 *
 * Two callers are accepted: a signed-in admin, and a script holding the
 * signature secret. The signature is an HMAC over a timestamp, derived from
 * the service role key the import scripts already carry (or REVALIDATE_SECRET
 * when set), so enabling this needs no new secret on either side. A signature
 * is good for five minutes, and replaying one only repeats an invalidation.
 *
 *   POST /api/admin/revalidate
 *   x-playbloo-timestamp: <unix ms>
 *   x-playbloo-signature: hex(HMAC_SHA256(secret, "playbloo-revalidate-v1.<timestamp>"))
 *   { "games": ["slug"], "guides": ["topic-slug"], "tags": [], "paths": [], "mode": "stale" }
 */

const SIGNATURE_WINDOW_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 200;
const MAX_ENTRY_LENGTH = 200;

const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._~-]*$/;
const TAG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9:_\-[\]]*$/;
// A page path, the root included.
const PATH_PATTERN = /^\/(?:[A-Za-z0-9\-._~!$&'()*+,;=:@/[\]%]+)?$/;

function signatureSecret(): string {
  return process.env.REVALIDATE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function hasValidSignature(request: NextRequest): boolean {
  const secret = signatureSecret();
  const timestamp = request.headers.get("x-playbloo-timestamp") || "";
  const signature = request.headers.get("x-playbloo-signature") || "";
  if (!secret || !/^\d{13}$/.test(timestamp)) return false;
  if (Math.abs(Date.now() - Number(timestamp)) > SIGNATURE_WINDOW_MS) return false;
  const expected = Buffer.from(
    createHmac("sha256", secret).update(`playbloo-revalidate-v1.${timestamp}`).digest("hex"),
  );
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function entryList(value: unknown, pattern: RegExp): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_ENTRIES) return null;
  const entries: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length > MAX_ENTRY_LENGTH || !pattern.test(item)) return null;
    entries.push(item);
  }
  return entries;
}

interface RevalidateRequest {
  games: string[];
  guides: string[];
  tags: string[];
  paths: string[];
  mode: RevalidateMode;
}

function parseRequest(body: unknown): RevalidateRequest | { error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Expected a JSON object" };
  const source = body as Record<string, unknown>;
  const games = entryList(source.games, SLUG_PATTERN);
  const guides = entryList(source.guides, SLUG_PATTERN);
  const tags = entryList(source.tags, TAG_PATTERN);
  const paths = entryList(source.paths, PATH_PATTERN);
  if (!games || !guides || !tags || !paths) {
    return { error: `Each of games, guides, tags and paths must be an array of at most ${MAX_ENTRIES} valid strings` };
  }
  if (source.mode !== undefined && source.mode !== "stale" && source.mode !== "now") {
    return { error: 'mode must be "stale" or "now"' };
  }
  return { games, guides, tags, paths, mode: source.mode ?? "stale" };
}

export async function POST(request: NextRequest) {
  if (!hasValidSignature(request) && !await getAuthenticatedAdmin()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = parseRequest(await request.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { games, guides, tags, paths, mode } = parsed;

  const dataTags = new Set(tags);
  const pagePaths = new Set(paths);

  // A direct game write can change which games exist, so it reaches the same
  // catalogue-wide entries as publishing through the admin.
  if (games.length) {
    for (const slug of games) pagePaths.add(`/game/${slug}`);
    revalidateCatalogChange(mode);
    // Category and tag pages cache their own lists; a new game stays out of
    // them until those tags are dropped too.
    try {
      await revalidateGameMemberships(games, mode);
    } catch (error) {
      console.error(`Revalidate: could not refresh category tags for ${games.join(",")}: ${(error as Error).message}`);
    }
  }
  if (guides.length) {
    dataTags.add("guides-content");
    for (const path of ["/", "/guides", "/search", "/sitemap.xml"]) pagePaths.add(path);
    for (const slug of guides) pagePaths.add(`/guides/${slug}`);
  }

  for (const tag of dataTags) revalidateTag(tag, mode === "stale" ? "max" : { expire: 0 });
  for (const path of pagePaths) revalidatePath(path);

  return NextResponse.json({
    mode,
    revalidated: { games, guides, tags: [...dataTags], paths: [...pagePaths] },
  });
}
