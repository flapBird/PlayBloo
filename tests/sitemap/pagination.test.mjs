import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../../src/app/sitemap.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

/**
 * The catalogue read moved into `src/lib/catalog.ts`, which pages through
 * Postgres and groups the taxonomy memberships. This file covers what the
 * sitemap does with that catalogue; the paging itself is covered by
 * tests/catalog/paging.test.mjs.
 */
function loadSitemap(catalog, levels = [], { levelError = null } = {}) {
  const exports = {};
  // A thenable stand-in for the PostgREST query builder: it records the range
  // it was limited to and resolves with the matching slice when awaited.
  const paged = (rows, error, hooks = {}) => {
    let start, end;
    const query = {
      select() { return query; },
      eq() { return query; },
      order() { return query; },
      or(filter) {
        assert.ok(filter.includes('view_count.gte.3'));
        assert.ok(filter.includes('iframe_url.like.http*'));
        return query;
      },
      range(first, last) { start = first; end = last; return query; },
      abortSignal() { return query; },
      then(resolve, reject) {
        return Promise.resolve({ data: rows.slice(start, end + 1), count: rows.length, error }).then(resolve, reject);
      },
      ...hooks,
    };
    return query;
  };
  const levelFilters = [];
  const client = {
    from(table) {
      if (table === 'game_levels') {
        return paged(levels, levelError, {
          eq(column, value) { levelFilters.push([column, value]); return this; },
        });
      }
      assert.equal(table, 'games');
      const query = paged(catalog.games.filter(game => game.view_count >= 3), null);
      return query;
    },
  };
  vm.runInNewContext(compiled, { exports, Date, Map, Set, AbortSignal, require(name) {
    if (name === 'next/cache') return { unstable_cache: (fn) => fn };
    if (name === '@/lib/query-timeout') return { queryTimeout: (ms) => ms };
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => client };
    if (name === '@/lib/catalog') return { getCachedCatalog: async () => catalog };
    if (name === '@/lib/guides') return { getGuidesSitemap: () => [] };
    if (name === '@/lib/metrics') return { recordMetric: () => {}, startTimer: () => () => 0 };
    if (name === '@/lib/constants') return { SITE_URL: 'https://playbloo.net', MIN_INDEXABLE_CATEGORY_GAMES: 3, MIN_INDEXABLE_TAG_GAMES: 3, MIN_INDEXABLE_SERIES_GAMES: 3 };
    throw new Error(`Unexpected import ${name}`);
  } });
  exports.default.levelFilters = levelFilters;
  return exports.default;
}

const game = (index) => ({
  id: `id-${index}`,
  slug: `game-${index}`,
  view_count: 3,
  updated_at: index < 1000 ? '2025-05-06T00:00:00Z' : '2026-10-19T00:00:00Z',
});

const catalogOf = (games, overrides = {}) => ({
  games,
  categories: [{ id: 'category', name: 'Puzzle', slug: 'puzzle', updated_at: '2025-01-01T00:00:00Z' }],
  tags: [{ id: 'tag', slug: 'cozy', updated_at: '2025-01-01T00:00:00Z' }],
  series: [{ id: 'series', slug: 'escape-road', updated_at: '2025-01-01T00:00:00Z' }],
  categoryMembership: [],
  tagMembership: [],
  seriesMembership: [],
  ...overrides,
});

test('emits each featured game with its own lastmod across database pages', async () => {
  const games = [...Array.from({ length: 1003 }, (_, index) => game(index))];
  const entries = await loadSitemap(catalogOf(games))();
  const gameEntries = entries.filter(entry => /\/game\/game-\d+$/.test(entry.url));
  assert.equal(gameEntries.length, 1003);
  assert.equal(new Set(gameEntries.map(entry => entry.url)).size, 1003);
  assert.equal(gameEntries[0].lastModified.toISOString(), '2025-05-06T00:00:00.000Z');
  assert.equal(gameEntries.at(-1).lastModified.toISOString(), '2026-10-19T00:00:00.000Z');
});

test('includes a category page once it holds enough published games', async () => {
  const games = Array.from({ length: 5 }, (_, index) => game(index));
  const catalog = catalogOf(games, {
    categoryMembership: [{ id: 'category', gameIds: games.map(entry => entry.id) }],
  });
  const entries = await loadSitemap(catalog)();
  assert.deepEqual(Array.from(entries.filter(entry => entry.url.includes('/category/')), entry => entry.url),
    ['https://playbloo.net/category/puzzle']);
  const categoryEntry = entries.find(entry => entry.url.endsWith('/category/puzzle'));
  assert.ok(categoryEntry, 'category page should be listed');
  assert.equal(categoryEntry.lastModified.toISOString(), '2025-05-06T00:00:00.000Z');
});

test('leaves out a category page that holds too few published games', async () => {
  const games = Array.from({ length: 2 }, (_, index) => game(index));
  const catalog = catalogOf(games, {
    categoryMembership: [{ id: 'category', gameIds: games.map(entry => entry.id) }],
  });
  const entries = await loadSitemap(catalog)();
  assert.ok(!entries.some(entry => entry.url.endsWith('/category/puzzle')));
});

test('handles an empty catalogue', async () => {
  const entries = await loadSitemap(catalogOf([]))();
  assert.equal(entries.filter(entry => /\/game\/game-/.test(entry.url)).length, 0);
  assert.ok(entries.some(entry => entry.url === 'https://playbloo.net/'));
});

test('game entries use canonical detail URLs and omit internal pagination', async () => {
  const entries = await loadSitemap(catalogOf([game(0)]))();
  assert.deepEqual(Array.from(entries.filter(entry => entry.url.includes('/game/')), entry => entry.url),
    ['https://playbloo.net/game/game-0']);
  assert.ok(entries.every(entry => !entry.url.includes('?page=') && !entry.url.includes('/page/')));
});

test('lists each walkthrough page under its game with the level\'s own lastmod', async () => {
  const levels = [
    { slug: 'block-puzzle-torture-level-1', updated_at: '2026-12-18T15:58:42Z', games: { slug: 'block-puzzle-torture' } },
    { slug: 'block-puzzle-torture-level-2', updated_at: '2026-12-19T09:00:00Z', games: [{ slug: 'block-puzzle-torture' }] },
  ];
  const sitemap = loadSitemap(catalogOf([game(0)]), levels);
  const entries = await sitemap();
  const levelEntries = entries.filter(entry => entry.url.includes('/level/'));
  assert.deepEqual(Array.from(levelEntries, entry => entry.url), [
    'https://playbloo.net/game/block-puzzle-torture/level/block-puzzle-torture-level-1',
    'https://playbloo.net/game/block-puzzle-torture/level/block-puzzle-torture-level-2',
  ]);
  assert.equal(levelEntries[0].lastModified.toISOString(), '2026-12-18T15:58:42.000Z');
  assert.equal(levelEntries[1].lastModified.toISOString(), '2026-12-19T09:00:00.000Z');
  // Unpublishing a level or its game has to drop the URL: both are filtered in the query.
  assert.deepEqual(sitemap.levelFilters, [['is_published', true], ['games.is_published', true]]);
});

test('reads walkthrough pages across database pages', async () => {
  const levels = Array.from({ length: 1003 }, (_, index) => ({ slug: `level-${index}`, updated_at: '2026-01-01T00:00:00Z', games: { slug: 'game-0' } }));
  const sitemap = loadSitemap(catalogOf([game(0)]), levels);
  const entries = await sitemap();
  assert.equal(entries.filter(entry => entry.url.includes('/level/level-')).length, 1003);
});

test('a failed walkthrough read fails the sitemap instead of caching a list without levels', async () => {
  const sitemap = loadSitemap(catalogOf([]), [], { levelError: { message: 'timeout' } });
  await assert.rejects(sitemap(), /Could not load sitemap levels: timeout/);
});
