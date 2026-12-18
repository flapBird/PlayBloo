import "server-only";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";

export interface GameLevelLink {
  id: string;
  level_number: number;
  title: string;
  slug: string;
}

// The published levels of one game in level order, as listed by the game
// page's level strip and the walkthrough index. Only the pages' own ISR holds
// on to it: a level write re-renders both pages by path (revalidateLevelChange),
// so a data cache here would be a second copy to keep in step.
export const getPublishedLevels = cache(async (gameId: string): Promise<GameLevelLink[]> => {
  const { data, error } = await createAdminClient()
    .from("game_levels")
    .select("id, level_number, title, slug")
    .eq("game_id", gameId)
    .eq("is_published", true)
    .order("level_number", { ascending: true })
    .abortSignal(AbortSignal.timeout(queryTimeout(4000)));
  // A failed read must not be cached as an empty list for the whole page TTL.
  if (error) throw new Error(`Could not load levels: ${error.message}`);
  return (data || []) as unknown as GameLevelLink[];
});
