"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useRef, useState } from "react";

interface GameArticleProps {
  title: string;
  sections: { id: string; heading: string; text: string | null }[];
  screenshots: string[];
}

// Only style unambiguous key bindings. Free-form instructions stay intact.
const keyName = /^(?:[a-z0-9]|F\d{1,2}|Space(?:bar)?|Shift|Enter|Esc(?:ape)?|Tab|Ctrl|Alt|Backspace|Arrow keys|[←↑→↓])$/i;

function ControlLine({ line }: { line: string }) {
  const match = line.match(/^(.+?)(\s+[–—-]\s+|:\s+)(.+)$/);
  if (!match) return <p>{line}</p>;
  const [, left, separator, right] = match;
  const parts = (value: string) => value.split(/(\s*[/+,]\s*)/);
  const isBinding = (value: string) => parts(value).every((part, i) => i % 2 || keyName.test(part));
  const binding = isBinding(right) ? right : isBinding(left) ? left : null;
  if (!binding) return <p>{line}</p>;
  const keys = parts(binding).map((part, i) => i % 2 ? part : (
    <kbd key={i} className="inline-block min-w-6 rounded-md border border-b-2 bg-muted px-1.5 text-center font-mono text-sm font-semibold text-foreground">{part}</kbd>
  ));
  return <p>{binding === right ? left : keys}{separator}{binding === right ? keys : right}</p>;
}

export function GameArticle({ title, sections, screenshots }: GameArticleProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const images = screenshots.filter((src) => !failed.includes(src));
  const index = active ? images.indexOf(active) : -1;
  const count = images.length;

  function move(step: number) {
    setActive(images[(index + step + count) % count]);
  }

  function discard(src: string) {
    setFailed((previous) => [...previous, src]);
    if (active === src) {
      if (count > 1) move(1);
      else setActive(null);
    }
  }

  // Spread previews through the available copy. The last preview opens
  // onto the remaining images even when there's only one paragraph.
  const slots = Math.min(count, sections.length || 1);
  const previews = new Map<number, number>();
  for (let i = 0; i < slots; i++) {
    previews.set(Math.floor(i * sections.length / slots), i);
  }

  function preview(i: number) {
    const src = images[i];
    const extra = i === slots - 1 ? count - slots : 0;
    return (
      <button
        type="button"
        aria-label={`Enlarge ${title} image ${i + 1} of ${count}`}
        onClick={() => {
          setActive(src);
          dialog.current?.showModal();
        }}
        className={`group relative mt-4 block aspect-video w-full max-w-xl cursor-zoom-in overflow-hidden rounded-xl bg-muted focus-visible:outline-2 focus-visible:outline-primary ${
          sections.length ? "@[34rem]:mt-1 @[34rem]:mb-2 @[34rem]:w-[40%] @[34rem]:max-w-sm" : ""
        } ${i % 2 ? "@[34rem]:float-left @[34rem]:mr-6" : "@[34rem]:float-right @[34rem]:ml-6"}`}
      >
        <Image src={src} alt="" fill unoptimized loading="lazy" onError={() => discard(src)}
          className="object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.03]" />
        {extra > 0 && (
          <span className="absolute right-2 bottom-2 rounded-full bg-black/70 px-2.5 py-1 text-sm font-semibold text-white">+{extra}</span>
        )}
      </button>
    );
  }

  return (
    <>
      {sections.map(({ id, heading, text }, i) => {
        const slot = previews.get(i);
        const copy = (text ?? "").trim();
        const lines = copy.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        const [lead, ...rest] = copy.split(/\n\s*\n/);
        return (
          <section key={id} id={id} className="@container scroll-mt-20">
            <h2 className="mb-3 text-xl font-bold">{heading}</h2>
            <div className="flex flex-col leading-relaxed whitespace-pre-wrap text-muted-foreground wrap-anywhere @[34rem]:flow-root">
              {slot !== undefined && preview(slot)}
              {id === "features" && lines.length > 1 ? (
                <ul className="order-first flow-root list-disc space-y-1.5 pl-5 marker:text-primary">
                  {lines.map((line, j) => <li key={j}>{line.replace(/^[-*•]\s+/, "")}</li>)}
                </ul>
              ) : id === "controls" ? (
                <div className="order-first flow-root space-y-2">
                  {lines.map((line, j) => <ControlLine key={j} line={line} />)}
                </div>
              ) : (
                <>
                  <p className="order-first">{lead}</p>
                  {rest.map((paragraph, j) => (
                    <p key={j} className="mt-4">{paragraph}</p>
                  ))}
                </>
              )}
            </div>
          </section>
        );
      })}
      {!sections.length && count > 0 && preview(0)}
      {count > 0 && (
        <dialog
          ref={dialog}
          aria-label={`${title} gallery`}
          onClose={() => setActive(null)}
          onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
              event.preventDefault();
              move(event.key === "ArrowRight" ? 1 : -1);
            }
          }}
          className="fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none bg-transparent text-white backdrop:bg-black/95 open:grid open:place-items-center"
        >
          <button type="button" aria-label="Close gallery" onClick={() => dialog.current?.close()}
            className="absolute top-2 right-2 z-10 rounded-full bg-black/60 p-3 hover:bg-black"><X /></button>
          {active && (
            <Image src={active} alt={`${title} — ${index + 1} of ${count}`} unoptimized width={1280} height={720}
              className="max-h-[85dvh] w-auto max-w-full object-contain" onError={() => discard(active)} />
          )}
          {count > 1 && (
            <>
              <button type="button" aria-label="Previous image" onClick={() => move(-1)}
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-3 hover:bg-black"><ChevronLeft /></button>
              <button type="button" aria-label="Next image" onClick={() => move(1)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/60 p-3 hover:bg-black"><ChevronRight /></button>
              <span aria-live="polite" className="absolute bottom-3 rounded-full bg-black/60 px-3 py-1 text-sm tabular-nums">{index + 1} / {count}</span>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
