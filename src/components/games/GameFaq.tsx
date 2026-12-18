import type { GameFaqEntry } from "@/lib/game-faqs";

export function GameFaq({ entries, title }: { entries: GameFaqEntry[]; title?: string }) {
  if (!entries.length) return null;
  return (
    <section aria-labelledby="game-faq" className="rounded-2xl border bg-card p-5 sm:p-6">
      <h2 id="game-faq" className="text-xl font-bold tracking-tight">
        Frequently asked questions
      </h2>
      {title && (
        <p className="mt-1 text-sm text-muted-foreground">Quick answers about {title}.</p>
      )}
      <div className="mt-4 divide-y divide-border/70">
        {entries.map((entry, index) => (
          <article key={entry.question} className="py-4 first:pt-0 last:pb-0">
            <h3 className="flex gap-2.5 text-[15px] font-bold leading-6 text-foreground">
              <span aria-hidden="true" className="mt-0.5 shrink-0 font-mono text-xs font-semibold tabular-nums text-primary/70">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0">{entry.question}</span>
            </h3>
            <p className="mt-1.5 pl-6 text-sm leading-relaxed text-muted-foreground">
              {entry.answer}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
