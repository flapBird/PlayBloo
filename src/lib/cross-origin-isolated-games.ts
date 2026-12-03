/**
 * Games whose engine build (Godot / Emscripten pthreads) allocates a
 * SharedArrayBuffer-backed WebAssembly.Memory and therefore only boots under
 * browser cross-origin isolation. Serving them needs all three of:
 *
 *   1. The embedding page (/game/<slug>) sends:
 *        Cross-Origin-Opener-Policy: same-origin
 *        Cross-Origin-Embedder-Policy: credentialless
 *      — src/proxy.ts attaches these. It uses `credentialless`, NOT
 *      `require-corp`, deliberately: credentialless still makes the page
 *      cross-origin isolated while letting ordinary cross-origin subresources
 *      (cover images, ad scripts, related-game thumbnails) load without
 *      demanding a Cross-Origin-Resource-Policy header. `require-corp` here
 *      would block all of those. Verified against itch.io's own game page,
 *      which sends exactly COOP: same-origin + COEP: credentialless.
 *
 *   2. The game document + its sub-resources on cdn.playbloo.net send:
 *        Cross-Origin-Opener-Policy: same-origin
 *        Cross-Origin-Embedder-Policy: require-corp
 *        Cross-Origin-Resource-Policy: cross-origin
 *      — a Cloudflare Transform Rule on the cdn.playbloo.net zone adds these,
 *      because R2 objects cannot carry custom response headers (wrangler
 *      r2 object put exposes only Content-Type/Cache-Control/…). The engine's
 *      own sub-resources are same-origin under that document, so require-corp
 *      there is safe.
 *
 *   3. The <iframe> embedding the game delegates the capability via
 *      allow="cross-origin-isolated" — GameIframe reads this list to opt in.
 *
 * Miss any one layer and the game stops at feature detection with a
 * "Cross-Origin Isolation / SharedArrayBuffer missing" notice. Verified
 * 2026-12-03 with this exact three-layer setup: window.crossOriginIsolated and
 * SharedArrayBuffer are both true inside the cross-origin iframe and the game
 * boots. Cross-origin isolation is infectious up the frame tree — a
 * cross-origin iframe cannot be isolated unless its embedder is too, which is
 * why the parent page needs headers even though it is not the game itself.
 *
 * Keep this list in sync with the Transform Rule on cdn.playbloo.net — adding
 * a game here without the matching R2-side header rule still boots the parent
 * page but leaves the game stuck at the loading screen.
 */
export const CROSS_ORIGIN_ISOLATED_GAME_SLUGS: ReadonlySet<string> = new Set([
  "this-desert-wont-vacuum-itself",
]);

export function needsCrossOriginIsolation(slug: string | null | undefined): boolean {
  return Boolean(slug) && CROSS_ORIGIN_ISOLATED_GAME_SLUGS.has(slug as string);
}

/**
 * Headers for the embedding page (/game/<slug>). `credentialless` is the key:
 * it isolates the page without breaking its cross-origin covers and ad
 * embeds. Cross-Origin-Resource-Policy is included for completeness and to
 * match how the game document itself is served; it is a no-op for same-origin
 * documents.
 */
export const PARENT_ISOLATION_HEADERS = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
  "Cross-Origin-Resource-Policy": "cross-origin",
} as const;
