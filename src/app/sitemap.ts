import { MetadataRoute } from "next";
import { unstable_cache } from "next/cache";
import { getGuidesSitemap } from "@/lib/guides";
import { getCachedCatalog, type Membership } from "@/lib/catalog";
import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";
import { recordMetric, startTimer } from "@/lib/metrics";
import { MIN_INDEXABLE_CATEGORY_GAMES, MIN_INDEXABLE_SERIES_GAMES, SITE_URL } from "@/lib/constants";

// The route and its own data cache share one TTL. The catalogue read below is
// tagged separately, but its 86400s no longer drags this route down with it.
export const revalidate = 86400;

type SitemapGame = { slug: string; updated_at: string };
type SitemapLevel = { slug: string; updated_at: string; game_slug: string };
type RawSitemapLevel = { slug: string; updated_at: string; games: unknown };

// Sitemap coverage (2026-12-07). The 2026-11-12 curation kept only the
// Search-Console-indexed games plus games with view_count >= 3 (and, since
// 2026-11-18, every playable embedded game) because the old all-pages
// sitemap spent crawl budget on hundreds of zero-view pages. Views have
// since accumulated: 318 of the 320 published games clear that threshold,
// so the traffic filter withheld just 2 pages. The sitemap now lists every
// published game, every indexable category page, series pages, every guides
// hub / topic / article and the static pages. /gacha, /tools/*, /submit-game
// and tag pages stay out even though they remain live and crawlable via
// internal links. Walkthrough pages (/game/<slug>/level/<level>) are listed
// again since 2026-12-19: they are added by hand in the admin, so the table
// holds curated guides rather than the bulk that once crowded it, and for a
// game people search for by level they are the pages that answer.

// games hits the same 1000-row PostgREST cap as every other response, so page
// through it the way the catalogue does: one counted first page, then the
// rest in parallel, ordered deterministically so pages line up across
// requests.
const PAGE_SIZE = 1000;

const getCachedSitemapGames = unstable_cache(async (): Promise<SitemapGame[]> => {
  const supabase = createAdminClient();
  const readPage = async (offset: number, withCount = false) => {
    const { data, error, count } = await supabase
      .from("games")
      .select("slug, updated_at", withCount ? { count: "exact" } : undefined)
      .eq("is_published", true)
      .order("view_count", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)
      .abortSignal(AbortSignal.timeout(queryTimeout(5000)));
    if (error) throw new Error("Could not load sitemap games: " + error.message);
    return { rows: (data || []) as unknown as SitemapGame[], count: count ?? null };
  };

  const first = await readPage(0, true);
  const total = first.count;
  if (total === null || total <= PAGE_SIZE) return first.rows;
  const pageCount = Math.ceil(total / PAGE_SIZE);
  const offsets: number[] = [];
  for (let page = 1; page < pageCount; page++) offsets.push(page * PAGE_SIZE);
  const remaining = await Promise.all(offsets.map((offset) => readPage(offset)));
  return [first.rows, ...remaining.map((page) => page.rows)].flat();
}, ["public-sitemap-games-v2"], { revalidate: 86400, tags: ["sitemap-games"] });

// Only levels published under a published game are listed, so unpublishing
// either one drops the URL. The table is small, so its pages are read in
// sequence; the tag is the one the walkthrough write path already invalidates.
const getCachedSitemapLevels = unstable_cache(async (): Promise<SitemapLevel[]> => {
  const supabase = createAdminClient();
  const levels: SitemapLevel[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("game_levels")
      .select("slug, updated_at, games!inner(slug)")
      .eq("is_published", true)
      .eq("games.is_published", true)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1)
      .abortSignal(AbortSignal.timeout(queryTimeout(5000)));
    if (error) throw new Error("Could not load sitemap levels: " + error.message);
    const rows = (data || []) as unknown as RawSitemapLevel[];
    levels.push(...rows.map((level) => ({
      slug: level.slug,
      updated_at: level.updated_at,
      game_slug: (Array.isArray(level.games) ? level.games[0] : level.games as { slug: string }).slug,
    })));
    if (rows.length < PAGE_SIZE) break;
  }
  return levels;
}, ["public-sitemap-levels-v1"], { revalidate: 86400, tags: ["sitemap-levels"] });

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const elapsed = startTimer();

  // Both reads sit behind shared cache entries (the catalogue via
  // getCachedCatalog, the featured games just below), so a regeneration after
  // the daily TTL — the thing a crawler is most likely to catch — replays
  // cached data instead of re-reading every game and membership from
  // Supabase.
  const [catalog, sitemapGames, sitemapLevels] = await Promise.all([getCachedCatalog(), getCachedSitemapGames(), getCachedSitemapLevels()]);

  const staticPages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: new Date(), changeFrequency: "daily" as const, priority: 1.0 },
    { url: `${SITE_URL}/category`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: 0.7 },
    { url: `${SITE_URL}/series`, lastModified: new Date(), changeFrequency: "weekly" as const, priority: 0.6 },
    // The three discovery landing pages, first published 2026-11-12 — their
    // launch date, not a build time. /recently-released followed on
    // 2026-11-22. Paginated ?page= URLs of these pages are deliberately not
    // listed (same rule as category pagination).
    { url: `${SITE_URL}/new-games`, lastModified: new Date("2026-11-12T00:00:00.000Z"), changeFrequency: "daily" as const, priority: 0.8 },
    { url: `${SITE_URL}/popular`, lastModified: new Date("2026-11-12T00:00:00.000Z"), changeFrequency: "daily" as const, priority: 0.8 },
    { url: `${SITE_URL}/trending`, lastModified: new Date("2026-11-12T00:00:00.000Z"), changeFrequency: "daily" as const, priority: 0.8 },
    { url: `${SITE_URL}/recently-released`, lastModified: new Date("2026-11-22T00:00:00.000Z"), changeFrequency: "daily" as const, priority: 0.8 },
    // Newly sitemapped with the 2026-11-12 curation (Search Console reports
    // all four indexed). lastmod anchors to the last commit that touched each
    // page in git history, not to the build.
    { url: `${SITE_URL}/about`, lastModified: new Date("2026-07-24T00:00:00.000Z"), changeFrequency: "monthly" as const, priority: 0.5 },
    { url: `${SITE_URL}/contact`, lastModified: new Date("2026-09-13T00:00:00.000Z"), changeFrequency: "monthly" as const, priority: 0.5 },
    { url: `${SITE_URL}/privacy`, lastModified: new Date("2026-11-15T00:00:00.000Z"), changeFrequency: "monthly" as const, priority: 0.5 },
    { url: `${SITE_URL}/terms`, lastModified: new Date("2026-07-24T00:00:00.000Z"), changeFrequency: "monthly" as const, priority: 0.5 },
  ];

  const gamePages: MetadataRoute.Sitemap = sitemapGames.map((game) => ({
    url: `${SITE_URL}/game/${game.slug}`,
    lastModified: new Date(game.updated_at),
    changeFrequency: "weekly" as const,
    priority: 0.9,
  }));

  const levelPages: MetadataRoute.Sitemap = sitemapLevels.map((level) => ({
    url: `${SITE_URL}/game/${level.game_slug}/level/${level.slug}`,
    lastModified: new Date(level.updated_at),
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  // Each category inherits the most recent change among the games it holds,
  // so a category page is re-crawled when one of its games is touched.
  const gameUpdatedAt = new Map(catalog.games.map((game) => [game.id, new Date(game.updated_at)]));
  const categoryLastModified = new Map<string, Date>();
  for (const membership of catalog.categoryMembership) {
    let latest: Date | undefined;
    for (const gameId of membership.gameIds) {
      const updatedAt = gameUpdatedAt.get(gameId);
      if (!updatedAt) continue;
      if (!latest || updatedAt > latest) latest = updatedAt;
    }
    if (latest) categoryLastModified.set(membership.id, latest);
  }

  const countById = (memberships: Membership[]) =>
    new Map(memberships.map((membership) => [membership.id, membership.gameIds.length]));

  const categoryCounts = countById(catalog.categoryMembership);
  const seriesCounts = countById(catalog.seriesMembership);

  const categoryPages: MetadataRoute.Sitemap = catalog.categories
    .filter((category) => (categoryCounts.get(category.id) || 0) >= MIN_INDEXABLE_CATEGORY_GAMES)
    .map((category) => ({
      url: `${SITE_URL}/category/${category.slug}`,
      lastModified: new Date(
        Math.max(
          new Date(category.updated_at).getTime(),
          categoryLastModified.get(category.id)?.getTime() || 0,
        ),
      ),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

  const seriesPages: MetadataRoute.Sitemap = catalog.series
    .filter((item) => (seriesCounts.get(item.id) || 0) >= MIN_INDEXABLE_SERIES_GAMES)
    .map((item) => ({ url: `${SITE_URL}/series/${item.slug}`, lastModified: new Date(item.updated_at), changeFrequency: "weekly" as const, priority: 0.6 }));

  const entries = [...staticPages, ...gamePages, ...levelPages, ...categoryPages, ...seriesPages, ...(await getGuidesSitemap())];
  recordMetric("sitemap_generate_ms", elapsed());
  recordMetric("sitemap_urls", entries.length);
  return entries;
}
