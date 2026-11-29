import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import { getGuideCacheSnapshot, revalidateGuidesChange } from "@/lib/guide-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateGuideTopic } from "@/lib/guides/schema";

export const dynamic = "force-dynamic";

// Topic-level CRUD for the guides admin panel. Articles live in
// /api/admin/guides/articles and are managed separately; this route only
// touches guide_topics. Every write invalidates the shared guides caches so
// publishing never waits for a deploy.

function writeError(error: { code?: string; message: string }) {
  if (error.code === "23505") {
    return NextResponse.json({ error: "This slug is already used by another guide topic." }, { status: 409 });
  }
  return NextResponse.json({ error: error.message }, { status: 400 });
}

export async function GET(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const supabase = createAdminClient();

  if (id) {
    const [{ data: topic }, { data: articles }] = await Promise.all([
      supabase.from("guide_topics").select("*").eq("id", id).maybeSingle(),
      supabase.from("guide_articles").select("id, slug, title, short_title, category, status, sort_order").eq("topic_id", id).order("sort_order"),
    ]);
    return NextResponse.json({ data: topic, articles: articles ?? [] });
  }

  const { data, error } = await supabase
    .from("guide_topics")
    .select("id, slug, name, title, status, published_at, updated_at, articles:guide_articles(count)")
    .order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: (data || []).map((row) => ({ ...row, article_count: row.articles?.[0]?.count ?? 0 })) });
}

export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const validated = validateGuideTopic(body);
  if (!validated.ok) return NextResponse.json({ error: validated.errors.join("; ") }, { status: 400 });
  const supabase = createAdminClient();

  const { data: maxRow } = await supabase.from("guide_topics").select("sort_order").order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase.from("guide_topics").insert({ ...validated.value, sort_order: (maxRow?.sort_order ?? -1) + 1 }).select("*").single();
  if (error) return writeError(error);

  revalidateGuidesChange(null, await getGuideCacheSnapshot(data.id));
  return NextResponse.json({ data }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof (body as Record<string, unknown>).id !== "string") {
    return NextResponse.json({ error: "Missing id" }, { status: 400 });
  }
  const id = (body as Record<string, unknown>).id as string;
  const validated = validateGuideTopic(body);
  if (!validated.ok) return NextResponse.json({ error: validated.errors.join("; ") }, { status: 400 });
  const supabase = createAdminClient();

  const before = await getGuideCacheSnapshot(id);
  const { data, error } = await supabase.from("guide_topics").update(validated.value).eq("id", id).select("*").single();
  if (error) return writeError(error);

  revalidateGuidesChange(before, await getGuideCacheSnapshot(id));
  return NextResponse.json({ data });
}

export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const supabase = createAdminClient();
  const before = await getGuideCacheSnapshot(id);
  const { error } = await supabase.from("guide_topics").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (before) revalidateGuidesChange(before, null);
  return NextResponse.json({ success: true });
}
