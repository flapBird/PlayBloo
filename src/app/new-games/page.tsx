import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { GameLanding, landingMetadata } from "@/components/landing/GameLanding";
import { getCachedLandingPage } from "@/lib/landing-feeds";
import { LANDING_PAGE_SIZE } from "@/lib/constants";

interface Props {
  searchParams: Promise<{ page?: string }>;
}

function pageNumber(value?: string) {
  return Math.min(100, Math.max(1, parseInt(value || "1") || 1));
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  // Rendered title is 45 characters; with the " | PlayBloo" suffix it stays
  // inside the 60-character limit.
  return landingMetadata(
    "new-games",
    pageNumber((await searchParams).page),
    "New Browser Games - Play the Latest Additions",
    "Every new browser game added to PlayBloo, newest first. Play the latest free HTML5 and WebGL games the day they join the catalogue - no downloads.",
  );
}

export const revalidate = 3600;

export default async function NewGamesPage({ searchParams }: Props) {
  const page = pageNumber((await searchParams).page);
  const feed = await getCachedLandingPage("new", page);
  const totalPages = Math.ceil(feed.total / LANDING_PAGE_SIZE);
  if (page > 1 && page > totalPages) notFound();

  const about = {
    heading: "How the new-games list works",
    paragraphs: [
      <>The catalogue grows continuously: itch.io imports, editorial finds and community submissions all land here the moment they are published. Each one is verified — where it runs, who made it, whether it plays in an embedded frame or links out — before it earns a card, and the top tile is always the newest addition on the site.</>,
      <>Because arrivals are checked before listing, a game can appear a few hours after we find it — and if it breaks later, the card says so instead of silently linking a dead page.</>,
    ],
    facts: [
      { title: "Newest first", text: "The grid is ordered by the day each game joined; older games slide down as fresh ones arrive." },
      { title: "The New badge", text: "Marks games added within the last two weeks and clears automatically, so the list stays honest about what is fresh." },
      { title: "36 games per page", text: "Pagination walks down the full arrival history of the catalogue." },
    ],
  };

  return (
    <GameLanding
      basePath="new-games"
      eyebrow="Fresh off the import queue"
      h1="New Browser Games"
      lead="Browse games by the date they were added to PlayBloo, newest first."
      about={about}
      feed={feed}
      page={page}
    />
  );
}
