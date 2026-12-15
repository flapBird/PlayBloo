import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

type Relation = { slug: string } | { slug: string }[] | null;
export interface GameCacheSnapshot {
  slug: string;
  is_published: boolean;
  categories?: { categories: Relation }[] | null;
  tags?: { tags: Relation }[] | null;
  series?: { series: Relation }[] | null;
  levels?: { slug: string }[] | null;
}

export async function getGameCacheSnapshot(id: string): Promise<GameCacheSnapshot | null> {
  const { data, error } = await createAdminClient().from("games")
    .select("slug, is_published, categories:game_categories(categories(slug)), tags:game_tags(tags(slug)), series:game_series(series(slug)), levels:game_levels(slug)")
    .eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not read game cache dependencies: ${error.message}`);
  return data;
}

function slugs(relations: Relation[]): string[] {
  return relations.flatMap((relation) => Array.isArray(relation) ? relation : relation ? [relation] : [])
    .map((relation) => relation.slug);
}

function membershipKey(game: GameCacheSnapshot | null): string {
  if (!game?.is_published) return "";
  return JSON.stringify([
    game.slug,
    slugs((game.categories || []).map((row) => row.categories)).sort(),
    slugs((game.tags || []).map((row) => row.tags)).sort(),
    slugs((game.series || []).map((row) => row.series)).sort(),
  ]);
}

/** Pages and data that list the catalogue as a whole, whatever changed. */
const CATALOG_PATHS = ["/", "/search", "/category", "/series", "/sitemap.xml"];
/**
 * `public-recommendations` is read by the root layout (category navigation)
 * and by every game page (related titles), so a card edit — title, cover,
 * play link — has to drop it even when no membership moved: with the 86400s
 * data TTLs, anything left to expire on its own stays stale for a day.
 */
const CATALOG_TAGS = ["public-recommendations", "sitemap-games"];
/** Tags that describe which games exist, rather than what they contain. */
const EXISTENCE_TAGS = ["public-category-catalog", "public-search-options", "public-game-slugs", "public-game-aliases"];
/**
 * Above this many walkthroughs a game is invalidated through its route pattern
 * instead of one path per level, which keeps a single edit to one purge.
 */
const LEVEL_PATH_LIMIT = 30;

/**
 * Walkthrough pages (/game/<slug>/level and its levels) are their own routes:
 * a game page's pathname tag does not reach them. Each level page carries the
 * route-pattern tag, which is the fallback for games with long level lists.
 */
function revalidateLevelPages(gameSlug: string, levels: { slug: string }[] | null | undefined) {
  if (!levels?.length) return;
  if (levels.length > LEVEL_PATH_LIMIT) {
    revalidatePath("/game/[slug]/level", "page");
    revalidatePath("/game/[slug]/level/[levelSlug]", "page");
    return;
  }
  revalidatePath(`/game/${gameSlug}/level`);
  for (const level of levels) revalidatePath(`/game/${gameSlug}/level/${level.slug}`);
}

/** Invalidate both sides of relation/slug changes, including dependent walkthroughs. */
export function revalidateGameChange(before: GameCacheSnapshot | null, after: GameCacheSnapshot | null) {
  const paths = new Set(CATALOG_PATHS);
  const dataTags = new Set(CATALOG_TAGS);
  const games = [before, after].filter((game): game is GameCacheSnapshot => Boolean(game));
  // Next 16 tags a page with its own pathname; a "/layout" suffix only matches
  // routes nested under a layout at that exact path, which a [slug] page is not.
  for (const slug of new Set(games.map((game) => game.slug))) revalidatePath(`/game/${slug}`);
  for (const game of games) {
    for (const slug of slugs((game.categories || []).map((row) => row.categories))) {
      paths.add(`/category/${slug}`);
      dataTags.add(`category:${slug}`);
    }
    for (const slug of slugs((game.tags || []).map((row) => row.tags))) {
      paths.add(`/tag/${slug}`);
      dataTags.add(`tag:${slug}`);
    }
    for (const slug of slugs((game.series || []).map((row) => row.series))) paths.add(`/series/${slug}`);
    revalidateLevelPages(game.slug, game.levels);
  }
  // Search filters and the not-found lookup only depend on which games exist,
  // so a description-only edit leaves them alone.
  if (membershipKey(before) !== membershipKey(after)) {
    for (const tag of EXISTENCE_TAGS) dataTags.add(tag);
  }
  for (const tag of dataTags) revalidateTag(tag, { expire: 0 });
  for (const path of paths) revalidatePath(path);
}

/**
 * `now` drops the entries, so the next visitor waits for a fresh render (the
 * admin routes: an editor expects to see the change on reload). `stale`
 * serves the cached page once more and re-renders behind it, which is what an
 * import wants: no visitor pays for the batch.
 */
export type RevalidateMode = "now" | "stale";

const profileFor = (mode: RevalidateMode) => (mode === "stale" ? "max" : { expire: 0 });

/**
 * Site-wide invalidation for writes that bypass the per-row admin routes:
 * direct database imports, restored backups, anything that changes which
 * games exist without a before/after snapshot to diff.
 */
export function revalidateCatalogChange(mode: RevalidateMode = "now") {
  for (const tag of [...CATALOG_TAGS, ...EXISTENCE_TAGS]) revalidateTag(tag, profileFor(mode));
  for (const path of CATALOG_PATHS) revalidatePath(path);
}

/**
 * The category and tag pages keep their own 86400s lists (`category:<slug>`,
 * `tag:<slug>`), and `revalidateCatalogChange` cannot guess those names. A
 * direct import that only calls it leaves a new game out of its category page
 * for a day, so the caller passes the written slugs and this looks their
 * memberships up.
 */
export async function revalidateGameMemberships(gameSlugs: string[], mode: RevalidateMode = "now") {
  if (!gameSlugs.length) return [];
  const { data, error } = await createAdminClient().from("games")
    .select("slug, categories:game_categories(categories(slug)), tags:game_tags(tags(slug))")
    .in("slug", gameSlugs);
  if (error) throw new Error(`Could not read game memberships: ${error.message}`);

  const categorySlugs = new Set<string>();
  const tagSlugs = new Set<string>();
  for (const game of (data || []) as Array<{ categories?: { categories: Relation }[] | null; tags?: { tags: Relation }[] | null }>) {
    for (const slug of slugs((game.categories || []).map((row) => row.categories))) categorySlugs.add(slug);
    for (const slug of slugs((game.tags || []).map((row) => row.tags))) tagSlugs.add(slug);
  }

  for (const slug of categorySlugs) {
    revalidateTag(`category:${slug}`, profileFor(mode));
    revalidatePath(`/category/${slug}`);
  }
  for (const slug of tagSlugs) {
    revalidateTag(`tag:${slug}`, profileFor(mode));
    revalidatePath(`/tag/${slug}`);
  }
  return [...categorySlugs];
}
