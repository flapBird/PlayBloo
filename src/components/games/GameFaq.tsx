import type { GameFaqEntry } from "@/lib/game-faqs";

export function GameFaq({ entries }: { entries: GameFaqEntry[] }) {
  if (!entries.length) return null;
  return (
    <section aria-labelledby="game-faq">
      <h2 id="game-faq" className="text-xl font-bold mb-3">
        Frequently asked questions
      </h2>
      <div className="space-y-4">
        {entries.map((entry) => (
          <div key={entry.question}>
            <h3 className="font-bold text-foreground">{entry.question}</h3>
            <p className="mt-1 leading-relaxed text-muted-foreground">{entry.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
