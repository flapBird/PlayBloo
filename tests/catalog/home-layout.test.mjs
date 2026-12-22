import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const compile = (path) => ts.transpileModule(
  readFileSync(new URL(`../../src/${path}.ts`, import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

const { composeHomeRows } = (() => {
  const require = (name) => {
    if (name === '@/lib/constants') return { NEW_GAME_BADGE_DAYS: 14, UPDATED_GAME_BADGE_DAYS: 14 };
    if (name === '@/lib/game-utils') return gameUtils;
    throw new Error(`Unexpected import ${name}`);
  };
  const load = (path) => {
    const exports = {};
    vm.runInNewContext(compile(path), { exports, require });
    return exports;
  };
  const gameUtils = load('lib/game-utils');
  return load('lib/home-layout');
})();

const game = (slug, extra = {}) => ({ id: slug, slug, title: slug, thumbnail_url: `/${slug}.webp`, iframe_url: null, ...extra });
/** A game that runs on PlayBloo. */
const playable = (slug, extra = {}) => game(slug, { iframe_url: `https://cdn.test/games/${slug}/index.html`, ...extra });
const numbered = (prefix, count, make = game) => Array.from({ length: count }, (_, index) => make(`${prefix}-${String(index + 1).padStart(2, '0')}`));
const slugs = (games) => games.map((entry) => entry.slug);
const feed = (games) => ({ games, failed: false });
/** The rows come out of another context; compare them as plain values. */
const equal = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);

/** A homepage's worth of data; each feed is longer than its row, like the real ones. */
function rowsFor({ topBar = numbered('tb', 12), newest = numbered('new', 22), trending = numbered('trend', 40), instant = numbered('play', 30, playable), picks = numbered('pick', 12, playable), spotlights = [], released = [] } = {}) {
  return composeHomeRows({
    topBar,
    feeds: { newest: feed(newest), trending: feed(trending), released: feed(released), instant: feed(instant) },
    spotlights,
    picks,
  });
}

test('the chart can repeat Top Picks, while New games and Featured avoid both', () => {
  const topBar = numbered('tb', 12);
  const rows = rowsFor({
    topBar,
    newest: [game('tb-03'), ...numbered('new', 21)],
    trending: [game('tb-05'), game('new-02'), ...numbered('trend', 38)],
    picks: [playable('trend-01'), playable('trend-02'), playable('new-01'), playable('tb-01'), ...numbered('pick', 8, playable)],
    instant: [playable('pick-01'), playable('trend-03'), ...numbered('play', 28, playable)],
  });
  equal(slugs(rows.newest), slugs(numbered('new', 13).filter(g => g.slug !== 'new-02')));
  equal(slugs(rows.trending), ['tb-05', 'new-02', ...slugs(numbered('trend', 10))]);
  equal(slugs(rows.featured), [...slugs(numbered('pick', 8, playable)), ...slugs(numbered('play', 4, playable))]);
  const onScreen = [...slugs(topBar), ...slugs(rows.newest), ...slugs(rows.trending), ...slugs(rows.featured)];
  assert.equal(new Set(onScreen).size, onScreen.length - 1);
});

test('a cover anywhere on the top bar is not repeated, and the row still has twelve', () => {
  const rows = rowsFor({ newest: [...numbered('tb', 4), ...numbered('new', 18)] });
  equal(slugs(rows.newest), slugs(numbered('new', 12)));
  // Covers outside the first viewport are reserved too.
  const further = rowsFor({ newest: [game('tb-12'), ...numbered('new', 18)] });
  assert.equal(further.newest[0].slug, 'new-01');
});

test('the editors’ picks keep their order; repeats give way to stand-ins', () => {
  const rows = rowsFor({ picks: [playable('trend-02'), playable('trend-01'), ...numbered('pick', 10, playable)] });
  equal(slugs(rows.featured), [...slugs(numbered('pick', 10, playable)), 'play-01', 'play-02']);
});

test('stand-ins only run on PlayBloo and were not shown above', () => {
  const rows = rowsFor({
    picks: [playable('trend-01'), playable('trend-02'), ...numbered('pick', 10, playable)],
    instant: [
      playable('pick-01'), game('offsite-01'), playable('trend-05'), game('offsite-02'),
      ...numbered('play', 3, playable),
    ],
  });
  // Two picks repeat, so the last two cards are stand-ins: the games of the
  // playable row that run on PlayBloo and were not shown above, most played
  // first. The off-site games ahead of them are passed over, not counted.
  equal(slugs(rows.featured), [...slugs(numbered('pick', 10, playable)), 'play-01', 'play-02']);
});

test('the strip stays as long as the editors’ list, and is left out when none of it is left', () => {
  assert.equal(rowsFor().featured.length, 12);
  assert.equal(rowsFor({ picks: [...numbered('trend', 6, playable), ...numbered('pick', 6, playable)] }).featured.length, 12);
  equal(rowsFor({ picks: numbered('trend', 12, playable) }).featured, []);
  // With fewer games to stand in than repeats, the strip is simply shorter.
  assert.equal(rowsFor({ picks: [playable('trend-01'), playable('trend-02'), playable('pick-01')], instant: [playable('play-01')] }).featured.length, 2);
});

test('a feed that could not be loaded is an empty row and holds the others back from nothing', () => {
  const rows = rowsFor({ newest: [], picks: [playable('new-01'), ...numbered('pick', 11, playable)] });
  equal(rows.newest, []);
  // With no New games row there is nothing in it to repeat, so the pick stays.
  assert.equal(rows.featured[0].slug, 'new-01');
});

test('category rows keep their own rule: nothing from the top bar or trending, and at least eight games', () => {
  const spotlight = (slug, games) => ({ category: { id: slug, name: slug, slug }, games });
  const rows = rowsFor({ spotlights: [
    spotlight('horror', [game('tb-11'), game('trend-03'), ...numbered('h', 9), game('no-cover', { thumbnail_url: null })]),
    spotlight('thin', numbered('t', 7)),
    spotlight('next', [game('h-01'), ...numbered('n', 9)]),
  ] });
  equal(rows.categoryRows.map((row) => row.category.slug), ['horror', 'next']);
  equal(slugs(rows.categoryRows[0].games), slugs(numbered('h', 9)));
  equal(slugs(rows.categoryRows[1].games), slugs(numbered('n', 9)));
});

test('the chart always starts at one, even when the winner is pinned', () => {
  const rows = rowsFor({ trending: [game('tb-01'), game('new-02'), game('third')] });
  equal(slugs(rows.trending), ['tb-01', 'new-02', 'third']);
  assert.equal(rows.ranks.get('third'), 3);
  assert.equal(rows.ranks.get('tb-01'), 1);
});

test('categories, playable games and releases share the page-wide exclusion set', () => {
  const rows = rowsFor({
    spotlights: [
      { category: { slug: 'thin' }, games: [game('new-01'), game('pick-01'), ...numbered('play', 7)] },
      { category: { slug: 'full' }, games: [game('new-02'), game('pick-02'), ...numbered('cat', 12)] },
    ],
    instant: [game('external'), playable('cat-01'), playable('play-01'), ...numbered('play', 60, playable)],
    released: [game('new-01'), game('play-01'), game('cat-10'), ...numbered('release', 24)],
  });
  assert.equal(rows.categoryRows.length, 1);
  equal(slugs(rows.categoryRows[0].games), slugs(numbered('cat', 10)));
  equal(slugs(rows.instant), slugs(numbered('play', 12)));
  equal(slugs(rows.released), slugs(numbered('release', 12)));
});

test('a featured stand-in does not reappear in the playable row', () => {
  const rows = rowsFor({ picks: [game('tb-01'), game('pick-01')] });
  equal(slugs(rows.featured), ['pick-01', 'play-01']);
  assert.equal(rows.instant[0].slug, 'play-02');
  equal(rowsFor({ instant: [], released: [] }).instant, []);
});
