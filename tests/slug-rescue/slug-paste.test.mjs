import assert from "node:assert/strict";
import { test } from "node:test";

const { asciiSlugHead, cleanPastedSlug, matchGluedTailSlug } = await import("../../src/lib/slug-paste.ts");

test("cleanPastedSlug strips trailing CJK punctuation", () => {
  assert.equal(cleanPastedSlug("my-sweet-pets-demo%E3%80%82"), "my-sweet-pets-demo");
});

test("cleanPastedSlug strips AI citation markers", () => {
  assert.equal(cleanPastedSlug("my-sweet-pets-demo**[citation:1"), "my-sweet-pets-demo");
});

test("cleanPastedSlug folds unicode dashes into the slug separator", () => {
  assert.equal(cleanPastedSlug("drag\u2011race\u2011simulator"), "drag-race-simulator");
});

test("cleanPastedSlug keeps non-ASCII letters glued to the slug", () => {
  // This is why asciiSlugHead exists: CJK letters and zero-width joiners are
  // not punctuation, so cleaning alone can never produce a matchable slug.
  assert.equal(cleanPastedSlug("cold-smoke 雪迹游戏《雪迹》"), "cold-smoke-雪迹游戏-雪迹");
  assert.equal(cleanPastedSlug("30-times-table\u200C"), "30-times-table\u200C");
});

test("asciiSlugHead extracts the slug part before glued non-ASCII tails", () => {
  assert.equal(asciiSlugHead("cold-smoke 雪迹游戏《雪迹》"), "cold-smoke");
  assert.equal(asciiSlugHead("30-times-table\u200C"), "30-times-table");
  assert.equal(asciiSlugHead("to-find-a-home；playbloo打不开就走"), "to-find-a-home");
  assert.equal(asciiSlugHead("mothboy（若打不开可搜索"), "mothboy");
  assert.equal(asciiSlugHead("my-sweet-pets-狗"), "my-sweet-pets");
  assert.equal(asciiSlugHead("Cold-Smoke 雪迹"), "cold-smoke");
});

test("asciiSlugHead returns empty for non-ASCII-first pastes", () => {
  assert.equal(asciiSlugHead("我的甜蜜宠物"), "");
  assert.equal(asciiSlugHead(""), "");
});

test("matchGluedTailSlug redirects shared-link glued tails to their slug", () => {
  const slugs = ["saltline", "sky-fire", "wind-chaser", "pet-the-cat", "cold-smoke", "mega-plane-evolution", "escape-road", "escape-road-2", "escape-road-3"];
  assert.equal(matchGluedTailSlug("saltlinenn", slugs), "saltline");
  assert.equal(matchGluedTailSlug("sky-firenn", slugs), "sky-fire");
  assert.equal(matchGluedTailSlug("pet-the-catnn", slugs), "pet-the-cat");
  assert.equal(matchGluedTailSlug("mega-plane-evolutionnn", slugs), "mega-plane-evolution");
});

test("matchGluedTailSlug ignores dash and digit tails (guessed sequels, not paste junk)", () => {
  const slugs = ["escape-road", "escape-road-2", "escape-road-3"];
  assert.equal(matchGluedTailSlug("escape-road-99", slugs), null);
  assert.equal(matchGluedTailSlug("escape-road-part2", slugs), null);
});

test("matchGluedTailSlug needs one unambiguous head of sufficient length", () => {
  assert.equal(matchGluedTailSlug("saltline", ["saltline"]), null); // empty tail: exact match's job
  assert.equal(matchGluedTailSlug("boundnn", ["bound"]), null); // published slug too short
  assert.equal(matchGluedTailSlug("abctoysxx", ["abctoys", "abctoysx"]), null); // ambiguous
  assert.equal(matchGluedTailSlug("zzzzzznn", ["saltline"]), null); // no head at all
});
