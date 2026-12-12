import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = await readFile(new URL("../src/proxy.ts", import.meta.url), "utf8");
const removedSlugs = JSON.parse(await readFile(new URL("../src/lib/removed-game-slugs.json", import.meta.url), "utf8"));
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function load({ resolved = null } = {}) {
  const exports = {}, lookups = [];
  vm.runInNewContext(compiled, { exports, URL, Response, require(name) {
    if (name === "next/server") return {
      NextResponse: {
        rewrite: (url) => ({ type: "rewrite", pathname: url.pathname }),
        redirect: (url, status) => ({ type: "redirect", location: url.pathname, status }),
      },
    };
    if (name === "@/lib/slug-rescue") {
      return { resolvePastedGameSlug: async (slug) => { lookups.push(slug); return resolved; } };
    }
    if (name === "@/lib/removed-game-slugs.json") return { default: removedSlugs };
    throw new Error(`Unexpected import: ${name}`);
  } });
  return { proxy: exports.proxy, config: exports.config, lookups };
}

const request = (url) => {
  const nextUrl = new URL(url);
  // NextURL carries a clone method that the platform URL does not have.
  nextUrl.clone = () => new URL(url);
  return { url, nextUrl, headers: new Headers() };
};

test("a removed game answers 410 from the proxy, without reaching the page", async () => {
  const { proxy, lookups } = load();
  const response = await proxy(request("https://playbloo.net/game/dont-slip"));
  assert.equal(response.status, 410);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(await response.text(), /This game has been removed/);
  assert.deepEqual(lookups, []);
});

test("every slug in the generated list is answered with 410, in any letter case", async () => {
  const { proxy } = load();
  assert.ok(removedSlugs.length > 900);
  for (const slug of removedSlugs) {
    const asked = removedSlugs.indexOf(slug) % 2 ? slug.toUpperCase() : slug;
    assert.equal((await proxy(request(`https://playbloo.net/game/${asked}`))).status, 410, slug);
  }
});

test("a restored game is not reported as removed", async () => {
  // Deleted in the 2026-12-06 clean-up and published again afterwards: the
  // generated list leaves it out because its row exists.
  assert.ok(!removedSlugs.includes("i-can-smell-you-from-here"));
  const { proxy } = load();
  assert.equal(await proxy(request("https://playbloo.net/game/i-can-smell-you-from-here")), undefined);
});

test("a slug that is not on the list never renders the removed page, whatever it contains", async () => {
  const { proxy } = load();
  for (const path of ["/game/%3Cscript%3Ealert(1)%3C%2Fscript%3E", "/game/%3Cb%3Edont-slip", "/game/dont-slip-2"]) {
    const response = await proxy(request(`https://playbloo.net${path}`));
    assert.equal(response, undefined, path);
  }
});

test("a canonical slug falls through to the page without any lookup", async () => {
  const { proxy, lookups } = load();
  assert.equal(await proxy(request("https://playbloo.net/game/my-sweet-pets-demo")), undefined);
  assert.deepEqual(lookups, []);
});

test("a pasted slug is still rescued with a permanent redirect", async () => {
  const { proxy, lookups } = load({ resolved: "my-sweet-pets-demo" });
  const response = await proxy(request("https://playbloo.net/game/my-sweet-pets-demo%E3%80%82"));
  assert.deepEqual(response, { type: "redirect", location: "/game/my-sweet-pets-demo", status: 308 });
  assert.deepEqual(lookups, ["my-sweet-pets-demo%E3%80%82"]);
});

test("an unresolvable paste falls through to the regular not-found page", async () => {
  const { proxy } = load();
  assert.equal(await proxy(request("https://playbloo.net/game/%E6%88%91%E7%9A%84%E7%94%9C%E8%9C%9C%E5%AE%A0%E7%89%A9")), undefined);
});

test("category pagination is rewritten to its own path", async () => {
  const { proxy } = load();
  assert.deepEqual(await proxy(request("https://playbloo.net/category/puzzle?page=3")), { type: "rewrite", pathname: "/category/puzzle/page/3" });
  assert.equal(await proxy(request("https://playbloo.net/category/puzzle")), undefined);
});
