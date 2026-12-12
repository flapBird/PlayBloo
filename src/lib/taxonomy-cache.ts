import "server-only";

import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

type GameRelation = { games: { slug: string } | { slug: string }[] | null };
export interface TaxonomyCacheSnapshot {
  slug: string;
  /** Every game that lists the tag or series, published or not. */
  gameSlugs: string[];
}

type TaxonomyTable = "tags" | "series";

async function getSnapshot(table: TaxonomyTable, relation: "game_tags" | "game_series", id: string) {
  const { data, error } = await createAdminClient()
    .from(table)
    .select(`slug, ${relation}(games(slug))`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not read ${table} cache dependencies: ${error.message}`);
  if (!data) return null;
  const rows = ((data as unknown as Record<string, GameRelation[]>)[relation] || []);
  return {
    slug: data.slug as string,
    gameSlugs: rows.flatMap((row) => {
      const game = Array.isArray(row.games) ? row.games[0] : row.games;
      return game ? [game.slug] : [];
    }),
  };
}

export const getTagCacheSnapshot = (id: string) => getSnapshot("tags", "game_tags", id);
export const getSeriesCacheSnapshot = (id: string) => getSnapshot("series", "game_series", id);

function collect(snapshots: (TaxonomyCacheSnapshot | null)[]) {
  const slugs = new Set<string>();
  const gameSlugs = new Set<string>();
  for (const snapshot of snapshots) {
    if (!snapshot) continue;
    slugs.add(snapshot.slug);
    for (const slug of snapshot.gameSlugs) gameSlugs.add(slug);
  }
  // Every snapshot missing means the member list could not be read; the game
  // pages are then reached through the route pattern rather than skipped.
  return { slugs, gameSlugs, membersUnknown: snapshots.length > 0 && snapshots.every((snapshot) => snapshot === null) };
}

/**
 * Game pages print the tag or series on their badge row, so they are as
 * dependent on a rename or delete as the listing page is. The route pattern
 * covers every game page in one entry when the list is unknown or outgrows a
 * purge.
 */
function revalidateGamePages(gameSlugs: Set<string>, membersUnknown: boolean) {
  if (!gameSlugs.size && !membersUnknown) return;
  if (membersUnknown || gameSlugs.size > 200) {
    revalidatePath("/game/[slug]", "page");
    return;
  }
  for (const slug of gameSlugs) revalidatePath(`/game/${slug}`);
}

/** Tag writes: the tag page (cached data), the catalogue and the game pages. */
export function revalidateTagChange(before: TaxonomyCacheSnapshot | null, after: TaxonomyCacheSnapshot | null) {
  revalidateTag("public-recommendations", { expire: 0 });
  revalidateTag("public-tag-rows", { expire: 0 });
  const { slugs, gameSlugs, membersUnknown } = collect([before, after]);
  for (const slug of slugs) {
    revalidateTag(`tag:${slug}`, { expire: 0 });
    revalidatePath(`/tag/${slug}`);
  }
  revalidateGamePages(gameSlugs, membersUnknown);
}

/** Series writes: the series index and detail pages, the sitemap and the game pages. */
export function revalidateSeriesChange(before: TaxonomyCacheSnapshot | null, after: TaxonomyCacheSnapshot | null) {
  revalidateTag("public-recommendations", { expire: 0 });
  const { slugs, gameSlugs, membersUnknown } = collect([before, after]);
  for (const path of ["/series", "/sitemap.xml"]) revalidatePath(path);
  for (const slug of slugs) revalidatePath(`/series/${slug}`);
  revalidateGamePages(gameSlugs, membersUnknown);
}
