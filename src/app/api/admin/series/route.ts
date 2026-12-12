import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import { revalidateSafely } from "@/lib/revalidate-safely";
import { getSeriesCacheSnapshot, revalidateSeriesChange } from "@/lib/taxonomy-cache";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  const { data } = await supabase.from("series").select("*").order("sort_order", { ascending: true });
  return NextResponse.json({ data: data || [] });
}

export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("series").insert([body]).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("series", () => revalidateSeriesChange(null, { slug: data.slug, gameSlugs: [] }));
  return NextResponse.json({ data }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { id, ...updates } = body;
  const supabase = createAdminClient();
  // Read the members before the write, so a rename still reaches every game
  // page that lists the old name.
  const before = await getSeriesCacheSnapshot(id).catch(() => null);
  const { data, error } = await supabase.from("series").update(updates).eq("id", id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("series", () => revalidateSeriesChange(before, before ? { ...before, slug: data.slug } : null));
  return NextResponse.json({ data });
}

export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const supabase = createAdminClient();
  // The membership rows go with the series, so they can only be listed first.
  const before = id ? await getSeriesCacheSnapshot(id).catch(() => null) : null;
  const { error } = await supabase.from("series").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await revalidateSafely("series", () => revalidateSeriesChange(before, null));
  return NextResponse.json({ success: true });
}
