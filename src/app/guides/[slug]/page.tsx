import { notFound } from "next/navigation";
import { GuideBreadcrumbs, GuideByline, GuideGameLinks, GuideHero, GuideLibrary, GuideQuickAnswers, GuideSchema, GuideSections, GuideSidebar } from "@/components/guides/GuideContent";
import { getGuideTopic, getGuideTopics, guideMetadata } from "@/lib/guides";
import styles from "@/components/guides/guides.module.css";

type Props = { params: Promise<{ slug: string }> };

// Topics live in Supabase; build-time params are only a prerender head start.
// New topics created in the admin panel render on demand (ISR) without a deploy.
export const revalidate = 86400;
export async function generateStaticParams() {
  return (await getGuideTopics()).map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props) {
  const topic = await getGuideTopic((await params).slug);
  if (!topic) notFound();
  return guideMetadata(topic);
}

export default async function GuideHubPage({ params }: Props) {
  const topic = await getGuideTopic((await params).slug);
  if (!topic) notFound();
  return <div className={styles.page}>
    <GuideBreadcrumbs topic={topic} />
    <GuideHero topic={topic} />
    <GuideByline publishedAt={topic.publishedAt} updatedAt={topic.updatedAt} />
    <GuideQuickAnswers topic={topic} />
    <GuideLibrary topic={topic} />
    <div className={styles.body}>
      <div><GuideSections topic={topic} sections={topic.sections} /></div>
      <GuideSidebar topic={topic} sections={topic.sections} />
    </div>
    <GuideGameLinks pageSlug={topic.slug} />
    <GuideSchema topic={topic} />
  </div>;
}
