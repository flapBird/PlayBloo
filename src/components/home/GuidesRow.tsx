import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getGuideTopics, getGuideArticles, guidePath, getGuideCover } from "@/lib/guides";

/**
 * "Guides" strip at the bottom of the homepage: the published guide topics as
 * cover cards, newest-first (the topics array is curated order). Same row
 * treatment as the discovery rows — big clickable title, horizontal strip —
 * with the title linking to the /guides hub. Static module data, so no
 * database reads; if no topics are published the row renders nothing.
 */

const GUIDES_ROW_COUNT = 12;

export function GuidesRow() {
  const topics = getGuideTopics().slice(0, GUIDES_ROW_COUNT);
  if (!topics.length) return null;

  return (
    <section className="home-row" aria-label="Game guides">
      <div className="home-row-head">
        <Link href="/guides" prefetch={false} className="home-row-title-link group/title">
          <h2 className="home-row-title">
            Guides
            <ChevronRight className="home-row-title-chevron" aria-hidden="true" />
          </h2>
        </Link>
      </div>
      <div className="home-row-track">
        {topics.map((topic) => {
          const cover = getGuideCover(topic);
          const articleCount = getGuideArticles(topic).length;
          return (
            <Link key={topic.slug} href={guidePath(topic)} prefetch={false}
              aria-label={`View ${topic.name} guides`} title={topic.name}
              className="home-row-item group block min-w-0">
              <span className="relative block aspect-[16/10] overflow-hidden rounded-xl border bg-muted transition-[border-color] duration-150 group-hover:border-primary/60 motion-reduce:transition-none" aria-hidden="true">
                <Image src={cover.src} alt="" fill loading="lazy" className="object-cover transition-transform duration-200 group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:transform-none" sizes="(max-width: 640px) 45vw, 200px" />
              </span>
              <span className="block truncate pt-2 text-sm font-bold transition-colors group-hover:text-primary">{topic.name}</span>
              <span className="block truncate pt-0.5 text-xs text-muted-foreground">
                {articleCount ? `${articleCount} ${articleCount === 1 ? "guide" : "guides"}` : "Guide hub"}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
