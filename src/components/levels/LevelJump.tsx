import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import type { GameLevelLink } from "@/lib/levels";

interface Props {
  gameSlug: string;
  levels: GameLevelLink[];
}

// Nine per row on desktop, six on phones. Anything past the first three rows
// folds away, so a game with a hundred levels cannot push the page down.
const VISIBLE_LEVELS = 27;

function LevelChips({ gameSlug, levels }: Props) {
  return (
    <ul className="grid grid-cols-6 gap-2 sm:grid-cols-9 2xl:grid-cols-[repeat(18,minmax(0,1fr))]">
      {levels.map((level) => (
        <li key={level.id}>
          <Link
            href={`/game/${gameSlug}/level/${level.slug}`}
            // One level page is an ~80KB payload; prefetching the whole strip
            // would cost more than the visit is worth.
            prefetch={false}
            title={level.title}
            className="flex h-10 items-center justify-center rounded-lg border bg-background text-sm font-bold tabular-nums transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {/* A player only needs the number; the hidden word gives each link
                a "Level N" anchor for screen readers and crawlers. */}
            <span className="sr-only">Level </span>
            {level.level_number}
          </Link>
        </li>
      ))}
    </ul>
  );
}

// Server-rendered: every published level is a plain link in the game page's
// HTML, so a stuck player is one click from the answer and crawlers meet the
// whole set without following the index first.
export function LevelJump({ gameSlug, levels }: Props) {
  if (levels.length === 0) return null;
  const visible = levels.slice(0, VISIBLE_LEVELS);
  const folded = levels.slice(VISIBLE_LEVELS);

  return (
    <section aria-labelledby="level-jump-heading" className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 id="level-jump-heading" className="flex items-center gap-2 text-base font-bold">
          <Lightbulb className="h-4 w-4 text-primary" />
          Stuck on a level?
        </h2>
        <Link
          href={`/game/${gameSlug}/level`}
          className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          All walkthroughs
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <div className="mt-3">
        <LevelChips gameSlug={gameSlug} levels={visible} />
      </div>
      {folded.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-primary">
            Show {folded.length} more level{folded.length === 1 ? "" : "s"}
          </summary>
          <div className="mt-3">
            <LevelChips gameSlug={gameSlug} levels={folded} />
          </div>
        </details>
      )}
    </section>
  );
}
