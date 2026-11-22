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
  // Rendered title is 28 characters; with the " | PlayBloo" suffix it stays
  // inside the 60-character limit.
  return landingMetadata(
    "recently-released",
    pageNumber((await searchParams).page),
    "Newly Released Browser Games",
    "The freshest browser games ranked by their real launch date, newest first — what just went live, not just what was recently added to the catalogue.",
  );
}

export const revalidate = 3600;

export default async function RecentlyReleasedPage({ searchParams }: Props) {
  const page = pageNumber((await searchParams).page);
  const feed = await getCachedLandingPage("released", page);
  const totalPages = Math.ceil(feed.total / LANDING_PAGE_SIZE);
  if (page > 1 && page > totalPages) notFound();

  const lead = <>Games that <strong>actually launched</strong>, ordered by their release date with the newest first — a launch-date view of the catalogue rather than an import-date one.</>;

  const about = {
    heading: "How the recently-released ranking works",
    paragraphs: [
      <>Every game here carries a known release date that has already passed, and the list orders by that date — the day the game went live in the world, not the day it entered this catalogue. That distinction matters during import batches: whatever was added to PlayBloo this week, the order below still tracks what genuinely shipped most recently.</>,
      <>Demos and early-access builds appear alongside full releases when they have a launch date of their own, marked by their status badge. Games without any known date stay out of this ranking — they are still browsable through the new-games list, which orders by when they joined the catalogue instead.</>,
    ],
    facts: [
      { title: "Launch date, not import date", text: "Bulk imports never shuffle this order — a game lands where its real release date puts it." },
      { title: "Shipped only", text: "Announced titles with a future date stay off the list until their date arrives." },
      { title: "Demos included", text: "Demo and early-access launches count too, as long as they carry a release date." },
    ],
  };

  return (
    <GameLanding
      basePath="recently-released"
      eyebrow="Ranked by real launch date"
      h1="Newly Released Browser Games"
      lead={lead}
      about={about}
      pageLead={<>Page {page} of the recently-released ranking, ordered by each game&apos;s actual launch date. The full introduction and the newest launches are on <strong>page 1</strong>.</>}
      feed={feed}
      page={page}
    />
  );
}
