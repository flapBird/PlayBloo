import "server-only";

import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

export interface LevelCacheSnapshot {
  slug: string;
  gameSlug: string;
}

export async function getLevelCacheSnapshot(id: string): Promise<LevelCacheSnapshot | null> {
  const { data, error } = await createAdminClient()
    .from("game_levels")
    .select("slug, games(slug)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not read level cache dependencies: ${error.message}`);
  if (!data) return null;
  const game = Array.isArray(data.games) ? data.games[0] : data.games;
  return game ? { slug: data.slug as string, gameSlug: (game as { slug: string }).slug } : null;
}

/**
 * A walkthrough write moves three pages: the level itself, its game's
 * walkthrough index and the game page (which only links to the index once a
 * published level exists). The sitemap keeps its own cached level read.
 */
export function revalidateLevelChange(before: LevelCacheSnapshot | null, after: LevelCacheSnapshot | null) {
  revalidateTag("sitemap-levels", { expire: 0 });
  const paths = new Set(["/sitemap.xml"]);
  for (const snapshot of [before, after]) {
    if (!snapshot) continue;
    paths.add(`/game/${snapshot.gameSlug}`);
    paths.add(`/game/${snapshot.gameSlug}/level`);
    paths.add(`/game/${snapshot.gameSlug}/level/${snapshot.slug}`);
  }
  for (const path of paths) revalidatePath(path);
}
