import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface LevelSummary {
  id: string;
  level_number: number;
  title: string;
  slug: string;
}

interface Props {
  gameSlug: string;
  levels: LevelSummary[];
}

// Rendered on the server from the page's own read: every level is a real link
// in the HTML, so crawlers see the whole set without running a fetch.
export function LevelEpisodes({ gameSlug, levels }: Props) {
  if (levels.length === 0) {
    return (
      <p className="text-muted-foreground text-sm py-12 text-center">
        No walkthroughs available yet. Check back soon for new guides.
      </p>
    );
  }

  return (
    <div>
      <p className="text-sm text-muted-foreground mb-5">
        {levels.length} walkthrough{levels.length > 1 ? "s" : ""} available
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
        {levels.map(level => (
          <Link
            key={level.id}
            title={level.title}
            href={`/game/${gameSlug}/level/${level.slug}`}
            className="group flex min-h-12 items-center gap-2.5 px-3 py-2.5 rounded-lg border border-border bg-card hover:border-primary/30 hover:bg-primary/5 transition-all"
          >
            <span className="text-sm font-bold flex-1 group-hover:text-primary transition-colors">
              Level {level.level_number}
            </span>
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 opacity-50 group-hover:opacity-100 transition-opacity" />
          </Link>
        ))}
      </div>
    </div>
  );
}
