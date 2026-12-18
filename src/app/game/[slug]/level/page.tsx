import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";
import { queryTimeout } from "@/lib/query-timeout";
import { BreadcrumbJsonLd } from "@/components/seo/JsonLd";
import { SITE_NAME, SITE_URL } from "@/lib/constants";
import { LevelEpisodes } from "@/components/levels/LevelEpisodes";
import { getRelatedGamesBySlug } from "@/lib/related-games";
import { RelatedGameItem } from "@/components/games/RelatedGameItem";

interface Props {
  params: Promise<{ slug: string }>;
}

const getGame = cache(async (slug: string) => {
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("games")
    .select("id, title, slug, thumbnail_url")
    .eq("slug", slug)
    .eq("is_published", true)
    .single();
  return data;
});

// The root layout appends " | PlayBloo" to every title, so a long game name is
// cut here to keep the rendered <title> within 60 and the description within 160.
const TITLE_SUFFIX = " Walkthroughs";
const fit = (text: string, room: number) => (text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text);

const getLevels = cache(async (gameId: string) => {
  const { data, error } = await createAdminClient()
    .from("game_levels")
    .select("id, level_number, title, slug")
    .eq("game_id", gameId)
    .eq("is_published", true)
    .order("level_number", { ascending: true })
    .abortSignal(AbortSignal.timeout(queryTimeout(4000)));
  // A failed read must not be cached as an empty index for the whole page TTL.
  if (error) throw new Error(`Could not load levels: ${error.message}`);
  return data || [];
});

export async function generateStaticParams() {
  const { data } = await createAdminClient()
    .from("games")
    .select("slug, game_levels!inner(id)")
    .eq("is_published", true)
    .eq("game_levels.is_published", true)
    .limit(50);
  return (data || []).map((game) => ({ slug: game.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game) return { title: "Not Found" };
  return {
    title: `${fit(game.title, 60 - SITE_NAME.length - 3 - TITLE_SUFFIX.length)}${TITLE_SUFFIX}`,
    description: `Stuck on ${fit(game.title, 80)}? Every level walkthrough with its solution, written steps and tips.`,
     alternates: {
       canonical: `/game/${slug}/level`,
     },
  };
}

export const revalidate = 86400;

export default async function LevelIndexPage({ params }: Props) {
  const { slug } = await params;
  const game = await getGame(slug);
  if (!game) notFound();
  const [levels, relatedGames] = await Promise.all([getLevels(game.id), getRelatedGamesBySlug(slug)]);

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <BreadcrumbJsonLd
        items={[
          { name: "Home", url: SITE_URL },
          { name: game.title, url: `${SITE_URL}/game/${game.slug}` },
          { name: "Walkthroughs", url: `${SITE_URL}/game/${game.slug}/level` },
        ]}
      />

      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground mb-6">
        <Link href="/" className="hover:text-foreground">Home</Link>
        <span>/</span>
        <Link href={`/game/${game.slug}`} className="hover:text-foreground">{game.title}</Link>
        <span>/</span>
        <span className="text-foreground font-medium">Walkthroughs</span>
      </div>

      <div className="space-y-2 mb-8">
        <h1 className="text-3xl md:text-4xl font-black tracking-tight">
          {game.title} Walkthroughs
        </h1>
        <p className="text-muted-foreground">
          Choose a level to see its available videos and written tips.
        </p>
      </div>

      <LevelEpisodes gameSlug={game.slug} levels={levels} />

      {/* Cross-game links: the level index is a dead end for catalogue browsing otherwise. */}
      {relatedGames.length > 0 && (
        <section className="mt-10 border-t pt-8">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted-foreground">More games to play</p>
          <h2 className="mt-1 text-2xl font-black tracking-tight">Keep exploring on {SITE_NAME}</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {relatedGames.map((relatedGame) => (
              <RelatedGameItem key={relatedGame.id} game={relatedGame} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
