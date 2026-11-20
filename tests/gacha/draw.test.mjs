import assert from "node:assert/strict";
import { test } from "node:test";
import { drawGachaGames } from "../../src/lib/gacha-shared.ts";

function games(count, rarity, playsOnSite) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${rarity}-${i}`, rarity, playsOnSite,
  }));
}

const embedded = games(8, "epic", true);
const external = [...games(100, "common", false), ...games(30, "rare", false)];
const pool = [...external, ...embedded];

test("lower external tiers cannot displace uncollected embedded games", () => {
  const owned = new Set([embedded[0].id]);
  for (const size of [3, 4, 5]) {
    for (const themed of [true, false]) {
      const pack = drawGachaGames(pool, owned, size, themed);
      assert.equal(pack.length, size);
      assert.ok(pack.every((game) => game.playsOnSite && !owned.has(game.id)));
      assert.equal(new Set(pack.map((game) => game.id)).size, size);
    }
  }
});

test("collected on-site games fill reserved slots and leave room for a fresh external game", () => {
  const owned = new Set(embedded.map((game) => game.id));
  for (const size of [3, 4, 5]) {
    const pack = drawGachaGames(pool, owned, size, false);
    assert.equal(pack.filter((game) => game.playsOnSite).length, size - 1);
    assert.ok(!owned.has(pack.at(-1).id));
  }
});

test("the last slot can satisfy the rarity floor when all embedded games are common", () => {
  const pool = [...games(8, "common", true), ...games(4, "rare", false)];
  const pack = drawGachaGames(pool, new Set(), 5, false);
  assert.equal(pack.filter((game) => game.playsOnSite).length, 4);
  assert.equal(pack.at(-1).rarity, "rare");
});

test("small and empty pools draw only the distinct games available", () => {
  const pool = [embedded[0], external[0]];
  const pack = drawGachaGames(pool, new Set(), 5, true);
  assert.deepEqual(pack, pool);
  assert.deepEqual(drawGachaGames([], new Set(), 5, false), []);
});
