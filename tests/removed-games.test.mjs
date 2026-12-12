import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const SCRIPT = fileURLToPath(new URL('../scripts/build-removed-games.mjs', import.meta.url));

/** The slugs the database still holds, every one of them on one page. */
const DATABASE = { slugs: ['alive-one', 'alive-two'], answers: true };
const database = createServer((request, response) => {
  if (!DATABASE.answers) { request.socket.destroy(); return; }
  const rows = DATABASE.slugs.map((slug) => ({ slug }));
  response.setHeader('content-range', `0-${rows.length - 1}/${rows.length}`);
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(rows));
});
await new Promise((resolve) => database.listen(0, '127.0.0.1', resolve));
test.after(() => new Promise((resolve) => database.close(resolve)));

/** A temporary project with its own list, extra file and backup directories. */
async function project({ list, extra = [], backups = [] }, databaseUrl = `http://127.0.0.1:${database.address().port}`) {
  const dir = await mkdtemp(join(tmpdir(), 'removed-games-'));
  const reports = join(dir, 'reports');
  await mkdir(reports);
  for (const name of backups) {
    await mkdir(join(reports, name));
    await writeFile(join(reports, name, 'games.json'), JSON.stringify({ games: [{ slug: 'backup-gone' }] }));
  }
  const paths = { list: join(dir, 'list.json'), extra: join(dir, 'extra.json') };
  await writeFile(paths.list, JSON.stringify(list));
  await writeFile(paths.extra, JSON.stringify({ note: 'test', slugs: extra }));
  const env = {
    ...process.env,
    REMOVED_GAMES_OUTPUT: paths.list, REMOVED_GAMES_EXTRA: paths.extra, REMOVED_GAMES_REPORTS_DIR: `${reports}/`,
    NEXT_PUBLIC_SUPABASE_URL: databaseUrl, SUPABASE_SERVICE_ROLE_KEY: 'test',
  };
  const run = async (...args) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], { env });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk; });
    child.stderr.on('data', (chunk) => { output += chunk; });
    const code = await new Promise((resolve) => child.on('exit', resolve));
    return {
      code, output,
      list: JSON.parse(await readFile(paths.list, 'utf8')),
      extra: JSON.parse(await readFile(paths.extra, 'utf8')).slugs,
    };
  };
  return { run, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
/** The database as it is between tests. */
const reset = (t) => t.after(() => { DATABASE.slugs = ['alive-one', 'alive-two']; DATABASE.answers = true; });

test('the list is the sources minus every game the database still holds', async (t) => {
  const app = await project({ list: ['gone-one', 'alive-two'], extra: ['extra-gone', 'extra-alive'], backups: ['deleted-games-backup-2026-01-01', 'other-report'] });
  t.after(app.cleanup);
  DATABASE.slugs = ['alive-one', 'alive-two', 'extra-alive'];
  reset(t);
  const result = await app.run();
  assert.equal(result.code, 0, result.output);
  // `extra-alive` is recorded as a removal but the game exists, so it stays out.
  assert.deepEqual(result.list, ['backup-gone', 'extra-gone', 'gone-one']);
  assert.equal(result.extra.join(), 'extra-gone,extra-alive', 'a plain build does not touch the extra file');
});

test('a pruned reports directory cannot shrink the list', async (t) => {
  const app = await project({ list: ['gone-one', 'alive-two'] });
  t.after(app.cleanup);
  const result = await app.run();
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(result.list, ['gone-one']);
});

test('a restored game leaves the list on the next build', async (t) => {
  const app = await project({ list: ['gone-one', 'alive-two'] });
  t.after(app.cleanup);
  DATABASE.slugs = ['alive-one', 'alive-two', 'gone-one'];
  reset(t);
  const result = await app.run();
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(result.list, []);
});

test('--add records a removal only when the game really is gone', async (t) => {
  const app = await project({ list: ['gone-one'], extra: ['extra-gone'] });
  t.after(app.cleanup);
  const result = await app.run('--add', 'removed-today,alive-one');
  assert.equal(result.code, 0, result.output);
  assert.deepEqual(result.extra, ['extra-gone', 'removed-today']);
  assert.deepEqual(result.list, ['extra-gone', 'gone-one', 'removed-today']);
});

test('without a readable database the build keeps the committed list', async (t) => {
  const app = await project({ list: ['gone-one', 'alive-two'] });
  t.after(app.cleanup);
  DATABASE.answers = false;
  reset(t);
  const soft = await app.run('--soft');
  assert.equal(soft.code, 0, soft.output);
  assert.match(soft.output, /keeping the committed list/);
  assert.deepEqual(soft.list, ['gone-one', 'alive-two']);
  const strict = await app.run();
  assert.equal(strict.code, 1);
  assert.deepEqual(strict.list, ['gone-one', 'alive-two']);
});

test('a read without a total is refused: a list cut short is exactly the one not to trust', async (t) => {
  // No content-range, so the script cannot know whether it saw every game.
  const partial = createServer((_request, response) => { response.setHeader('content-type', 'application/json'); response.end('[]'); });
  await new Promise((resolve) => partial.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => partial.close(resolve)));
  const app = await project({ list: ['gone-one', 'alive-two'] }, `http://127.0.0.1:${partial.address().port}`);
  t.after(app.cleanup);
  const strict = await app.run();
  assert.equal(strict.code, 1);
  assert.match(strict.output, /carried no total/);
  assert.deepEqual(strict.list, ['gone-one', 'alive-two']);
  const soft = await app.run('--soft');
  assert.equal(soft.code, 0);
  assert.deepEqual(soft.list, ['gone-one', 'alive-two']);
});
