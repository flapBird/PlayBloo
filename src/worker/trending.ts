import { HOUR, publishChart, type Counter } from "../lib/trending";

// The OpenNext request context isn't active in a scheduled handler. Use the
// Worker's bindings directly, and never write back to games or updated_at.
export interface TrendingBindings {
  METRICS_BUCKET: Parameters<typeof publishChart>[0];
  NEXT_PUBLIC_SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}

export async function snapshotTrending(env: TrendingBindings, scheduledTime: number) {
  const hour = Math.floor(scheduledTime / HOUR);
  if (hour !== Math.floor(Date.now() / HOUR)) throw new Error("Missed trending snapshot hour");
  const url = new URL("/rest/v1/games", env.NEXT_PUBLIC_SUPABASE_URL);
  url.searchParams.set("select", "id,created_at,iframe_url,play_count,external_click_count");
  url.searchParams.set("is_published", "eq.true");
  url.searchParams.set("order", "id.asc");
  url.searchParams.set("limit", "500");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const games: Counter[] = [];
  for (;;) {
    const response = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Trending counters returned HTTP ${response.status}`);
    const page: Counter[] = await response.json();
    if (!page.length) break;
    games.push(...page);
    if (page.length < 500) break;
    url.searchParams.set("id", `gt.${page[page.length - 1].id}`);
  }
  await publishChart(env.METRICS_BUCKET, games, hour);
}
