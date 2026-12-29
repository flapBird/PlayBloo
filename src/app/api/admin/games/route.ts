import { NextRequest, NextResponse } from "next/server";
import { getGameCacheSnapshot, revalidateGameChange } from "@/lib/game-cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedAdmin } from "@/lib/admin-auth";
import type { GameFaqEntry } from "@/lib/types";

export const dynamic = "force-dynamic";

type SourceRecord = { type?: unknown; url?: unknown };

const GAME_MUTABLE_FIELDS = [
  "title", "slug", "thumbnail_url", "cover_url", "iframe_url", "external_url", "description",
  "short_description", "how_to_play", "controls", "tips", "features", "editorial_take", "faq",
  "meta_title", "meta_description", "developer", "publisher",
  "source_url", "source_type", "original_game_url", "developer_url", "steam_url", "itch_url",
  "official_website_url", "steam_app_id", "itch_project_slug", "release_date", "added_at",
  "last_updated_at", "last_verified_at", "platforms", "monetization", "development_status", "graphics",
  "multiplayer", "engine", "screenshots", "sources", "is_published", "is_featured", "is_trending",
  "content_verified", "click_to_load",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function pickMutableGameFields(body: Record<string, unknown>): Record<string, unknown> {
  const fields = Object.fromEntries(
    GAME_MUTABLE_FIELDS.filter((field) => body[field] !== undefined).map((field) => [field, body[field]]),
  );
  // Optional unique identifiers must use SQL NULL, never an empty string.
  for (const field of ["steam_app_id", "itch_project_slug"] as const) {
    if (typeof fields[field] === "string") fields[field] = fields[field].trim() || null;
  }
  // Same for the editorial texts: an emptied textarea means "no editorial
  // content", which the public pages treat as absent.
  for (const field of ["editorial_take", "meta_title", "meta_description"] as const) {
    if (typeof fields[field] === "string") fields[field] = (fields[field] as string).trim() || null;
  }
  if (fields.faq !== undefined) fields.faq = normalizeFaq(fields.faq);
  if (fields.click_to_load !== undefined) fields.click_to_load = Boolean(fields.click_to_load);
  return fields;
}

// Only complete question/answer pairs are stored. An emptied list becomes
// NULL, which the game page treats as "no FAQ block".
function normalizeFaq(value: unknown): GameFaqEntry[] | null {
  if (!Array.isArray(value)) return null;
  const entries: GameFaqEntry[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const question = typeof entry.question === "string" ? entry.question.trim() : "";
    const answer = typeof entry.answer === "string" ? entry.answer.trim() : "";
    if (question && answer) entries.push({ question, answer });
  }
  return entries.length ? entries : null;
}

async function gameWriteError(
  supabase: ReturnType<typeof createAdminClient>,
  error: { code?: string; message: string },
  fields: Record<string, unknown>,
) {
  for (const field of ["steam_app_id", "itch_project_slug"] as const) {
    if (error.code === "23505" && error.message.includes(`idx_games_${field}_unique`)) {
      const { data: conflict } = await supabase.from("games").select("id, title, slug").eq(field, fields[field]).maybeSingle();
      return NextResponse.json({
        error: `${field} “${fields[field]}” is already used by ${conflict?.title || "another game"}. Check the identifier or leave it empty if unknown.`,
        conflict,
      }, { status: 409 });
    }
  }
  return NextResponse.json({ error: error.message }, { status: 400 });
}

function getIdList(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) return undefined;
  return [...new Set(value.filter(Boolean))];
}

function hasDocumentedSource(gameData: Record<string, unknown>): boolean {
  return Boolean(
    gameData.source_url ||
    gameData.original_game_url ||
    gameData.developer_url ||
    gameData.steam_url ||
    gameData.itch_url ||
    (Array.isArray(gameData.sources) && gameData.sources.some((source: SourceRecord) => source?.type && source?.url)),
  );
}

function validateVerifiedContent(gameData: Record<string, unknown>): string | null {
  if (gameData.content_verified && !hasDocumentedSource(gameData)) {
    return "A trusted source URL is required before gameplay facts can be marked verified.";
  }
  return null;
}

export async function GET(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const supabase = createAdminClient();

  // Single game lookup by id
  const id = searchParams.get("id");
  if (id) {
    const { data } = await supabase
      .from("games")
      .select("*, categories:game_categories(category_id, categories:categories(id, name, slug)), tags:game_tags(tag_id, tags:tags(id, name, slug)), series:game_series(series_id, series:series(id, name, slug))")
      .eq("id", id)
      .single();
    return NextResponse.json({ data: data || null });
  }

  const page = Math.max(1, parseInt(searchParams.get("page") || "1") || 1);
  const search = searchParams.get("q") || "";
  const missing = searchParams.get("missing") || "";
  // Admin list sorting: newest by default, or by a traffic counter (desc).
  const SORTABLE_COLUMNS = new Set(["view_count", "play_count"]);
  const sortParam = searchParams.get("sort") || "";
  const sortColumn = SORTABLE_COLUMNS.has(sortParam) ? sortParam : null;
  const limit = 20;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabase.from("games").select("*", { count: "exact" });
  if (search) query = query.or(`title.ilike.%${search}%,slug.ilike.%${search}%`);
  // Backfill worklist: games that still lack the original editorial blurb,
  // hottest first, so enrichment batches start where crawlers will look first.
  if (missing === "editorial") {
    query = query.is("editorial_take", null).eq("is_published", true).order("view_count", { ascending: false });
  } else if (sortColumn) {
    query = query.order(sortColumn, { ascending: false }).order("created_at", { ascending: false });
  } else {
    query = query.order("created_at", { ascending: false });
  }
  query = query.range(from, to);

  const { data, count } = await query;

  return NextResponse.json({
    data: data || [],
    total: count || 0,
    page,
    page_size: limit,
    total_pages: Math.ceil((count || 0) / limit),
  });
}

/** Resolve category_names → category_ids by finding or creating categories */
async function resolveCategories(
  supabase: ReturnType<typeof createAdminClient>,
  names: string[]
): Promise<string[]> {
  if (!names || names.length === 0) return [];
  const ids: string[] = [];

  for (const rawName of names) {
    const name = rawName.trim();
    if (!name) continue;

    const slug = name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");

    const { data: existing } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (existing) {
      ids.push(existing.id);
    } else {
      const { data: created } = await supabase
        .from("categories")
        .insert([{ name, slug }])
        .select("id")
        .single();

      if (created) ids.push(created.id);
    }
  }

  return ids;
}

export async function POST(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body)) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const gameData = pickMutableGameFields(body);
  const categoryIds = getIdList(body.category_ids);
  const categoryNames = Array.isArray(body.category_names) && body.category_names.every((item) => typeof item === "string") ? body.category_names : undefined;
  const tagIds = getIdList(body.tag_ids);
  const seriesIds = getIdList(body.series_ids) ?? (typeof body.series_id === "string" && body.series_id ? [body.series_id] : []);
  const verificationError = validateVerifiedContent(gameData);
  if (verificationError) return NextResponse.json({ error: verificationError }, { status: 400 });
  const supabase = createAdminClient();

  const { data, error } = await supabase.from("games").insert([gameData]).select("*, categories:game_categories(category_id, categories:categories(*))").single();
  if (error) return gameWriteError(supabase, error, gameData);

  const gameId = data.id;

  let resolvedCategoryIds = categoryIds || [];
  if (categoryNames?.length) {
    resolvedCategoryIds = await resolveCategories(supabase, categoryNames);
  }

  if (resolvedCategoryIds.length > 0) {
    await supabase.from("game_categories").insert(
      resolvedCategoryIds.map((catId: string) => ({ game_id: gameId, category_id: catId }))
    );
  }

  if (tagIds?.length) {
    await supabase.from("game_tags").insert(
      tagIds.map((tagId) => ({ game_id: gameId, tag_id: tagId }))
    );
  }

  if (seriesIds.length) {
    await supabase.from("game_series").insert(
      seriesIds.map((seriesId, index) => ({ game_id: gameId, series_id: seriesId, sort_order: index })),
    );
  }

  revalidateGameChange(null, await getGameCacheSnapshot(gameId));

  return NextResponse.json({ data }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!isRecord(body)) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
  const updates = pickMutableGameFields(body);
  const categoryNames = Array.isArray(body.category_names) && body.category_names.every((item) => typeof item === "string") ? body.category_names : undefined;
  let resolvedCategoryIds = getIdList(body.category_ids);
  const tagIds = getIdList(body.tag_ids);
  const seriesIds = getIdList(body.series_ids) ?? (
    body.series_id !== undefined ? (typeof body.series_id === "string" && body.series_id ? [body.series_id] : []) : undefined
  );

  const supabase = createAdminClient();

  if (updates.content_verified) {
    const { data: sourceState } = await supabase
      .from("games")
      .select("source_url, original_game_url, developer_url, steam_url, itch_url, sources")
      .eq("id", id)
      .single();
    const verificationError = validateVerifiedContent({ ...sourceState, ...updates });
    if (verificationError) return NextResponse.json({ error: verificationError }, { status: 400 });
  }

  const existing = await getGameCacheSnapshot(id);

  const { data, error } = await supabase.from("games").update(updates).eq("id", id).select("*, categories:game_categories(category_id, categories:categories(*))").single();
  if (error) return gameWriteError(supabase, error, updates);

  if (categoryNames?.length) {
    resolvedCategoryIds = await resolveCategories(supabase, categoryNames);
  }

  if (resolvedCategoryIds !== undefined) {
    await supabase.from("game_categories").delete().eq("game_id", id);
    if (resolvedCategoryIds.length > 0) {
      await supabase.from("game_categories").insert(
        resolvedCategoryIds.map((catId: string) => ({ game_id: id, category_id: catId }))
      );
    }
  }

  if (tagIds !== undefined) {
    await supabase.from("game_tags").delete().eq("game_id", id);
    if (tagIds.length > 0) {
      await supabase.from("game_tags").insert(
        tagIds.map((tagId) => ({ game_id: id, tag_id: tagId }))
      );
    }
  }

  if (seriesIds !== undefined) {
    await supabase.from("game_series").delete().eq("game_id", id);
    if (seriesIds.length) {
      await supabase.from("game_series").insert(
        seriesIds.map((seriesId, index) => ({ game_id: id, series_id: seriesId, sort_order: index })),
      );
    }
  }

  revalidateGameChange(existing, await getGameCacheSnapshot(id));

  return NextResponse.json({ data });
}

export async function DELETE(request: NextRequest) {
  if (!await getAuthenticatedAdmin()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const supabase = createAdminClient();

  const game = await getGameCacheSnapshot(id);

  const { error } = await supabase.from("games").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (game) {
    revalidateGameChange(game, null);
  }

  return NextResponse.json({ success: true });
}
