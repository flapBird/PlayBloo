import type { Metadata } from "next";
import { SavedGamesGrid } from "@/components/library/SavedGamesGrid";

export const metadata: Metadata = {
  title: "Your Favorites",
  robots: { index: false, follow: true },
};

export default function FavoritesPage() {
  return (
    <div className="container mx-auto px-4 pt-6 pb-10 md:pt-7 md:pb-12">
      <h1 className="text-3xl font-black tracking-tight md:text-4xl">Your Favorites</h1>
      <div className="mt-7">
        <SavedGamesGrid kind="favorites" />
      </div>
    </div>
  );
}
