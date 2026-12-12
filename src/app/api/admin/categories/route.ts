import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

type CategoryIdentity = { slug: string; name: string };

function invalidateCategory(before: CategoryIdentity | null, after: CategoryIdentity | null) {
  for (const slug of new Set([before?.slug, after?.slug])) {
    if (!slug) continue;
    revalidateTag(`category:${slug}`, { expire: 0 });
    // The concrete path, with no type: Next 16 tags a page with its own
    // pathname, while the "/layout" suffix only matches routes nested under a
    // layout at that exact path — a dynamic [slug] page never carries it.
    revalidatePath(`/category/${slug}`);
  }
  if (before?.slug !== after?.slug || before?.name !== after?.name) {
    revalidateTag("public-category-catalog", { expire: 0 });
    revalidateTag("public-recommendations", { expire: 0 });
    revalidatePath("/sitemap.xml");
  }
}

export async function GET() {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createAdminClient();
  const { data } = await supabase.from("categories").select("*").order("sort_order", { ascending: true });
  return NextResponse.json({ data: data || [] });
}

export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("categories").insert([body]).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  invalidateCategory(null, data);
  return NextResponse.json({ data }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json();
  const { id, ...updates } = body;
  const supabase = createAdminClient();
  const previous = await supabase.from("categories").select("name, slug").eq("id", id).single();
  if (previous.error) return NextResponse.json({ error: previous.error.message }, { status: 400 });
  const { data, error } = await supabase.from("categories").update(updates).eq("id", id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  invalidateCategory(previous.data, data);
  return NextResponse.json({ data });
}

export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("categories").delete().eq("id", id).select("name, slug").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (data) invalidateCategory(data, null);
  return NextResponse.json({ success: true });
}
