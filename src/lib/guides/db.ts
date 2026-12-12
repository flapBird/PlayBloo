import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";
import type { GuideSection, GuideTopic } from "./types";
import type { GuideArticle } from "./types";

// Guide images live in the R2 bucket behind cdn.playbloo.net under guides/
// (mirrored from public/images/guides/ by
// scripts/migrate-guides-images-to-r2.mjs). DB rows keep the local
// /images/guides/... paths; this rewrite at the data-mapping layer sends
// every public surface to the CDN. New guides may also paste cdn URLs
// directly — anything that is not the local prefix passes through untouched,
// so an image that was never mirrored still loads from its original URL.
const GUIDES_IMAGE_PREFIX = "/images/guides/";
const GUIDES_CDN_BASE = "https://cdn.playbloo.net/guides/";

function mapGuideImageUrl(src: string): string {
  if (!src.startsWith(GUIDES_IMAGE_PREFIX)) return src;
  return `${GUIDES_CDN_BASE}${src.slice(GUIDES_IMAGE_PREFIX.length)}`;
}

function mapSectionImages(sections: GuideSection[]): GuideSection[] {
  return sections.map((section) => {
    if (!section.image?.src.startsWith(GUIDES_IMAGE_PREFIX) && !section.puzzle?.image.src.startsWith(GUIDES_IMAGE_PREFIX)) return section;
    return {
      ...section,
      ...(section.image?.src.startsWith(GUIDES_IMAGE_PREFIX) ? { image: { ...section.image, src: mapGuideImageUrl(section.image.src) } } : {}),
      ...(section.puzzle?.image.src.startsWith(GUIDES_IMAGE_PREFIX) ? { puzzle: { ...section.puzzle, image: { ...section.puzzle.image, src: mapGuideImageUrl(section.puzzle.image.src) } } } : {}),
    };
  });
}

// Guide content lives in Supabase (00014_guides.sql) and is edited through
// the admin panel; the render components still consume the GuideTopic /
// GuideArticle interfaces, so this layer only maps snake_case rows back to
// them. Content dates are TEXT and drive the sitemap <lastmod> values — the
// admin API keeps them editorial, nothing bumps them mechanically.
//
// One unstable_cache entry covers topics + articles together (a few hundred
// KB at most): every guides surface reads through it, and admin writes
// invalidate the single "guides-content" tag. The 1h TTL is only a fallback.

interface GuideArticleRow {
  id: string;
  topic_id: string;
  slug: string;
  title: string;
  short_title: string;
  description: string;
  cover: GuideArticle["cover"] | null;
  category: string;
  status: GuideArticle["status"];
  published_at: string;
  updated_at: string;
  sections: GuideSection[];
  related_slugs: string[];
  sort_order: number;
}

interface GuideTopicRow {
  id: string;
  slug: string;
  name: string;
  official_name: string;
  title: string;
  description: string;
  status: GuideTopic["status"];
  kind: GuideTopic["kind"] | null;
  hero_fact: string | null;
  quick_answers: GuideTopic["quickAnswers"];
  platforms: string[];
  release_date: string;
  release_kind: GuideTopic["releaseKind"] | null;
  release_status: GuideTopic["releaseStatus"];
  publisher: string;
  cover: GuideTopic["cover"];
  trailer: GuideTopic["trailer"] | null;
  published_at: string;
  updated_at: string;
  verified_at: string;
  sources: GuideTopic["sources"];
  sections: GuideSection[];
  sort_order: number;
}

function toArticle(row: GuideArticleRow): GuideArticle {
  return {
    slug: row.slug,
    title: row.title,
    shortTitle: row.short_title,
    description: row.description,
    cover: row.cover ? { ...row.cover, src: mapGuideImageUrl(row.cover.src) } : undefined,
    category: row.category,
    status: row.status,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    sections: mapSectionImages(row.sections ?? []),
    relatedSlugs: row.related_slugs ?? [],
  };
}

function toTopic(row: GuideTopicRow, articles: GuideArticleRow[]): GuideTopic {
  return {
    slug: row.slug,
    name: row.name,
    officialName: row.official_name,
    title: row.title,
    description: row.description,
    status: row.status,
    kind: row.kind ?? undefined,
    heroFact: row.hero_fact ?? undefined,
    quickAnswers: row.quick_answers ?? [],
    platforms: row.platforms ?? [],
    releaseDate: row.release_date,
    releaseKind: row.release_kind ?? undefined,
    releaseStatus: row.release_status,
    publisher: row.publisher,
    cover: { ...row.cover, src: mapGuideImageUrl(row.cover.src) },
    trailer: row.trailer ?? undefined,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
    verifiedAt: row.verified_at,
    sources: row.sources ?? [],
    sections: mapSectionImages(row.sections ?? []),
    articles: articles.map(toArticle),
  };
}

async function fetchGuideRows(): Promise<GuideTopic[]> {
  const supabase = createAdminClient();
  const [topics, articles] = await Promise.all([
    supabase.from("guide_topics").select("*").order("sort_order", { ascending: true }).abortSignal(AbortSignal.timeout(queryTimeout(5000))),
    supabase.from("guide_articles").select("*").order("sort_order", { ascending: true }).abortSignal(AbortSignal.timeout(queryTimeout(5000))),
  ]);
  if (topics.error) throw new Error(`Could not load guide topics: ${topics.error.message}`);
  if (articles.error) throw new Error(`Could not load guide articles: ${articles.error.message}`);
  const articlesByTopic = new Map<string, GuideArticleRow[]>();
  for (const row of (articles.data ?? []) as GuideArticleRow[]) {
    const list = articlesByTopic.get(row.topic_id);
    if (list) list.push(row);
    else articlesByTopic.set(row.topic_id, [row]);
  }
  return ((topics.data ?? []) as GuideTopicRow[]).map((row) => toTopic(row, articlesByTopic.get(row.id) ?? []));
}

// The TTL has to stay at or above the longest page TTL on the site (86400s):
// the root layout reads this entry, and Next.js lowers a whole route's
// revalidate to the shortest data-cache TTL it touched while rendering. At
// 3600s this one read silently capped every page on the site to an hourly
// regeneration, whatever `revalidate` the route declared.
const cachedGuideRows = unstable_cache(fetchGuideRows, ["guides-content-v1"], { revalidate: 86400, tags: ["guides-content"] });

// Degrade loudly instead of 500-ing the whole site: the search index reads
// through the root layout, so an uncaught DB error would take down every
// page. Errors are not cached by the data cache, so a transient failure
// retries on the next request. If the guides tables are missing entirely
// (migration 00014 not applied), every guide surface renders empty — the
// deploy checklist requires running scripts/migrate-guides-to-db.mjs BEFORE
// the first deploy of this change, and verify-guides.mjs asserts the
// expected route count.
export const getGuideRows = cache(async (): Promise<GuideTopic[]> => {
  try {
    return await cachedGuideRows();
  } catch (error) {
    console.error("[guides] content unavailable, rendering without guides:", error);
    return [];
  }
});
