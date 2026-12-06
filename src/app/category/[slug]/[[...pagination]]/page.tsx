import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { GameCard } from "@/components/games/GameCard";
import { BreadcrumbJsonLd } from "@/components/seo/JsonLd";
import { CategoryIcon } from "@/components/layout/category-icons";
import { getCachedCategoryCatalog } from "@/lib/discovery-data";
import { getCategory, getCategoryGames } from "@/lib/category-data";
import { SITE_URL, PAGE_SIZE, MIN_INDEXABLE_CATEGORY_GAMES } from "@/lib/constants";

interface Props {
  params: Promise<{ slug: string; pagination?: string[] }>;
}

export async function generateStaticParams() {
  const categories = await getCachedCategoryCatalog();
  return categories.flatMap(({ slug, game_count }) => {
    const pages = Math.min(100, Math.max(1, Math.ceil(game_count / PAGE_SIZE)));
    return Array.from({ length: pages }, (_, index) => ({
      slug,
      pagination: index === 0 ? [] : ["page", String(index + 1)],
    }));
  });
}

function pageNumber(pagination?: string[]) {
  if (!pagination?.length) return 1;
  const [segment, value] = pagination;
  const page = Number(value);
  if (pagination.length !== 2 || segment !== "page" || !Number.isInteger(page) ||
      page < 2 || page > 100 || String(page) !== value) notFound();
  return page;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, pagination } = await params;
  const page = pageNumber(pagination);
  const category = await getCategory(slug);
  if (!category) notFound();
  const { total } = await getCategoryGames(category.id, slug, page);
  const isContentVerified = category.content_verified === true;

  const title = isContentVerified && category.meta_title
    ? category.meta_title
    : `${category.name} Games`;
  const gameLabel = total === 1 ? "game" : "games";
  const description = isContentVerified && category.meta_description
    ? category.meta_description
    : `Browse ${total} ${category.name} ${gameLabel} on PlayBloo and choose where to play.`;

  // Paginated pages (page >= 2) are indexable duplicates of their category's
  // first page — ~300 near-empty pages repeating one title. They stay crawled
  // as the "keep walking" path (pagination links, canonical self-references),
  // but noindex keeps them out of the index and out of the game pages' way.
  const isPaginated = page > 1;

  return {
    title,
    description,
    alternates: {
      canonical: isPaginated ? `/category/${slug}?page=${page}` : `/category/${slug}`,
    },
    ...(isPaginated || total < MIN_INDEXABLE_CATEGORY_GAMES
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

export const revalidate = 21600;

export default async function CategoryPage({ params }: Props) {
  const { slug, pagination } = await params;
  const page = pageNumber(pagination);
  const category = await getCategory(slug);
  if (!category) notFound();

  const { games, total } = await getCategoryGames(category.id, slug, page);
  const totalPages = Math.ceil(total / PAGE_SIZE);
  if (page > 1 && page > totalPages) notFound();
  const pageHref = (value: number) => value === 1 ? `/category/${slug}` : `/category/${slug}?page=${value}`;
  const visiblePages = [...new Set([1, page - 1, page, page + 1, totalPages])]
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);

  return (
    <div className="container mx-auto px-4 pb-8 pt-6 md:pt-8">
      <BreadcrumbJsonLd
        items={[
          { name: "Home", url: SITE_URL },
          { name: "Categories", url: `${SITE_URL}/category` },
          { name: category.name, url: `${SITE_URL}/category/${category.slug}` },
        ]}
      />

      <header className="mb-6 max-w-4xl md:mb-8">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary" aria-hidden="true">
            <CategoryIcon slug={category.slug} className="h-6 w-6" />
          </span>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{category.name} Games</h1>
        </div>
        {category.content_verified === true && category.description && (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{category.description}</p>
        )}
      </header>

      {games.length > 0 ? (
        <section aria-label={`${category.name} games`}>
          <div className="category-game-grid grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 md:gap-4">
            {games.map((game, index) => (
              <GameCard key={game.id} game={game} eagerImage={index < 6} overlayMeta />
            ))}
          </div>

          {totalPages > 1 && (
            <nav aria-label="Category pages" className="mt-8 flex items-center justify-center gap-1.5 sm:gap-2">
              {page > 1 && (
                <Link href={pageHref(page - 1)} prefetch={false} aria-label="Previous page" rel="prev"
                  className="flex h-10 items-center gap-1 rounded-xl border px-2.5 text-sm font-semibold transition-colors hover:bg-muted sm:px-3">
                  <ChevronLeft className="h-4 w-4" /><span className="hidden sm:inline">Previous</span>
                </Link>
              )}
              {visiblePages.map((value, index) => (
                <span key={value} className="flex items-center gap-1.5 sm:gap-2">
                  {index > 0 && visiblePages[index - 1] !== value - 1 && <span className="text-muted-foreground" aria-hidden="true">…</span>}
                  <Link href={pageHref(value)} prefetch={false} aria-label={`Page ${value}`} aria-current={value === page ? "page" : undefined}
                    className={`grid h-10 w-10 place-items-center rounded-xl text-sm font-semibold transition-colors ${value === page ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                    {value}
                  </Link>
                </span>
              ))}
              {page < totalPages && (
                <Link href={pageHref(page + 1)} prefetch={false} aria-label="Next page" rel="next"
                  className="flex h-10 items-center gap-1 rounded-xl border px-2.5 text-sm font-semibold transition-colors hover:bg-muted sm:px-3">
                  <span className="hidden sm:inline">Next</span><ChevronRight className="h-4 w-4" />
                </Link>
              )}
            </nav>
          )}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed px-6 py-16 text-center text-sm text-muted-foreground">
          <p>New games are on the way.</p>
          <Link href="/category" className="mt-3 inline-block font-semibold text-primary">Explore other categories</Link>
        </div>
      )}
    </div>
  );
}
