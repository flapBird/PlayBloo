import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";
import { asciiSlugHead, cleanPastedSlug, matchGluedTailSlug } from "./slug-paste";

/**
 * Rescue for /game/<slug> requests that miss because the URL was pasted from
 * somewhere hostile to exact slugs. The not-found log (admin Searches page)
 * keeps filling with the same patterns:
 *   - trailing CJK punctuation from AI-chat/translated-page copies
 *     ("my-sweet-pets-demo%E3%80%82" → "my-sweet-pets-demo。")
 *   - AI citation markers ("my-sweet-pets-demo**[citation:1")
 *   - typographic dashes that break slug equality (drag‑race‑simulator with
 *     U+2011 non-breaking hyphens → drag-race-simulator)
 *   - guessed slugs ("my-sweet-pets" → my-sweet-pets-demo, "footbillion-quiz"
 *     → footbillion)
 *   - the title pasted verbatim, in Chinese ("我的甜蜜宠物")
 *   - non-ASCII letter tails glued to the slug ("cold-smoke 雪迹游戏《雪迹》"
 *     → cold-smoke, retried via the paste's leading ASCII run)
 *   - literal glued tails from shared-link pastes ("saltlinenn" → saltline;
 *     chat apps flatten the newline after a URL into "nn")
 *
 * The resolver normalizes the paste and tries, in order: exact slug, alias
 * table (migration 00011), unambiguous slug prefix, glued-tail slug
 * (slug-paste.ts), head-slug after dropping the last token — first for the
 * cleaned paste, then for its leading ASCII run. Every lookup is bounded by
 * queryTimeout like the game page itself, and every miss returns null so the
 * caller keeps its 404 + demand signal path. Resolved hits redirect and are
 * therefore no longer logged as game_404 — they are demand that got served,
 * not demand to catalogue.
 */

/** One alias and the published game it points at. */
interface AliasRow {
  alias: string;
  slug: string;
}

/**
 * The two whole-table reads the rescue needs, already made. The page-level
 * rescue loads this from the data cache (slug-index.ts) so a run of misses
 * does not re-read Supabase each time; the proxy resolves pastes too rarely
 * to be worth a cache, and passes nothing.
 */
export interface SlugIndex {
  aliases: AliasRow[];
  slugs: string[];
}

async function resolveCleanedSlug(candidate: string, index?: SlugIndex): Promise<string | null> {
  const supabase = createAdminClient();
  // The rescue only runs on a cold not-found render, but that render still
  // shares the game page's abort budget; 1500ms measured as too tight for a
  // remote Supabase round trip (queries silently aborted at ~1.5s and every
  // paste was reported unresolvable), so all reads get the same 4000ms the
  // page itself allows. The reads fire in parallel and are resolved by
  // priority afterwards: exact > alias > prefix > glued-tail > head-token.
  const timeout = (runtimeMs: number) => AbortSignal.timeout(queryTimeout(runtimeMs));
  const gameBy = (column: "slug", value: string) =>
    supabase.from("games").select("slug").eq("is_published", true).eq(column, value).abortSignal(timeout(4000)).maybeSingle();

  const exactPromise = gameBy("slug", candidate);

  // Supabase caps every REST page at 1000 rows (db-max-rows): unpaginated
  // reads silently drop the tail. The alias table now carries a title alias
  // for every published game and the catalogue itself outgrew one page, so
  // both full-table reads page with a stable .order("id") until a short
  // page; five pages bound the loop far above the catalogue size. The full
  // slug list feeds the prefix and glued-tail branches, whose SQL-side
  // like/limit(2) equivalents cannot express a published-slug-as-head match.
  const pageThrough = async <T>(
    build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>,
  ): Promise<T[]> => {
    const rows: T[] = [];
    for (let page = 0; page < 5; page++) {
      const from = page * 1000;
      const { data } = await build(from, from + 999);
      const chunk = data || [];
      rows.push(...chunk);
      if (chunk.length < 1000) break;
    }
    return rows;
  };

  // Alias table (00011). Spaces and hyphens are interchangeable here: the
  // alias "footbillion quiz" matches the pasted "footbillion-quiz". Missing
  // table (migration not applied yet) surfaces as { data: null }, not a throw.
  const loadAliasRows = (): Promise<AliasRow[]> =>
    pageThrough((from, to) =>
      supabase
        .from("game_aliases")
        .select("alias, games!inner(slug)")
        .eq("games.is_published", true)
        .order("id")
        .range(from, to)
        .abortSignal(timeout(4000)),
    ).then((rows) =>
      (rows as Array<{ alias: string; games: { slug: string } | { slug: string }[] | null }>).flatMap((row) => {
        const games = Array.isArray(row.games) ? row.games : row.games ? [row.games] : [];
        return games.map((game) => ({ alias: row.alias, slug: game.slug }));
      }),
    );
  const loadSlugRows = (): Promise<Array<{ slug: string }>> =>
    candidate.length >= 4
      ? pageThrough((from, to) =>
          supabase
            .from("games")
            .select("slug")
            .eq("is_published", true)
            .order("id")
            .range(from, to)
            .abortSignal(timeout(4000)),
        )
      : Promise.resolve([]);
  const head = candidate.slice(0, candidate.lastIndexOf("-"));
  const headPromise = head.length >= 4 ? gameBy("slug", head) : Promise.resolve({ data: null });

  const [exact, aliasRows, slugRows, headMatch] = await Promise.all([
    exactPromise,
    index ? index.aliases : loadAliasRows(),
    index ? index.slugs.map((slug) => ({ slug })) : loadSlugRows(),
    headPromise,
  ]);

  if (exact.data?.slug) return exact.data.slug as string;

  const aliasCandidates = new Set<string>();
  for (const row of aliasRows) {
    const aliasSlugForm = row.alias.trim().toLowerCase().replace(/\s+/g, "-");
    // Compact form drops separators entirely: "mysweetpets" and
    // "footbillionquiz" arrive with no spaces or hyphens at all.
    const aliasCompact = aliasSlugForm.replace(/-/g, "");
    const cleanedCompact = candidate.replace(/-/g, "");
    const hits =
      aliasSlugForm === candidate ||
      (aliasSlugForm.length >= 3 && candidate.includes(aliasSlugForm)) ||
      (candidate.length >= 3 && aliasSlugForm.includes(candidate)) ||
      (aliasCompact.length >= 3 && aliasCompact === cleanedCompact);
    if (hits) aliasCandidates.add(row.slug);
  }
  if (aliasCandidates.size === 1) return [...aliasCandidates][0];

  // Unambiguous slug prefix — "my-sweet-pets" → my-sweet-pets-demo. Guessed
  // suffix — "footbillion-quiz" → footbillion via the head token. The cleaned
  // paste carries no ILIKE wildcards (cleanPastedSlug strips % and _), so
  // JS startsWith is equivalent to the SQL like it replaces.
  const publishedSlugs = slugRows.map((row) => row.slug);
  const prefixSlugs = publishedSlugs.filter((slug) => slug.startsWith(candidate));
  if (prefixSlugs.length === 1) return prefixSlugs[0];

  const gluedTail = matchGluedTailSlug(candidate, publishedSlugs);
  if (gluedTail) return gluedTail;

  if (headMatch.data?.slug) return headMatch.data.slug as string;

  return null;
}

export async function resolvePastedGameSlug(raw: string, index?: SlugIndex): Promise<string | null> {
  const cleaned = cleanPastedSlug(raw);
  if (cleaned.length < 3) return null;

  // Retry with the paste's leading ASCII run for the tails that cleaning
  // cannot strip ("cold-smoke 雪迹游戏《雪迹》"); identical candidates (the
  // common case) resolve exactly once.
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Malformed escapes: cleanPastedSlug already worked on the raw value.
  }
  const asciiHead = asciiSlugHead(decoded);
  const candidates = asciiHead.length >= 3 && asciiHead !== cleaned ? [cleaned, asciiHead] : [cleaned];
  for (const candidate of candidates) {
    const resolved = await resolveCleanedSlug(candidate, index);
    if (resolved) return resolved;
  }
  return null;
}
