import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';

const compile = async (path) => ts.transpileModule(await readFile(new URL(path, import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

/** Render the game page's level strip the way the server does, without client code. */
async function loadJump() {
  const exports = {};
  const prefetched = [];
  vm.runInNewContext(await compile('../../src/components/levels/LevelJump.tsx'), { exports, require(name) {
    if (name === 'react/jsx-runtime') return jsx;
    if (name === 'next/link') return { default: ({ prefetch, ...props }) => {
      prefetched.push([props.href, prefetch === undefined ? 'default' : prefetch]);
      return jsx.jsx('a', props);
    } };
    if (name === 'lucide-react') return { ArrowRight: () => null, Lightbulb: () => null };
    throw new Error(`Unexpected import ${name}`);
  } });
  return async (levels, gameSlug = 'example') => {
    prefetched.length = 0;
    const html = renderToStaticMarkup(jsx.jsx(exports.LevelJump, { gameSlug, levels }));
    return { html, prefetched: [...prefetched] };
  };
}

const levels = (count) => Array.from({ length: count }, (_, index) => ({
  id: `id-${index + 1}`, level_number: index + 1, slug: `example-level-${index + 1}`, title: `Example Level ${index + 1} Walkthrough`,
}));
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

test('every published level is a plain link named after its level', async () => {
  const render = await loadJump();
  const { html, prefetched } = await render(levels(18));
  const links = [...html.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((match) => text(match[1]));
  // The strip, not the index, is where the game page links to its levels:
  // one link to the index, then one named link per level.
  assert.equal(links.length, 19);
  assert.deepEqual(links.slice(0, 4), ['All walkthroughs', 'Level 1', 'Level 2', 'Level 3']);
  assert.equal(links.at(-1), 'Level 18');
  assert.deepEqual(hrefs(html).slice(0, 3), ['/game/example/level', '/game/example/level/example-level-1', '/game/example/level/example-level-2']);
  // One level page is a large payload, so the strip never asks for them up front.
  assert.deepEqual(prefetched[0], ['/game/example/level', 'default']);
  assert.ok(prefetched.slice(1).every(([, mode]) => mode === false));
});

test('a game without walkthroughs gets no strip at all', async () => {
  const render = await loadJump();
  assert.equal((await render([])).html, '');
});

test('levels past the third row fold away but stay in the HTML', async () => {
  const render = await loadJump();
  const { html } = await render(levels(40));
  const [open, folded] = html.split(/<details\b/);
  assert.equal(hrefs(open).length, 28);
  assert.equal(hrefs(folded).length, 13);
  assert.match(folded, /<summary[^>]*>Show 13 more levels<\/summary>/);
  assert.ok(hrefs(folded).includes('/game/example/level/example-level-40'));
  const singular = (await render(levels(28))).html;
  assert.match(singular, /Show 1 more level<\/summary>/);
  assert.doesNotMatch((await render(levels(27))).html, /<details>/);
});

/** Load the shared level read against a stand-in database and return what it asked for. */
async function loadReader(result) {
  const exports = {};
  const filters = [];
  const order = [];
  const query = { select() { return this; }, eq(column, value) { filters.push([column, value]); return this; },
    order(column, options) { order.push([column, options]); return this; }, abortSignal() { return this; },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); } };
  vm.runInNewContext(await compile('../../src/lib/levels.ts'), { exports, AbortSignal, require(name) {
    if (name === 'server-only' || name === 'react') return name === 'react' ? { cache: (fn) => fn } : {};
    if (name === '@/lib/query-timeout') return { queryTimeout: (ms) => ms };
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => ({ from: () => query }) };
    throw new Error(`Unexpected import ${name}`);
  } });
  const rows = await exports.getPublishedLevels('game-1');
  return { rows, filters, order };
}

test('the level list reads published levels of the one game in level order', async () => {
  const { rows, filters, order } = await loadReader({ data: [{ id: 'a', level_number: 2 }], error: null });
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [{ id: 'a', level_number: 2 }]);
  assert.deepEqual(filters, [['game_id', 'game-1'], ['is_published', true]]);
  // The query options come from another realm, so they are copied across before comparing.
  assert.deepEqual(JSON.parse(JSON.stringify(order)), [['level_number', { ascending: true }]]);
});

test('a failed level read throws instead of storing an empty list', async () => {
  await assert.rejects(loadReader({ data: null, error: { message: 'timeout' } }), /Could not load levels: timeout/);
});
