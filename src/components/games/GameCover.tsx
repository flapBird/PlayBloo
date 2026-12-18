"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { cdnCoverUrl, shouldBypassImageOptimization } from "@/lib/game-utils";

interface GameCoverProps {
  src: string;
  alt?: string;
  eager?: boolean;
  sizes: string;
  className?: string;
  /**
   * Explicit intrinsic size. Pass a matching pair for grids whose box has a
   * fixed ratio (e.g. the 2:1 related-game cards) so the emitted <img> carries
   * width/height attributes instead of relying on `fill`. The caller must
   * still reserve the box (aspect-ratio) to avoid layout shift.
   */
  width?: number;
  height?: number;
}

/**
 * Cover image with a built-in loading skeleton: a shimmer overlay paints the
 * media box while the (lazy) bytes are in flight, then removes itself entirely
 * once the image has decoded — so nothing animates on a settled page.
 */
export function GameCover({ src: rawSrc, alt = "", eager = false, sizes, className = "", width, height }: GameCoverProps) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const src = cdnCoverUrl(rawSrc) || rawSrc;
  const sized = Boolean(width && height);

  // Cached images can finish before hydration, so onLoad alone is not enough.
  useEffect(() => {
    if (imgRef.current?.complete && (imgRef.current?.naturalWidth ?? 0) > 0) setLoaded(true);
  }, []);

  return (
    <span className={`cover-shimmer ${loaded ? "is-loaded" : ""} ${className}`} aria-hidden="true">
      {sized ? (
        <Image
          ref={imgRef}
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          onLoad={() => setLoaded(true)}
          unoptimized={shouldBypassImageOptimization(src)}
          className="h-full w-full object-cover"
          sizes={sizes}
        />
      ) : (
        <Image
          ref={imgRef}
          src={src}
          alt={alt}
          fill
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
          onLoad={() => setLoaded(true)}
          unoptimized={shouldBypassImageOptimization(src)}
          className="object-cover"
          sizes={sizes}
        />
      )}
    </span>
  );
}
