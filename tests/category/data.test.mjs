import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(await readFile(new URL('../../src/lib/category-data.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function setup(initial, hits = []) {
  const state = { result: initial };
  const calls = [];
  const stored = new Map();
  const client = { from(table) {
    const call = { table, filters: [], order: [] };
    const query = {
      select(columns, options) { call.columns = columns; call.options = options; return query; },
      eq(...args) { call.filters.push(args); return query; },
      in() { call.priority = true; return query; },
      not() { return query; },
      maybeSingle() { call.maybeSingle = true; return query; },
      order(...args) { call.order.push(args); return query; },
      range(...args) { call.range = args; return query; },
      abortSignal(signal) { assert.ok(signal instanceof AbortSignal); return query; },
      then(resolve, reject) { calls.push(call); return Promise.resolve(call.priority ? { data: hits } : state.result).then(resolve, reject); },
    };
    return query;
  } };
  const exports = {};
  vm.runInNewContext(code, { exports, AbortSignal, require(name) {
    if (name === 'server-only') return {};
    if (name === 'react') return { cache: (fn) => fn };
    if (name === 'next/cache') return { unstable_cache: (fn, keys) => async () => {
      const key = JSON.stringify(keys);
      if (!stored.has(key)) stored.set(key, await fn());
      return stored.get(key);
    } };
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => client };
    if (name === '@/lib/query-timeout') return { queryTimeout: (ms) => ms };
    if (name === '@/lib/priority-pages') return { PRIORITY_GAME_SLUGS: ['featured'] };
    if (name === '@/lib/constants') return { PAGE_SIZE: 24 };
    if (name === '@/lib/discovery-data') return { HOME_GAME_CARD_FIELDS: 'id,title,slug,thumbnail_url', normalizePublicGameCards: (data) => data || [] };
    throw new Error(`Unexpected import ${name}`);
  } });
  return { ...exports, state, calls };
}

const category = { id: 'arcade-id', slug: 'arcade', name: 'Arcade' };

test('a failed category read is not cached as missing, and the next read recovers', async () => {
  const app = setup({ data: null, error: { message: 'fetch failed' } });
  await assert.rejects(app.getCategory('arcade'), /Could not load category: fetch failed/);
  app.state.result = { data: category, error: null };
  assert.deepEqual(await app.getCategory('arcade'), category);
  assert.deepEqual(await app.getCategory('arcade'), category);
  assert.equal(app.calls.length, 2);
  assert.ok(app.calls[0].maybeSingle);
});

test('only a successful empty read represents a missing category', async () => {
  const app = setup({ data: null, error: null });
  assert.equal(await app.getCategory('missing'), null);
});

test('games are filtered and paged in the database, including categories above the old ID cap', async () => {
  const app = setup({ data: [{ id: 'game' }], count: 1250, error: null });
  const result = await app.getCategoryGames('arcade-id', 'arcade', 42);
  assert.equal(result.total, 1250);
  assert.equal(result.games.length, 1);
  assert.equal(app.calls.length, 2);
  const call = app.calls[1];
  assert.equal(call.table, 'games');
  assert.match(call.columns, /category_filter:game_categories!inner\(category_id\)/);
  assert.deepEqual(call.filters, [['is_published', true], ['category_filter.category_id', 'arcade-id']]);
  assert.deepEqual(call.range, [984, 1007]);
  assert.equal(call.options.count, 'exact');
  assert.equal(call.order.at(-1)[0], 'id');
});

test('failed game reads reject instead of caching an empty or noindex collection', async () => {
  const app = setup({ data: null, error: { message: 'timeout' } });
  await assert.rejects(app.getCategoryGames('arcade-id', 'arcade', 1), /Could not load category games: timeout/);
  app.state.result = { data: [{ id: 'recovered' }], count: 196, error: null };
  assert.equal((await app.getCategoryGames('arcade-id', 'arcade', 1)).total, 196);
});

test('promoted games occupy first-page slots and the second page starts at the next regular game', async () => {
  const hits = [{ id: 'featured', slug: 'featured' }];
  const regular = Array.from({ length: 23 }, (_, i) => ({ id: String(i) }));
  const app = setup({ data: regular, count: 25 }, hits);
  const first = await app.getCategoryGames('arcade-id', 'arcade', 1);
  assert.equal(first.games.length, 24);
  assert.equal(first.games[0].id, 'featured');
  assert.deepEqual(app.calls.at(-1).range, [0, 22]);
  assert.equal(first.total, 26);
  app.state.result = { data: [{ id: '23' }, { id: '24' }], count: 25 };
  const second = await app.getCategoryGames('arcade-id', 'arcade', 2);
  assert.deepEqual(app.calls.at(-1).range, [23, 46]);
  assert.deepEqual(Array.from(second.games, g => g.id), ['23', '24']);
});
