import type { MetricsBucket } from "./metrics";

// One cumulative sample per hour, plus a small, pre-ranked index for readers.
// A ring keeps retention bounded without requiring a bucket lifecycle rule.
export const HOUR = 3_600_000;
const PREFIX = "metrics/trending/v1";
export const CHART_KEY = `${PREFIX}/chart.json`;
const snapshotKey = (hour: number) => `${PREFIX}/hours/${hour % 337}.json`;

export interface Counter {
  id: string;
  created_at: string;
  iframe_url: string | null;
  play_count: number;
  external_click_count: number;
}
interface Snapshot {
  hour: number;
  // Separate keys prevent a change of play mode from looking like a spike.
  totals: Record<string, number>;
}
export interface Chart {
  hour: number;
  windows: number[];
  ids: string[];
}

type Storage = Pick<MetricsBucket, "get" | "put">;

function counterKey(game: Counter) {
  return game.iframe_url?.trim() ? game.id : `out/${game.id}`;
}

function makeSnapshot(hour: number, games: Counter[]): Snapshot {
  const totals: Record<string, number> = {};
  for (const game of games) {
    const count = game.iframe_url?.trim() ? game.play_count : game.external_click_count;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid game counter");
    totals[counterKey(game)] = count;
  }
  return { hour, totals };
}

function rank(games: Counter[], now: Snapshot, day?: Snapshot, week?: Snapshot, fortnight?: Snapshot): Chart {
  const windows: number[] = [];
  if (day) windows.push(24);
  if (week) windows.push(168);
  if (week && fortnight) windows.push(336);
  const rows = games.map((game) => {
    const key = counterKey(game);
    const total = now.totals[key];
    function since(sample?: Snapshot) {
      if (!sample) return undefined;
      // Only a genuinely new title starts at zero. A republished title
      // or a changed play mode may already have years of activity.
      const before = sample.totals[key] ?? (Date.parse(game.created_at) > sample.hour * HOUR ? 0 : undefined);
      return before === undefined || total < before ? undefined : total - before;
    }
    const daily = since(day) ?? 0;
    const weekly = since(week) ?? 0;
    const bothWeeks = since(fortnight);
    const previous = bothWeeks === undefined ? undefined : bothWeeks - weekly;
    const growth = previous !== undefined && previous >= 0 ? Math.max(0, weekly - previous) : 0;
    return { id: game.id, daily, weekly, growth, total, score: 0 };
  });
  for (const [field, weight] of [["daily", 0.5], ["weekly", 0.3], ["growth", 0.2]] as const) {
    const max = rows.reduce((best, row) => Math.max(best, row[field]), 0);
    if (max) for (const row of rows) row.score += weight * row[field] / max;
  }
  // Leave inactive games to the catalogue's stable lifetime order.
  const ids = rows.filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || b.daily - a.daily || b.total - a.total || a.id.localeCompare(b.id))
    .map((row) => row.id);
  return { hour: now.hour, windows, ids };
}

export async function publishChart(bucket: Storage, games: Counter[], hour: number) {
  if (!games.length) throw new Error("Empty trending snapshot");
  const latest = await bucket.get(CHART_KEY);
  if (latest && JSON.parse(await latest.text()).hour >= hour) return;

  async function read(offset: number): Promise<Snapshot | undefined> {
    const object = await bucket.get(snapshotKey(hour - offset));
    if (!object) return;
    const sample: Snapshot = JSON.parse(await object.text());
    if (sample.hour === hour - offset && sample.totals) return sample;
  }
  const [day, week, fortnight, existing] = await Promise.all([
    read(24), read(168), read(336), bucket.get(snapshotKey(hour)),
  ]);
  const now = makeSnapshot(hour, games);
  const write = (key: string, data: Snapshot | Chart, previous: { etag: string } | null) =>
    bucket.put(key, JSON.stringify(data), {
      httpMetadata: { contentType: "application/json" },
      onlyIf: previous ? { etagMatches: previous.etag } : { etagDoesNotMatch: "*" },
    });
  if (!await write(snapshotKey(hour), now, existing)) throw new Error("Concurrent trending snapshot");
  const chart = rank(games, now, day, week, fortnight);
  if (!await write(CHART_KEY, chart, latest)) throw new Error("Concurrent chart update");
}

export async function readChart(bucket: Pick<Storage, "get"> | undefined, at = Date.now()): Promise<Chart | null> {
  try {
    const object = await bucket?.get(CHART_KEY);
    if (!object) return null;
    const chart: Chart = JSON.parse(await object.text());
    const age = Math.floor(at / HOUR) - chart.hour;
    if (!Number.isInteger(chart.hour) || age < 0 || age > 3 || !Array.isArray(chart.ids) ||
        !Array.isArray(chart.windows) || !chart.ids.every((id) => typeof id === "string")) return null;
    return chart;
  } catch (error) {
    console.error("Could not read trending chart", error);
    return null;
  }
}
