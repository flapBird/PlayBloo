import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeSearchQuery } from "@/lib/search-query";

export const dynamic = "force-dynamic";

type SuggestionGame = { id: string; title: string; slug: string; thumbnail_url: string | null };

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = normalizeSearchQuery(searchParams.get("q") || "");

  if (q.length < 2) {
    return NextResponse.json({ suggestions: [] });
  }

  // Title/slug only, narrow payload: this endpoint feeds the header typeahead
  // on every keystroke, so it must stay cheap and CDN-cacheable.
  const supabase = createAdminClient();
  const titleMatches = await supabase
    .from("games")
    .select("id, title, slug, thumbnail_url")
    .eq("is_published", true)
    .or(`title.ilike.%${q}%,slug.ilike.%${q}%`)
    .order("play_count", { ascending: false })
    .limit(6);

  const suggestions = new Map<string, SuggestionGame>(
    ((titleMatches.data || []) as SuggestionGame[]).map((game) => [game.id, game])
  );

  // Matching must mirror /search (search_public_game_ids): pasted terms like
  // "1Say That You Love Me" or "-The Midnight Troupe" CONTAIN the alias
  // rather than being contained by it, which a one-sided alias ILIKE cannot
  // express. The RPC runs title, developer, category, tag and both alias
  // directions in SQL — one round trip, only paid when titles alone came up
  // short, where match sets are small. A missing function (migration not
  // applied) degrades silently to title-only suggestions.
  if (suggestions.size < 6) {
    const { data: rpcMatches, error: rpcError } = await supabase.rpc("search_public_game_ids", { search_term: q });
    const ids = ((rpcMatches as Array<{ game_id: string }> | null) || []).map((row) => row.game_id).slice(0, 100);
    if (!rpcError && ids.length) {
      const filler = await supabase
        .from("games")
        .select("id, title, slug, thumbnail_url")
        .eq("is_published", true)
        .in("id", ids)
        .order("play_count", { ascending: false })
        .limit(6 - suggestions.size);
      for (const game of (filler.data || []) as SuggestionGame[]) {
        if (!suggestions.has(game.id)) suggestions.set(game.id, game);
      }
    }
  }

  return NextResponse.json(
    { suggestions: [...suggestions.values()].slice(0, 6) },
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" } },
  );
}
