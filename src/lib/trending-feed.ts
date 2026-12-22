import "server-only";

import { getMetricsBucket } from "@/lib/metrics";
import { readChart } from "@/lib/trending";
import { createAdminClient } from "@/lib/supabase/admin";

export function publishedGames(fields: string) {
  return createAdminClient().from("games").select<string, { id: string }>(fields, { count: "exact" }).eq("is_published", true);
}

export function currentChart() {
  return readChart(getMetricsBucket());
}

// Apply search and publication filters before slicing. Only fetch full cards
// for this page, even when a game deep in the catalogue takes first place.
export async function trendingPage(
  fields: string, from: number, limit: number,
  filter: (query: ReturnType<typeof publishedGames>) => ReturnType<typeof publishedGames> = (query) => query,
) {
  const chart = await currentChart();
  const byPlays = (columns: string) => filter(publishedGames(columns))
    .order("play_count", { ascending: false }).order("id");
  if (!chart?.ids.length) return byPlays(fields).range(from, from + limit - 1);

  const ids = new Set<string>();
  for (let offset = 0; ; offset += 500) {
    const page = await byPlays("id").range(offset, offset + 499);
    if (page.error) return page;
    for (const row of page.data) ids.add(String(row.id));
    if (page.data.length < 500 || offset + 500 >= (page.count ?? Infinity)) break;
  }
  const count = ids.size;
  const active = chart.ids.filter((id) => ids.delete(id));
  const selected = [...active, ...ids].slice(from, from + limit);
  if (!selected.length) return { data: [], count, error: null, status: 200 };
  const page = await publishedGames(fields).in("id", selected);
  if (page.error) return page;
  const positions = new Map(selected.map((id, i) => [id, i]));
  page.data.sort((a, b) => positions.get(a.id)! - positions.get(b.id)!);
  return { ...page, count };
}
