"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function HomeRail({ label, className = "home-row-track", children }: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const track = useRef<HTMLDivElement>(null);
  const id = useId();
  const [edges, setEdges] = useState({ previous: false, next: false });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    function update() {
      if (!el) return;
      const previous = el.scrollLeft > 1;
      const next = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
      setEdges(old => old.previous === previous && old.next === next ? old : { previous, next });
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [children]);

  function advance(direction: number) {
    const el = track.current;
    if (!el) return;
    const first = el.firstElementChild;
    if (!first) return;
    // A mobile mosaic group contains five side-by-side cards. Page by card
    // in that layout, and by group in the desktop mosaic.
    const items = first.getBoundingClientRect().width > el.clientWidth
      ? first.querySelectorAll("a")
      : el.children;
    const stride = items.length > 1
      ? items[1].getBoundingClientRect().left - items[0].getBoundingClientRect().left
      : el.clientWidth;
    if (stride <= 0) return;
    const perPage = Math.max(1, Math.floor(el.clientWidth / stride));
    const position = el.scrollLeft / stride;
    const target = direction > 0 ? Math.floor(position + .01) + perPage : Math.ceil(position - .01) - perPage;
    el.scrollTo({ left: target * stride, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  return (
    <div className="home-rail">
      <div ref={track} id={id} className={className}>{children}</div>
      <button type="button" className="home-rail-arrow left-1" disabled={!edges.previous} aria-label={`Scroll ${label} left`} aria-controls={id} onClick={() => advance(-1)}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <button type="button" className="home-rail-arrow right-1" disabled={!edges.next} aria-label={`Scroll ${label} right`} aria-controls={id} onClick={() => advance(1)}>
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}
