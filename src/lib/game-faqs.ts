import "server-only";

/**
 * Curated per-game FAQ blocks.
 *
 * A game page already renders its description, controls and tips, but those
 * read as prose: there is no question/answer structure for the long-tail
 * queries Search Console keeps showing ("is X free", "can I play X without
 * download", "where can I play X"). This file adds that structure for the few
 * pages that actually earn those impressions, without another DB column —
 * the same curated-in-code approach as `priority-pages.ts`.
 *
 * Entries are rendered as H2 + H3 questions and emitted as FAQPage JSON-LD,
 * so keep each answer a complete, self-contained sentence or two with the full
 * game name in it. Only add a slug when its questions are grounded in facts
 * verified elsewhere on the page; a page with no entry renders no FAQ block.
 */
export interface GameFaqEntry {
  question: string;
  answer: string;
}

export const GAME_FAQS: Record<string, GameFaqEntry[]> = {
  "block-puzzle-torture": [
    {
      question: "Is Block Puzzle Torture free to play?",
      answer:
        "Yes. Block Puzzle Torture is completely free to play in your browser, with no download, no account and no payment screen. Open the page, press Start on the title screen and the first board is ready within seconds. It is a small independent game, so nothing gates the puzzle behind a purchase.",
    },
    {
      question: "Can I play Block Puzzle Torture without downloading anything?",
      answer:
        "Yes. The Block Puzzle Torture game runs entirely in the browser on desktop and mobile, so you never install a file to play it. The build loads straight from the page and your progress is saved locally in the browser instead of on a server. If the GitHub Pages host is slow on your network, give it a moment and refresh once — there is still no download step.",
    },
    {
      question: "How does the scissors cut work in Block Puzzle Torture?",
      answer:
        "From level 2 a pair of scissors appears next to the hint button. Select the scissors, choose the oversized block you want to trim, then drag a straight line across a grid line along the dashed guide. You get one scissors cut per board and it cannot be undone, so count the empty cells before you commit. The cut splits a large piece into two smaller ones and plays a cartoon blood splash and a scream, which still animates when the sound is muted.",
    },
    {
      question: "Where can I play Block Puzzle Torture?",
      answer:
        "You can play Block Puzzle Torture right here on PlayBloo, embedded on this page, or on the developer's own GitHub Pages build. It works on phones and tablets with touch controls, and in any modern Chrome, Firefox, Safari or Edge browser. The interface is available in Korean, Japanese, English and Chinese.",
    },
    {
      question: "Is there a Block Puzzle Torture 3D version?",
      answer:
        "The smiling blocks have a soft 3D look — rounded edges, little arms and feet, and animated faces — but the puzzle itself is a fixed-orientation grid: shapes never rotate, and you only drag and drop. There is no separate 3D or first-person mode beyond that art style. If you have seen clips of a rotating-cube block puzzle, those are different games, not Block Puzzle Torture.",
    },
    {
      question: "Is Block Puzzle Torture the same as the Torture Room from Zero Escape?",
      answer:
        "No. Block Puzzle Torture is a player nickname for 혐규's free browser game Block Puzzle. The Torture Room is a separate escape-room puzzle from the Zero Escape series (999), and the two share nothing but the word \"torture\".",
    },
    {
      question: "How do you clear a level in Block Puzzle Torture?",
      answer:
        "Fill the 4x4 tray first: drag blocks from the floor until the counter reads full. Filling the tray is not enough on its own — every leftover block and offcut still sitting on the floor has to go into the silver bin before the level clears. Plan which of the two spares you are binning while you place the rest, and watch the 0/16-style counter along the bottom to see how much of the tray is filled.",
    },
    {
      question: "Does Block Puzzle Torture save your progress?",
      answer:
        "Yes. Block Puzzle Torture remembers your progress locally in the browser, so you can close the tab and pick up on the level you reached. Because the save lives on your own device rather than an account, clearing your browser data or switching devices starts you over. There is no sign-in and nothing is uploaded.",
    },
    {
      question: "Can you play Block Puzzle Torture on a phone?",
      answer:
        "Yes. Block Puzzle Torture works on phones and tablets with touch controls — drag the blocks with a finger instead of a mouse, and the scissors cut is the same drag across a grid line. The layout fits portrait screens and no app install is needed. A slower mobile connection only affects how quickly the page loads, not how the puzzle plays.",
    },
  ],
};
