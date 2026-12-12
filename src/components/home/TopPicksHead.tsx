"use client";

import { useCallback, useSyncExternalStore } from "react";
import { LIBRARY_CHANGE_EVENT, getRecentPlays } from "@/lib/user-library";

/**
 * "Top picks for you" heading, shown only for visitors whose recently-played
 * list is non-empty: "for you" reads as personalization, which a fresh
 * visitor has none of. Subscribes to the play history, so the heading appears
 * with the first game played and goes when the history is cleared.
 */
export function TopPicksHead() {
  const subscribe = useCallback((onStoreChange: () => void) => {
    window.addEventListener(LIBRARY_CHANGE_EVENT, onStoreChange);
    window.addEventListener("storage", onStoreChange);
    return () => {
      window.removeEventListener(LIBRARY_CHANGE_EVENT, onStoreChange);
      window.removeEventListener("storage", onStoreChange);
    };
  }, []);
  const hasPlays = useSyncExternalStore(
    subscribe,
    () => String(getRecentPlays(1).length > 0),
    () => "false",
  );
  if (hasPlays !== "true") return null;
  return (
    <div className="home-row-head">
      <h2 className="home-row-title">Top picks for you</h2>
    </div>
  );
}
