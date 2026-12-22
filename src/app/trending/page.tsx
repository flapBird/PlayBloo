import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { GameLanding, landingMetadata } from "@/components/landing/GameLanding";
import { getCachedLandingPage, getCachedRecentAdditions } from "@/lib/landing-feeds";
import { LANDING_PAGE_SIZE } from "@/lib/constants";

interface Props {
  searchParams: Promise<{ page?: string }>;
}

function pageNumber(value?: string) {
  return Math.min(100, Math.max(1, parseInt(value || "1") || 1));
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  // Rendered title is 32 characters; with the " | PlayBloo" suffix it stays
  // inside the 60-character limit.
  return landingMetadata(
    "trending",
    pageNumber((await searchParams).page),
    "Trending Browser Games This Week",
    "See which browser games are gaining players on PlayBloo. Explore recent favourites, new releases and older games making a comeback.",
  );
}

export const revalidate = 1800;

export default async function TrendingPage({ searchParams }: Props) {
  const page = pageNumber((await searchParams).page);
  const [feed, additions] = await Promise.all([
    getCachedLandingPage("trending", page),
    getCachedRecentAdditions(),
  ]);
  const totalPages = Math.ceil(feed.total / LANDING_PAGE_SIZE);
  if (page > 1 && page > totalPages) notFound();

  const about = {
    heading: "How the trending chart works",
    paragraphs: [
      <>We compare game launches over the last 24 hours and the last seven days. Games that gained more launches this week than last week get a boost. For games that open on another site, we count clicks to play there.</>,
      <>The chart is calculated hourly. While we collect enough history, we use the available time periods and fill any gaps with the most played games.{" "}
      {additions.weekCount > 0
        ? <><strong>{additions.weekCount} games</strong> joined PlayBloo in the last seven days.</>
        : null}</>,
    ],
    facts: [
      { title: "Last 24 hours", text: "Half the score comes from launches in the past day." },
      { title: "Last seven days", text: "Weekly launches account for 30% of the score." },
      { title: "Weekly growth", text: "The remaining 20% rewards gains over the previous week." },
    ],
  };

  return (
    <GameLanding
      basePath="trending"
      h1="Trending Browser Games"
      about={about}
      feed={feed}
      page={page}
    />
  );
}
