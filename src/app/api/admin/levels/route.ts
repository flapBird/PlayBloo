import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import { getLevelCacheSnapshot, revalidateLevelChange } from "@/lib/level-cache";
import { revalidateSafely } from "@/lib/revalidate-safely";

export const dynamic = "force-dynamic";

// Level rows feed the sitemap through a cached read, and the walkthrough and
// game pages render them directly: a publish, edit or delete must drop both,
// or they stay stale for as long as the page TTL.

// GET /api/admin/levels?game_id=xxx
export async function GET(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const gameId = searchParams.get("game_id");
  if (!gameId) return NextResponse.json({ error: "Missing game_id" }, { status: 400 });

  const supabase = createAdminClient();
  const { data } = await supabase
    .from("game_levels")
    .select("*")
    .eq("game_id", gameId)
    .order("level_number", { ascending: true });

  return NextResponse.json({ data: data || [] });
}

// POST /api/admin/levels
export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("game_levels").insert([body]).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("level", async () => revalidateLevelChange(null, await getLevelCacheSnapshot(data.id)));
  return NextResponse.json({ success: true }, { status: 201 });
}

// PUT /api/admin/levels
export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { id, ...updates } = body;
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const supabase = createAdminClient();
  const before = await getLevelCacheSnapshot(id).catch(() => null);
  const { error } = await supabase.from("game_levels").update(updates).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  // A new slug or a move to another game changes the page's own URL.
  const renamed = Boolean(updates.slug || updates.game_id);
  await revalidateSafely("level", async () =>
    revalidateLevelChange(before, renamed ? await getLevelCacheSnapshot(id).catch(() => null) : before));
  return NextResponse.json({ success: true });
}

// DELETE /api/admin/levels?id=xxx
export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const supabase = createAdminClient();
  const before = await getLevelCacheSnapshot(id).catch(() => null);
  const { error } = await supabase.from("game_levels").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("level", () => revalidateLevelChange(before, null));
  return NextResponse.json({ success: true });
}
