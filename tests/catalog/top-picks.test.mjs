import assert from 'node:assert/strict';
import { test } from 'node:test';
import { topPicks } from '../../src/lib/top-picks.ts';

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
