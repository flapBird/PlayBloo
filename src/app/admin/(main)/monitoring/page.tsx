import { createAdminClient } from "@/lib/supabase/admin";
import { currentChart } from "@/lib/trending-feed";
import { HOUR } from "@/lib/trending";
import { readMetric, readRecentMetric, summarize } from "@/lib/metrics";
import {
  MONITORING_HISTORY_DAYS,
  SITEMAP_SHARD_THRESHOLD,
} from "@/lib/constants";
import { MonitoringPanel, type MonitoringData } from "@/components/admin/MonitoringPanel";

export const dynamic = "force-dynamic";

async function getMonitoringData(): Promise<MonitoringData> {
  const supabase = createAdminClient();
  const [renderSamples, sitemapSamples, urlSamples, slowestRenders, publishedGames, chart] = await Promise.all([
    readMetric("game_render_ms", MONITORING_HISTORY_DAYS),
    readMetric("sitemap_generate_ms", MONITORING_HISTORY_DAYS),
    readMetric("sitemap_urls", MONITORING_HISTORY_DAYS),
    readRecentMetric("game_render_ms", 1),
    supabase.from("games").select("id", { count: "exact", head: true }).eq("is_published", true),
    currentChart(),
  ]);

  const render = summarize(renderSamples);
  const sitemap = summarize(sitemapSamples);
  const urls = summarize(urlSamples);
  const published = publishedGames.count || 0;

  return {
    trending: chart && {
      at: new Date(chart.hour * HOUR).toISOString(),
      windows: chart.windows,
      active: chart.ids.length,
    },
    publishedGames: published,
    sitemapUrls: urls.latest || 0,
    shardThreshold: SITEMAP_SHARD_THRESHOLD,
    shardUsage: SITEMAP_SHARD_THRESHOLD ? published / SITEMAP_SHARD_THRESHOLD : 0,
    gameRender: {
      count: render.count,
      latest: render.latest,
      p50: render.p50,
      p95: render.p95,
      max: render.max,
      average: render.average,
      daily: render.daily,
    },
    sitemapGenerate: {
      count: sitemap.count,
      latest: sitemap.latest,
      p50: sitemap.p50,
      p95: sitemap.p95,
      max: sitemap.max,
      average: sitemap.average,
      daily: sitemap.daily,
    },
    slowestRenders: slowestRenders.slice(0, 10).map((sample) => ({
      slug: sample.detail || "—",
      durationMs: sample.value,
    })),
    historyDays: MONITORING_HISTORY_DAYS,
  };
}

export default async function AdminMonitoring() {
  const data = await getMonitoringData();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Monitoring</h1>
        <p className="text-sm text-muted-foreground">
          Cache hits, render times, sitemap generation and trending activity
        </p>
      </div>

      <MonitoringPanel initial={data} />
    </div>
  );
}
