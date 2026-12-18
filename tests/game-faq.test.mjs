import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/app/api/admin/games/route.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

/** PUT a game against a stand-in database and return the fields it would write. */
async function save(body) {
  const exports = {};
  const updates = [];
  const supabase = {
    from(table) {
      assert.equal(table, 'games');
      return {
        update(fields) {
          updates.push(fields);
          return { eq() { return this; }, select() { return this; }, async single() { return { data: { id: 'id' }, error: null }; } };
        },
      };
    },
  };
  vm.runInNewContext(compiled, { exports, JSON, Object, Array, Boolean, require(name) {
    if (name === 'next/server') return { NextResponse: { json: (data, init) => ({ status: (init && init.status) || 200, data }) } };
    if (name === '@/lib/game-cache') return { getGameCacheSnapshot: async () => ({ slug: 'example' }), revalidateGameChange: () => {} };
    if (name === '@/lib/supabase/admin') return { createAdminClient: () => supabase };
    if (name === '@/lib/admin-auth') return { getAuthenticatedAdmin: async () => true };
    throw new Error(`Unexpected import ${name}`);
  } });
  const response = await exports.PUT({ json: async () => ({ id: 'id', ...body }) });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return updates;
}

test('only complete FAQ pairs reach the database', async () => {
  const [fields] = await save({
    faq: [
      { question: '  Is it free? ', answer: ' Yes. ' },
      { question: '', answer: 'an answer without a question' },
      { question: 'a question without an answer', answer: '   ' },
      { question: 'right type', answer: 5 },
      'not an object',
    ],
  });
  // The route runs in another realm, so its objects are copied across before comparing.
  assert.deepEqual(JSON.parse(JSON.stringify(fields.faq)), [{ question: 'Is it free?', answer: 'Yes.' }]);
});

test('clearing every question stores NULL rather than an empty list', async () => {
  const [fields] = await save({ faq: [] });
  assert.equal(fields.faq, null);
});

test('a save without the field leaves the stored FAQ alone', async () => {
  const [fields] = await save({ title: 'New title' });
  assert.ok(!('faq' in fields));
});
