import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const compile = async (path) => ts.transpileModule(
  await readFile(new URL(`../../src/${path}.ts`, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const landingCode = await compile('lib/landing-feeds');
const homeCode = await compile('lib/home-feeds');
const topCode = await compile('lib/top-picks');
const trendingCode = await compile('lib/trending-feed');

const card = (slug) => ({ id: slug, slug, title: slug.toUpperCase(), thumbnail_url: `/${slug}.webp` });
const CATALOGUE = [card('a'), card('b'), card('hidden')];
const PICKS = [{ slug: 'b', blurb: 'B first' }, { slug: 'a', blurb: 'A second' }, { slug: 'hidden', blurb: 'Unpublished' }];

/**
 * A PostgREST-shaped client. Every await on a query is counted, so a test can
 * tell a cached read from one that went back to the database.
 */
function setup() {
  const state = { failing: new Set(), slots: [], ranking: null, homePicks: { data: [], error: null } };
  const calls = [];
  const errors = [];
  const cacheOptions = [];
  const store = new Map();
  const run = (name, rows) => {
    calls.push(name);
    return state.failing.has(name)
      ? { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' }, count: null }
      : rows;
  };
  const client = {
    from(table) {
      let columns = '', slugs = null, range = null;
      const query = {
        select(value) { columns = value; return query; },
        eq() { return query; },
        in(_column, values) { slugs = values; return query; },
        order() { return query; },
        range(from, to) { range = [from, to]; return query; },
        abortSignal() { return query; },
        then(resolve, reject) {
          let rows;
          if (table === 'home_picks') rows = run('home_picks', state.homePicks);
          else if (table === 'home_featured_slots') rows = run('slots', { data: state.slots, error: null });
          else if (table === 'games' && state.chart) {
            const filtered = state.ranking.filter(row => row.published && (!slugs || slugs.includes(row.id)));
            rows = run('chart', {
              data: range ? filtered.slice(range[0], range[1] + 1) : filtered, count: filtered.length, error: null,
            });
          }
          else if (table === 'games' && state.ranking) rows = run('ranking', { data: state.ranking, error: null });
          else if (table === 'games' && slugs) rows = run('pick-games', { data: CATALOGUE.filter(game => slugs.includes(game.slug) && game.slug !== 'hidden'), error: null });
          else rows = run(`games:${columns}:${range?.[0]}`, { data: [card('new-1'), card('new-2')], error: null, count: 2 });
          return Promise.resolve(rows).then(resolve, reject);
        },
      };
      // The chainable builders that never change what the mock returns.
      for (const name of ['not', 'lte', 'gte', 'limit', 'like']) query[name] = () => query;
      return query;
    },
  };
  const require = (name) => {
    if (name === 'server-only') return {};
    if (name === '@/lib/top-picks') return load(topCode);
    if (name === '@/lib/trending-feed') return load(trendingCode);
    if (name === '@/lib/metrics') return { getMetricsBucket: () => undefined };
    if (name === '@/lib/trending') return { readChart: async () => state.chart ?? null };
    // Like Next.js: an entry is found by its key parts (so a function that is
    // created per call still shares it), a resolved value is kept and an error
    // thrown is not.
    if (name === 'next/cache') return { unstable_cache(fn, keyParts, options) {
      cacheOptions.push(options);
      const key = JSON.stringify(keyParts);
      return async () => {
        if (!store.has(key)) store.set(key, await fn());
        return store.get(key);
      };
    } };
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => client };
    if (name === '@/lib/query-timeout') return { queryTimeout: (ms) => ms };
    if (name === '@/lib/constants') return { LANDING_PAGE_SIZE: 36 };
    if (name === '@/lib/discovery-data') return {
      HOME_GAME_CARD_FIELDS: 'card-fields', LEGACY_GAME_CARD_FIELDS: 'legacy-fields', PUBLIC_GAME_CARD_FIELDS: 'public-fields',
      // Like the real helper: every card leaves with a categories array.
      normalizePublicGameCards: (rows) => rows.map((row) => ({ ...row, categories: [] })),
    };
    if (name === '@/lib/category-data') return { getCategory: async () => null, getCategoryGames: async () => ({ games: [] }) };
    if (name === '@/lib/priority-pages') return { HOME_PICKS: PICKS };
    throw new Error(`Unexpected import ${name}`);
  };
  const load = (code) => {
    const exports = {};
    vm.runInNewContext(code, { exports, require, AbortSignal, Promise, console: { error: (...args) => errors.push(args), warn() {} } });
    return exports;
  };
  return { ...load(landingCode), ...load(trendingCode), home: load(homeCode), state, calls, errors, cacheOptions };
}
const plain = (value) => JSON.parse(JSON.stringify(value));
const queryCount = (app) => app.calls.length;

test('each ranking is reused for as long as its page declares', async () => {
  const app = setup();
  for (const sort of ['new', 'popular', 'released']) {
    await app.getCachedLandingPage(sort, 1);
    assert.deepEqual(plain(app.cacheOptions.at(-1)), { revalidate: 3600, tags: ['public-recommendations'] }, sort);
  }
  await app.getCachedLandingPage('trending', 1);
  assert.deepEqual(plain(app.cacheOptions.at(-1)), { revalidate: 1800, tags: ['public-recommendations'] });
  await app.getCachedRecentAdditions();
  assert.deepEqual(plain(app.cacheOptions.at(-1)), { revalidate: 1800, tags: ['public-recommendations'] });
});

test('a failed ranking query is reported once and not kept; the next visit retries', async () => {
  const app = setup();
  app.state.failing.add('games:card-fields:0');
  app.state.failing.add('games:legacy-fields:0');
  assert.deepEqual(plain(await app.getCachedLandingPage('new', 1)), { games: [], total: 0, failed: true });
  assert.deepEqual(plain(await app.getCachedLandingPage('new', 1)), { games: [], total: 0, failed: true });
  assert.equal(queryCount(app), 4, 'both attempts hit the database again');
  assert.equal(app.errors.length, 2);

  app.state.failing.clear();
  const feed = await app.getCachedLandingPage('new', 1);
  assert.equal(feed.failed, false);
  assert.equal(feed.total, 2);
  const requests = queryCount(app);
  assert.deepEqual(plain(await app.getCachedLandingPage('new', 1)), plain(feed));
  assert.equal(queryCount(app), requests, 'a successful page is cached');
});

test('each ranking and page number is its own entry', async () => {
  const app = setup();
  await app.getCachedLandingPage('new', 1);
  await app.getCachedLandingPage('popular', 1);
  await app.getCachedLandingPage('new', 2);
  assert.equal(queryCount(app), 3);
});

test('the weekly additions count is not kept when its query fails', async () => {
  const app = setup();
  app.state.failing.add('games:id:undefined');
  assert.deepEqual(plain(await app.getCachedRecentAdditions()), { weekCount: 0 });
  app.state.failing.clear();
  assert.deepEqual(plain(await app.getCachedRecentAdditions()), { weekCount: 2 });
  const requests = queryCount(app);
  await app.getCachedRecentAdditions();
  assert.equal(queryCount(app), requests);
});

/** What matters about a pick: the card the row renders. */
const brief = (games) => games.map(({ slug, title, categories }) => ({ slug, title, categories }));

test('the curated picks are served from the cache until they change', async () => {
  const app = setup();
  app.state.homePicks = { data: [{ position: 1, blurb: 'Curated', game: card('new-1') }], error: null };
  // Each pick carries the fields a game card renders, not just a title and a cover.
  assert.deepEqual(brief(await app.home.getHomePickGames()), [{ slug: 'new-1', title: 'NEW-1', categories: [] }]);
  const requests = queryCount(app);
  await app.home.getHomePickGames();
  assert.equal(queryCount(app), requests);
});

test('an emptied curated list stays empty instead of falling back', async () => {
  const app = setup();
  app.state.homePicks = { data: [], error: null };
  assert.deepEqual(await app.home.getHomePickGames(), []);
  const requests = queryCount(app);
  assert.deepEqual(await app.home.getHomePickGames(), []);
  assert.equal(queryCount(app), requests);
});

test('a missing picks table shows the published static picks in list order', async () => {
  const app = setup();
  app.state.homePicks = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.home_picks' in the schema cache" } };
  assert.deepEqual(brief(await app.home.getHomePickGames()), [
    { slug: 'b', title: 'B', categories: [] },
    { slug: 'a', title: 'A', categories: [] },
  ]);
  assert.equal(app.errors.length, 0, 'the expected pre-migration state is not an error');
  const requests = queryCount(app);
  await app.home.getHomePickGames();
  assert.equal(queryCount(app), requests, 'the static list is the stable answer and is cached');
});

test('a failed picks read is not kept; the next render reads again', async () => {
  const app = setup();
  app.state.failing.add('home_picks');
  // The static list stands in for that one render, so the strip is never blank.
  assert.equal((await app.home.getHomePickGames()).length, 2);
  assert.equal(app.errors.length, 1);
  assert.equal(queryCount(app), 2, 'curated read, then the static stand-in');
  assert.equal((await app.home.getHomePickGames()).length, 2);
  assert.equal(queryCount(app), 4, 'the failure was not cached');

  app.state.failing.clear();
  app.state.homePicks = { data: [{ position: 1, blurb: 'Curated', game: card('new-1') }], error: null };
  // The editor's blurb is kept in the admin, not returned for the cards.
  assert.deepEqual(brief(await app.home.getHomePickGames()), [{ slug: 'new-1', title: 'NEW-1', categories: [] }]);
  const requests = queryCount(app);
  await app.home.getHomePickGames();
  assert.equal(queryCount(app), requests, 'the recovered list is cached');
});

test('when even the static list cannot be read the strip is empty for one render', async () => {
  const app = setup();
  app.state.failing.add('home_picks').add('pick-games');
  assert.deepEqual(plain(await app.home.getHomePickGames()), []);
  app.state.failing.clear();
  app.state.homePicks = { data: [{ position: 1, blurb: 'Curated', game: card('new-1') }], error: null };
  assert.equal((await app.home.getHomePickGames()).length, 1);
});

test('homepage spreads four chart entries across thirty positions and honours later pins', async () => {
  const { state, home } = setup();
  state.ranking = Array.from({ length: 54 }, (_, i) => card('rank-' + (i + 1)));
  state.slots = [{ position: 1, games: card('rank-1') }, { position: 30, games: null }];
  const { topBar } = await home.getHomeContent();
  assert.equal(topBar.games.length, 30);
  assert.equal(topBar.games[0].slug, 'rank-1');
  const slugs = new Set(topBar.games.map(game => game.slug));
  assert.equal(slugs.size, 30);
  const chart = new Set(state.ranking.slice(0, 12).map(game => game.slug));
  assert.equal(topBar.games.filter(game => chart.has(game.slug)).length, 4);
  assert.equal(topBar.games.slice(0, 6).filter(game => chart.has(game.slug)).length, 2);
  state.slots.push({ position: 17, games: card('rank-15') });
  const extended = (await home.getHomeContent()).topBar.games;
  assert.equal(extended.length, 30);
  assert.equal(extended[16].slug, 'rank-15');
  assert.equal(new Set(extended.map(game => game.slug)).size, 30);
});

test('trending filters before paging, ranks across batches and never brings back unpublished games', async () => {
  const { trendingPage, state } = setup();
  state.ranking = Array.from({ length: 510 }, (_, i) => ({ ...card(String(i)), published: i !== 4 }));
  state.chart = { ids: ['4', '509', '3', '3', '6', 'gone'] };
  const page = await trendingPage('card-fields', 0, 4);
  assert.equal(page.count, 509);
  assert.deepEqual(plain(page.data.map(g => g.id)), ['509', '3', '6', '0']);
  const next = await trendingPage('card-fields', 4, 3);
  assert.deepEqual(plain(next.data.map(g => g.id)), ['1', '2', '5']);
  const filtered = await trendingPage('card-fields', 0, 3, q => q.in('id', ['1', '4', '6', '509']));
  assert.equal(filtered.count, 3);
  assert.deepEqual(plain(filtered.data.map(g => g.id)), ['509', '6', '1']);
});
