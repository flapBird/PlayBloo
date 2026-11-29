import { revalidatePath, revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

// Cache invalidation for guide admin writes — the guides counterpart of
// game-cache.ts. All guide surfaces read through the single
// "guides-content" data cache entry, so one revalidateTag refreshes every
// reader; the revalidatePath calls cover the page cache entries themselves.
// The 21600s page TTLs are only fallbacks: every admin write invalidates
// immediately, so a newly published guide is live on the next request.

export interface GuideCacheSnapshot {
  slug: string;
  status: string;
  articleSlugs: { slug: string; status: string }[];
}

export async function getGuideCacheSnapshot(topicId: string): Promise<GuideCacheSnapshot | null> {
  const supabase = createAdminClient();
  const { data: topic } = await supabase.from("guide_topics").select("slug, status").eq("id", topicId).maybeSingle();
  if (!topic) return null;
  const { data: articles } = await supabase.from("guide_articles").select("slug, status").eq("topic_id", topicId).order("sort_order");
  return { slug: topic.slug, status: topic.status, articleSlugs: articles ?? [] };
}

export function revalidateGuidesChange(before: GuideCacheSnapshot | null, after: GuideCacheSnapshot | null) {
  revalidateTag("guides-content", { expire: 0 });
  const paths = new Set<string>(["/", "/guides", "/search", "/sitemap.xml"]);
  for (const snapshot of [before, after]) {
    if (!snapshot) continue;
    paths.add(`/guides/${snapshot.slug}`);
    for (const article of snapshot.articleSlugs) {
      if (article.status !== "draft") paths.add(`/guides/${snapshot.slug}/${article.slug}`);
    }
  }
  for (const path of paths) revalidatePath(path);
}
