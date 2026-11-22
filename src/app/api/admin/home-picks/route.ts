import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

const MAX_PICKS = 12;
const MAX_BLURB = 120;

type PickInput = { position?: unknown; game_id?: unknown; blurb?: unknown };

function parsePicks(body: Record<string, unknown>): { picks: { position: number; game_id: string; blurb: string }[]; error: string | null } {
  const raw = body.picks;
  if (!Array.isArray(raw)) return { picks: [], error: "picks must be an array" };
  const seenPositions = new Set<number>();
  const seenGames = new Set<string>();
  const picks: { position: number; game_id: string; blurb: string }[] = [];
  for (const entry of raw as PickInput[]) {
    const position = Number(entry?.position);
    const game_id = typeof entry?.game_id === "string" ? entry.game_id.trim() : "";
    const blurb = typeof entry?.blurb === "string" ? entry.blurb.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_BLURB) : "";
    if (!Number.isInteger(position) || position < 1 || position > MAX_PICKS) {
      return { picks: [], error: `position must be an integer between 1 and ${MAX_PICKS}` };
    }
    if (seenPositions.has(position)) return { picks: [], error: `duplicate position ${position}` };
    if (!game_id) return { picks: [], error: `position ${position} is missing game_id` };
    if (seenGames.has(game_id)) return { picks: [], error: "the same game cannot occupy two picks" };
    seenPositions.add(position);
    seenGames.add(game_id);
    picks.push({ position, game_id, blurb });
  }
  return { picks, error: null };
}

// GET /api/admin/home-picks — current curated picks with game summaries.
export async function GET() {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("home_picks")
    .select("position, blurb, game:games(id, title, slug, thumbnail_url, is_published)")
    .order("position", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const picks = (data || []).map((row: { position: number; blurb: string | null; game: unknown }) => ({
    position: row.position,
    blurb: row.blurb || "",
    game: Array.isArray(row.game) ? row.game[0] ?? null : row.game ?? null,
  }));
  return NextResponse.json({ picks });
}

// PUT /api/admin/home-picks — replace the whole curated set. Positions left
// unset simply don't render; the strip shows whatever the admin kept.
export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const { picks, error } = parsePicks(body as Record<string, unknown>);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const supabase = createAdminClient();
  if (picks.length) {
    const ids = [...new Set(picks.map((pick) => pick.game_id))];
    const { data: games, error: gamesError } = await supabase.from("games").select("id").in("id", ids);
    if (gamesError) return NextResponse.json({ error: gamesError.message }, { status: 500 });
    const known = new Set((games || []).map((game) => game.id));
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length) return NextResponse.json({ error: `Unknown game id: ${missing.join(", ")}` }, { status: 400 });
  }

  // The table is at most twelve rows, so a full replace keeps positions
  // authoritative without upsert bookkeeping (same pattern as home-featured).
  const { error: deleteError } = await supabase.from("home_picks").delete().neq("position", 0);
  if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 });
  if (picks.length) {
    const { error: insertError } = await supabase.from("home_picks").insert(picks);
    if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });
  }
  revalidatePath("/");
  revalidateTag("home-picks", { expire: 0 });
  return NextResponse.json({ picks });
}
