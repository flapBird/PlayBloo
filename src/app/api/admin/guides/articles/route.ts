import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import { getGuideCacheSnapshot, revalidateGuidesChange } from "@/lib/guide-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateGuideArticlePayload } from "@/lib/guides/schema";

export const dynamic = "force-dynamic";

// Article-level CRUD under a guide topic. slug is unique per topic (DB
// constraint) and sort_order drives the hub listing; both are editable. The
// article editor may also flip sort_order directly — the client swaps two
// rows with two PUTs.

function writeError(error: { code?: string; message: string }) {
  if (error.code === "23505") {
    return NextResponse.json({ error: "This slug is already used by another article under the same topic." }, { status: 409 });
  }
  return NextResponse.json({ error: error.message }, { status: 400 });
}

export async function GET(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const topicId = searchParams.get("topic_id");
  const supabase = createAdminClient();

  if (id) {
    const { data } = await supabase.from("guide_articles").select("*").eq("id", id).maybeSingle();
    return NextResponse.json({ data: data || null });
  }
  if (!topicId) return NextResponse.json({ error: "Missing topic_id" }, { status: 400 });
  const { data, error } = await supabase.from("guide_articles").select("*").eq("topic_id", topicId).order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data: data || [] });
}

export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const record = body && typeof body === "object" ? body as Record<string, unknown> : null;
  if (!record) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const topicId = typeof record.topic_id === "string" ? record.topic_id : "";
  if (!topicId) return NextResponse.json({ error: "Missing topic_id" }, { status: 400 });
  const validated = validateGuideArticlePayload(record);
  if (!validated.ok) return NextResponse.json({ error: validated.errors.join("; ") }, { status: 400 });
  const supabase = createAdminClient();

  const { data: maxRow } = await supabase.from("guide_articles").select("sort_order").eq("topic_id", topicId).order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase.from("guide_articles")
    .insert({ ...validated.value, topic_id: topicId, sort_order: typeof record.sort_order === "number" ? record.sort_order : (maxRow?.sort_order ?? -1) + 1 })
    .select("*").single();
  if (error) return writeError(error);

  revalidateGuidesChange(await getGuideCacheSnapshot(topicId), await getGuideCacheSnapshot(topicId));
  return NextResponse.json({ data }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const record = body && typeof body === "object" ? body as Record<string, unknown> : null;
  if (!record) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const id = typeof record.id === "string" ? record.id : "";
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const supabase = createAdminClient();
  const { data: existing } = await supabase.from("guide_articles").select("id, topic_id").eq("id", id).maybeSingle();
  if (!existing) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  // sort_order-only reorder touch: skip full validation.
  const onlyOrder = Object.keys(record).every((key) => ["id", "sort_order"].includes(key));
  let updates: Record<string, unknown>;
  if (onlyOrder) {
    updates = { sort_order: typeof record.sort_order === "number" ? record.sort_order : undefined };
  } else {
    const validated = validateGuideArticlePayload(record);
    if (!validated.ok) return NextResponse.json({ error: validated.errors.join("; ") }, { status: 400 });
    updates = validated.value;
  }

  const { data, error } = await supabase.from("guide_articles").update(updates).eq("id", id).select("*").single();
  if (error) return writeError(error);

  revalidateGuidesChange(await getGuideCacheSnapshot(existing.topic_id), await getGuideCacheSnapshot(existing.topic_id));
  return NextResponse.json({ data });
}

export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const supabase = createAdminClient();
  const { data: existing } = await supabase.from("guide_articles").select("topic_id").eq("id", id).maybeSingle();
  const { error } = await supabase.from("guide_articles").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (existing) revalidateGuidesChange(await getGuideCacheSnapshot(existing.topic_id), await getGuideCacheSnapshot(existing.topic_id));
  return NextResponse.json({ success: true });
}
