/**
 * Pure paste-normalization helpers for the /game/<slug> rescue
 * (lib/slug-rescue.ts). Nothing in here may import server-only modules: the
 * functions run identically in the edge proxy and in unit tests
 * (tests/slug-rescue/).
 */

// Citation markers from AI-chat copies ("...demo**[citation:1").
const CITATION_RE = /\[citation[^\]]*(\]|$)/gi;
// ASCII punctuation plus the full-width set seen in pasted titles. ASCII `-`
// is the slug separator and survives; unicode dashes fold into it first.
const NOISE_RE = /[.,;:!?@#$%^&*_+=~`'"“”‘’。，、；：？！～·…—―「」『』【】（）《》〈〉(){}[\]<>|\\/]/g;
const DASH_RE = /[\u2010-\u2015\u2043\u2212]/g;

export function cleanPastedSlug(raw: string): string {
  let value = raw;
  try {
    value = decodeURIComponent(value);
  } catch {
    // Malformed escapes: continue with the raw segment.
  }
  return value
    .normalize("NFKC")
    .replace(DASH_RE, "-")
    .replace(CITATION_RE, " ")
    .replace(NOISE_RE, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Leading ASCII slug-shaped run of a decoded paste: "cold-smoke 雪迹游戏《雪迹》"
 * → "cold-smoke", "30-times-table\u200C" → "30-times-table". Non-ASCII
 * letters are not punctuation, so cleanPastedSlug keeps them glued to the
 * slug and exact matching can never succeed; everything before the first
 * non-ASCII character is the actual slug part worth retrying. Returns ""
 * when the paste does not start with ASCII slug characters (e.g. a Chinese
 * title pasted verbatim, which the alias table resolves instead).
 */
export function asciiSlugHead(decodedRaw: string): string {
  const head = /^[a-z0-9][a-z0-9-]*/i.exec(decodedRaw)?.[0];
  return head ? head.toLowerCase().replace(/-+$/, "") : "";
}

/**
 * Shared-link paste junk that survives cleaning as literal letters:
 * "saltlinenn", "sky-firenn" — chat apps flatten the newline following a
 * shared URL into "nn". A published slug that is a strict head of the
 * requested slug with only 1–4 trailing ASCII letters of junk is safe to
 * redirect; dash, digit or longer tails read as guessed sequels
 * ("escape-road-99") and stay unrescued. Requires exactly one candidate,
 * mirroring the prefix branch's ambiguity guard.
 */
export function matchGluedTailSlug(cleaned: string, publishedSlugs: string[]): string | null {
  const hits = publishedSlugs.filter(
    (slug) => slug.length >= 6 && cleaned.startsWith(slug) && /^[a-z]{1,4}$/.test(cleaned.slice(slug.length)),
  );
  return hits.length === 1 ? hits[0] : null;
}
