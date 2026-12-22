"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

interface GameScreenshotsProps {
  screenshots: string[];
  title: string;
}

/**
 * Screenshot gallery for a game detail page: a responsive thumbnail grid that
 * opens a full-screen lightbox on click, with arrow-key / on-screen navigation.
 * Images are served directly (no /_next/image) to match the site-wide
 * `images.unoptimized` policy, so every screenshot must already be compressed.
 */
export function GameScreenshots({ screenshots, title }: GameScreenshotsProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const count = screenshots.length;

  useEffect(() => {
    if (openIndex === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenIndex(null);
      else if (event.key === "ArrowRight") setOpenIndex((i) => (i === null ? i : (i + 1) % count));
      else if (event.key === "ArrowLeft") setOpenIndex((i) => (i === null ? i : (i - 1 + count) % count));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openIndex, count]);

  if (count === 0) return null;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {screenshots.map((src, index) => (
          <button
            key={`${src}-${index}`}
            type="button"
            onClick={() => setOpenIndex(index)}
            className="group relative aspect-video overflow-hidden rounded-lg border bg-muted"
            aria-label={`View screenshot ${index + 1} of ${count}`}
          >
            <Image
              src={src}
              alt={`${title} screenshot ${index + 1}`}
              fill
              sizes="(max-width: 640px) 50vw, 33vw"
              loading="lazy"
              unoptimized
              className="object-cover transition-transform duration-200 group-hover:scale-105"
            />
          </button>
        ))}
      </div>

      {openIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${title} screenshots`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setOpenIndex(null)}
        >
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); setOpenIndex(null); }}
            className="absolute right-4 top-4 rounded-full bg-white/10 px-3 py-1 text-sm font-bold text-white hover:bg-white/20"
            aria-label="Close screenshots"
          >
            ✕
          </button>
          <div
            className="relative h-full max-h-[85vh] w-full max-w-6xl"
            onClick={(event) => event.stopPropagation()}
          >
            <Image
              src={screenshots[openIndex]}
              alt={`${title} screenshot ${openIndex + 1}`}
              fill
              sizes="100vw"
              unoptimized
              className="object-contain"
            />
          </div>
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={(event) => { event.stopPropagation(); setOpenIndex((openIndex - 1 + count) % count); }}
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-white/10 px-4 py-2 text-xl text-white hover:bg-white/20"
                aria-label="Previous screenshot"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={(event) => { event.stopPropagation(); setOpenIndex((openIndex + 1) % count); }}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-white/10 px-4 py-2 text-xl text-white hover:bg-white/20"
                aria-label="Next screenshot"
              >
                ›
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
