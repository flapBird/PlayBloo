import { HomeRail } from "./HomeRail";
import { GameCard, type GameCardGame } from "@/components/games/GameCard";
import { Sparkles } from "lucide-react";

/**
 * "Featured games": the editors' picks as the third homepage row, after New
 * games and Trending now. The cards are the ones every other row uses, so a
 * game looks the same wherever it appears. The page passes them in display
 * order — see `composeHomeRows` for which picks are shown and what stands in.
 */
export function HomePicks({ games }: { games: GameCardGame[] }) {
  if (!games.length) return null;

  return (
    <section aria-labelledby="home-picks-heading" className="home-row">
      <div className="home-row-head">
        <h2 id="home-picks-heading" className="home-row-title">
          <Sparkles className="home-row-title-icon text-primary" aria-hidden="true" />
          Featured games
        </h2>
      </div>
      <HomeRail label="featured games">
        {games.map((game) => (
          <div className="home-row-item" key={game.id}>
            <GameCard game={game} overlayMeta hideStatus />
          </div>
        ))}
      </HomeRail>
    </section>
  );
}
