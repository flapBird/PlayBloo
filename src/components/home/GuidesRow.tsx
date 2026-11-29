import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getGuideTopics, getGuideArticles, guidePath, guideThumb, getGuideCover } from "@/lib/guides";

export async function GuidesRow() {
  const picks = (await getGuideTopics()).flatMap(topic => {
    const article = getGuideArticles(topic)[0];
    return article ? [{ topic, article }] : [];
  }).slice(0, 3);
  if (!picks.length) return null;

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
      <div className="grid gap-3 md:grid-cols-3">
        {picks.map(({ topic, article }) => {
          const cover = getGuideCover(topic, article).src;
          return (
            <Link key={topic.slug} href={guidePath(topic, article)} prefetch={false}
              className="group flex min-w-0 items-center gap-3 rounded-xl border bg-card p-2 hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-primary">
              <Image src={guideThumb(cover) ?? cover} alt="" width={88} height={72}
                className="h-16 w-20 shrink-0 rounded-lg object-cover" />
              <span className="min-w-0">
                <span className="block truncate text-xs text-muted-foreground">{topic.name}</span>
                <span className="mt-1 line-clamp-2 text-sm font-bold leading-snug group-hover:text-primary">{article.shortTitle}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
