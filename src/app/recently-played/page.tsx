import type { Metadata } from "next";
import { SavedGamesGrid } from "@/components/library/SavedGamesGrid";

export const metadata: Metadata = {
  title: "Recently Played Games",
  robots: { index: false, follow: true },
};

export default function RecentlyPlayedPage() {
  return (
    <div className="container mx-auto px-4 py-10 md:py-12">
      <h1 className="text-3xl font-black tracking-tight md:text-4xl">Recently played games</h1>
      <div className="mt-8">
        <SavedGamesGrid kind="recent" />
      </div>
    </div>
  );
}
