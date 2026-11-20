import { addPlayRecord } from "@/lib/user-library";

// Compatibility re-export for older imports. New code should use user-library.
export {
  addPlayRecord,
  clearHistory,
  getRecentPlays,
  removePlayRecord,
} from "@/lib/user-library";
export type { RecentPlayRecord as PlayHistoryItem } from "@/lib/user-library";

function reportStat(gameId: string, type: "play" | "external_click") {
  void fetch("/api/stats", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ game_id: gameId, type }),
  }).catch(() => {});
}

export function recordGameLaunch(game: Parameters<typeof addPlayRecord>[0]) {
  reportStat(game.gameId, "play");
  addPlayRecord(game);
}

export function trackExternalGameClick(gameId: string) {
  reportStat(gameId, "external_click");
}
