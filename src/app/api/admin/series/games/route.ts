import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import { revalidateSafely } from "@/lib/revalidate-safely";
import { getSeriesCacheSnapshot, revalidateSeriesChange, type TaxonomyCacheSnapshot } from "@/lib/taxonomy-cache";

export const dynamic = "force-dynamic";

/** The series as it looks with the game added or removed. */
function seriesWithGame(series: TaxonomyCacheSnapshot | null, gameSlug: string | undefined, added: boolean) {
  if (!series || !gameSlug) return null;
  const gameSlugs = series.gameSlugs.filter((slug) => slug !== gameSlug);
  if (added) gameSlugs.push(gameSlug);
  return { slug: series.slug, gameSlugs };
}

/**
 * The series page and the game page each list the other, and both are read
 * before the write: afterwards the membership row either is not there yet or
 * is already gone.
 */
async function readMembership(supabase: ReturnType<typeof createAdminClient>, seriesId: string, gameId: string) {
  const [series, game] = await Promise.all([
    getSeriesCacheSnapshot(seriesId).catch(() => null),
    supabase.from("games").select("slug").eq("id", gameId).maybeSingle(),
  ]);
  return { series, gameSlug: game.data?.slug as string | undefined };
}

// GET /api/admin/series/games?series_id=xxx
export async function GET(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const seriesId = searchParams.get("series_id");
  if (!seriesId) return NextResponse.json({ error: "Missing series_id" }, { status: 400 });

  const supabase = createAdminClient();
  const { data } = await supabase
    .from("game_series")
    .select("game_id, sort_order, games:games!inner(id, title, slug, thumbnail_url)")
    .eq("series_id", seriesId)
    .order("sort_order", { ascending: true });

  const games = (data || [])
    .map((row) => row.games)
    .flatMap((game) => Array.isArray(game) ? game : game ? [game] : []);
  return NextResponse.json({ data: games });
}

// POST /api/admin/series/games
export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { series_id, game_id } = body;
  if (!series_id || !game_id) {
    return NextResponse.json({ error: "Missing series_id or game_id" }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { series, gameSlug } = await readMembership(supabase, series_id, game_id);

  // Get current max sort_order
  const { data: existing } = await supabase
    .from("game_series")
    .select("sort_order")
    .eq("series_id", series_id)
    .order("sort_order", { ascending: false })
    .limit(1);

  const nextOrder = (existing?.[0]?.sort_order ?? 0) + 1;

  const { error } = await supabase.from("game_series").insert([{
    series_id,
    game_id,
    sort_order: nextOrder,
  }]);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("series", () => revalidateSeriesChange(series, seriesWithGame(series, gameSlug, true)));
  return NextResponse.json({ success: true }, { status: 201 });
}

// DELETE /api/admin/series/games
export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { series_id, game_id } = body;
  if (!series_id || !game_id) {
    return NextResponse.json({ error: "Missing series_id or game_id" }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { series, gameSlug } = await readMembership(supabase, series_id, game_id);
  const { error } = await supabase
    .from("game_series")
    .delete()
    .eq("series_id", series_id)
    .eq("game_id", game_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("series", () => revalidateSeriesChange(series, seriesWithGame(series, gameSlug, false)));
  return NextResponse.json({ success: true });
}
