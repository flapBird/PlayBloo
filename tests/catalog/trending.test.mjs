import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHART_KEY, HOUR, publishChart, readChart } from '../../src/lib/trending.ts';
import { topPicks } from '../../src/lib/top-picks.ts';

function storage() {
  const values = new Map();
  let writes = 0;
  return {
    values,
    get: async key => values.get(key),
    async put(key, value, { onlyIf }) {
      const current = values.get(key);
      if (current ? current.etag !== onlyIf.etagMatches : onlyIf.etagDoesNotMatch !== '*') return null;
      const obj = { etag: String(++writes), text: async () => value };
      values.set(key, obj);
      return obj;
    },
  };
}

const sample = (id, plays, clicks = 0) => ({
  id, created_at: '2021-01-01', iframe_url: '/embed', play_count: plays, external_click_count: clicks,
});
const start = 480000;
const at = (bucket, offset) => readChart(bucket, (start + offset) * HOUR);

test('snapshots only enable complete windows and ignore duplicate or older triggers', async () => {
  const bucket = storage();
  const write = (offset, count) => publishChart(bucket, [sample('game', count)], start + offset);
  await write(0, 1000);
  assert.deepEqual((await at(bucket, 0)).ids, []);
  await write(24, 1001);
  assert.deepEqual((await at(bucket, 24)).windows, [24]);
  await write(24, 9000);
  await write(1, 1500);
  await write(48, 1002);
  assert.deepEqual((await at(bucket, 48)).ids, ['game']);
  await write(168, 1020);
  assert.deepEqual((await at(bucket, 168)).windows, [168]);
  await write(312, 1030);
  await write(336, 1040);
  assert.deepEqual((await at(bucket, 336)).windows, [24, 168, 336]);
  assert.equal(await at(bucket, 340), null);
  const size = bucket.values.size;
  await write(337, 1041);
  assert.equal(bucket.values.size, size);
  assert.deepEqual((await at(bucket, 337)).windows, []);
  assert.equal(await readChart(undefined), null);
});

test('recent growth can beat a steady hit, with no credit for lifetime totals or double-counted clicks', async () => {
  const bucket = storage();
  const run = (offset, a, b, c) => publishChart(bucket, [
    sample('steady', a), sample('growing', b), sample('inactive', 50000, offset),
    { ...sample('external', offset, c), iframe_url: null },
  ], start + offset);
  await run(0, 1000, 100, 0);
  await run(168, 1100, 100, 0);
  await run(312, 1190, 170, 1);
  await run(336, 1200, 180, 6);
  // steady = .5 + .3, growing = .5 + .24 + .2, external = .25 + .018 + .015
  assert.deepEqual((await at(bucket, 336)).ids, ['growing', 'steady', 'external']);
});

test('new games start at zero but changed play modes, missing baselines and resets cannot spike', async () => {
  const bucket = storage();
  await publishChart(bucket, [sample('reset', 100), sample('switch', 45)], start);
  await publishChart(bucket, [
    sample('reset', 10), { ...sample('switch', 45, 600), iframe_url: null },
    sample('republished', 1000), { ...sample('new', 2), created_at: new Date((start + 1) * HOUR).toISOString() },
  ], start + 24);
  assert.deepEqual((await at(bucket, 24)).ids, ['new']);
  await assert.rejects(publishChart(bucket, [], start + 25));
  assert.equal((await at(bucket, 25)).hour, start + 24);
  assert.ok(bucket.values.has(CHART_KEY));
});

test('Top Picks mixes four pools, leaves recent arrivals visible and honours fixed positions', () => {
  const cards = prefix => Array.from({ length: 40 }, (_, i) => ({ slug: prefix + i, thumbnail_url: 'cover' }));
  const feeds = {
    trending: { games: cards('t') }, newest: { games: cards('n') },
    released: { games: cards('d') }, instant: { games: [] },
  };
  const games = topPicks(feeds, cards('p'), new Map());
  assert.deepEqual(['p', 't', 'n', 'd'].map(prefix => games.filter(g => g.slug.startsWith(prefix)).length), [12, 8, 6, 4]);
  assert.ok(!games.some(g => ['n0', 'n1', 'n2'].includes(g.slug)));
  const pins = new Map(feeds.trending.games.slice(0, 6).map((g, i) => [30 - i, g]));
  const pinned = topPicks(feeds, cards('p'), pins);
  for (const [pos, game] of pins) assert.equal(pinned[pos - 1], game);
  assert.equal(new Set(pinned.map(g => g.slug)).size, 30);
});
