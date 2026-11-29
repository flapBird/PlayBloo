"use client";

import { useEffect, useRef } from "react";

const AD_SCRIPT_SRC = "https://bauval.org/21/ad3a879f7acefad94dcedffe0b2a6b57";
const CONTAINER_ID = "container-ad3a879f7acefad94dcedffe0b2a6b57";

// Same runtime guard as GA/Clarity in layout.tsx: the ad network is only ever
// contacted from the production hostname. localhost, 127.0.0.1, *.local,
// private-network addresses, file: and preview deployments all fail the exact
// match, so no external request is ever made outside production.
const PRODUCTION_HOSTNAME = "playbloo.net";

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
    if (window.location.hostname !== PRODUCTION_HOSTNAME) return;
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
      <p className="border-b bg-muted/30 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        Advertisement
      </p>
      <div className="p-3">
        <div id={CONTAINER_ID} />
      </div>
    </div>
  );
}
