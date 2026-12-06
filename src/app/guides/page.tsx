import type { Metadata } from "next";
import Link from "next/link";
import { GuideBreadcrumbs, GuideCard, GuideFeatured, GuideTopicCard } from "@/components/guides/GuideContent";
import { JsonLd } from "@/components/seo/JsonLd";
import { getGuideArticles, getGuideTopics, guidePath, GUIDES_DESCRIPTION } from "@/lib/guides";
import type { GuideArticle, GuideTopic } from "@/lib/guides/types";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import styles from "@/components/guides/guides.module.css";

const title = "Game Guides, Release Dates & Comparisons";
const sortTopicsByPublishDate = (topics: GuideTopic[]) => [...topics].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  const cover = sortTopicsByPublishDate(await getGuideTopics())[0]?.cover;
  return {
    title,
    description: GUIDES_DESCRIPTION,
    alternates: { canonical: `${SITE_URL}/guides` },
    openGraph: { type: "website", title: `${title} | ${SITE_NAME}`, description: GUIDES_DESCRIPTION, url: `${SITE_URL}/guides`, siteName: SITE_NAME, images: cover ? [{ url: cover.src, width: cover.width ?? 1600, height: cover.height ?? 1000, alt: cover.alt }] : [] },
    twitter: { card: "summary_large_image", title, description: GUIDES_DESCRIPTION, images: cover ? [cover.src] : [] },
  };
}

export default async function GuidesPage() {
  const topics = sortTopicsByPublishDate(await getGuideTopics());
  const latest = topics.flatMap<{ topic: GuideTopic; article?: GuideArticle; updatedAt: string }>((topic) => {
    const articles = getGuideArticles(topic);
    return articles.length
      ? articles.map((article) => ({ topic, article, updatedAt: article.updatedAt }))
      : [{ topic, article: undefined, updatedAt: topic.updatedAt }];
  }).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return <div className={styles.page}>
    <GuideBreadcrumbs />
    <header className={styles.indexHeading}>
      <h1>Game Guides</h1>
      <p>Release dates, beta access, and help getting started with your next game.</p>
    </header>
    <section aria-label="Game guide hubs" className="space-y-5">
      {topics[0] && <GuideFeatured topic={topics[0]} />}
      {topics.length > 1 && <div className={styles.topicGrid}>{topics.slice(1).map((topic) => <GuideTopicCard key={topic.slug} topic={topic} />)}</div>}
    </section>
    <section className={styles.latest} aria-labelledby="latest-guides">
      <div className={styles.sectionHeading}><div><h2 id="latest-guides">Latest Updates</h2></div><span className={styles.count}>{latest.length} guides</span></div>
      <div className={styles.cardGrid}>{latest.map(({ topic, article }) => <GuideCard key={`${topic.slug}/${article?.slug ?? ""}`} topic={topic} article={article} />)}</div>
    </section>
    <section aria-label="Play browser games on PlayBloo" className={styles.latest}>
      <div className={styles.sectionHeading}><div><h2>Play while you read</h2></div></div>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        Every guide here is written by the PlayBloo editorial team. If you would rather play than read, the catalogue
        side of the site keeps three live rankings:{" "}
        <Link href="/new-games" className="font-semibold text-primary hover:underline">new browser games</Link> (what
        landed this week), <Link href="/trending" className="font-semibold text-primary hover:underline">trending
        browser games</Link> (what is moving right now) and{" "}
        <Link href="/popular" className="font-semibold text-primary hover:underline">the most played games</Link> on
        the site — all free to play in the browser, no download needed.
      </p>
    </section>
    <JsonLd type="CollectionPage" data={{
      name: title, description: GUIDES_DESCRIPTION, url: `${SITE_URL}/guides`,
      mainEntity: { "@type": "ItemList", itemListElement: topics.map((topic, index) => ({ "@type": "ListItem", position: index + 1, name: topic.name, url: `${SITE_URL}${guidePath(topic)}` })) },
    }} />
  </div>;
}
