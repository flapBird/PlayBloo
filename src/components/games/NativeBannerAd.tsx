"use client";

import { useEffect, useRef } from "react";

const AD_SCRIPT_SRC = "https://bauval.org/21/3e76c02371517ac9ced0e672958c6719";
const CONTAINER_ID = "container-3e76c02371517ac9ced0e672958c6719";

// Host allow-list for script injection: production plus local dev so the ad
// can be verified locally (user request, 2026-11-29). Analytics in layout.tsx
// keep their strict production-only guard; only this ad slot opens localhost.
// Preview deployments and unknown hosts stay blocked.
const ALLOWED_HOSTNAMES = new Set(["playbloo.net", "localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Native banner slot for the game detail sidebar. The provider snippet
 * (script + #container-<hash> div) scans the DOM for the container when the
 * script executes, so the script is injected client-side after the container
 * has rendered. Re-injected on every mount: client-side navigation unmounts
 * the old container, and a fresh script run is what refills the new one.
 */
export function NativeBannerAd() {
  const injected = useRef(false);

  useEffect(() => {
    if (injected.current) return;
    if (!ALLOWED_HOSTNAMES.has(window.location.hostname)) return;
    injected.current = true;

    const script = document.createElement("script");
    script.async = true;
    script.setAttribute("fetchpriority", "high");
    script.dataset.cfasync = "false";
    script.src = AD_SCRIPT_SRC;
    document.body.appendChild(script);
  }, []);

  return (
    <div className="overflow-hidden rounded-xl border" aria-label="Advertisement">
      <div className="p-3">
        <div id={CONTAINER_ID} />
      </div>
      <p className="border-t bg-muted/30 px-3 py-1.5 text-center text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        Advertisement
      </p>
    </div>
  );
}
