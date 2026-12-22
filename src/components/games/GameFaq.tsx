import type { GameFaqEntry } from "@/lib/types";

// Rendered inline with the other game-page sections (no card): one heading
// followed by divider-separated question/answer pairs, matching the plain
// prose blocks above it.
export function GameFaq({ entries }: { entries: GameFaqEntry[] }) {
  if (!entries.length) return null;
  return (
    <section aria-labelledby="game-faq">
      <h2 id="game-faq" className="scroll-mt-20 text-xl font-bold mb-3">
        Frequently asked questions
      </h2>
      <div className="divide-y divide-border/60">
        {entries.map((entry) => (
          <div key={entry.question} className="py-4 first:pt-0 last:pb-0">
            <h3 className="font-bold text-foreground">{entry.question}</h3>
            <p className="mt-1 text-muted-foreground leading-relaxed">{entry.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
