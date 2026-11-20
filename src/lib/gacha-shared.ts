/**
 * Client-safe Game Gacha constants and types, shared by the server pool
 * builder (`gacha.ts`), the browser-local library (`gacha-library.ts`) and
 * the gacha UI. Nothing in here may import server-only modules.
 */

export type GachaRarity = "common" | "rare" | "epic" | "legendary";

export const GACHA_RARITY_ORDER: GachaRarity[] = ["legendary", "epic", "rare", "common"];

export interface GachaRarityInfo {
  id: GachaRarity;
  label: string;
  /** Relative weight among eligible standard-pack rarity tiers. */
  odds: number;
}

export const GACHA_RARITIES: GachaRarityInfo[] = [
  { id: "legendary", label: "Legendary", odds: 3 },
  { id: "epic", label: "Epic", odds: 12 },
  { id: "rare", label: "Rare", odds: 25 },
  { id: "common", label: "Common", odds: 60 },
];

export interface GachaPoolGame {
  id: string;
  slug: string;
  title: string;
  thumbnailUrl: string | null;
  playsOnSite: boolean;
  externalUrl: string | null;
  categorySlug: string | null;
  categoryName: string | null;
  rarity: GachaRarity;
}

export interface GachaTheme {
  slug: string;
  name: string;
}

export interface GachaData {
  pool: GachaPoolGame[];
  theme: GachaTheme | null;
  totalGames: number;
  counts: Record<GachaRarity, number>;
}

function pickRarityTier(choices: GachaPoolGame[]) {
  const available = new Set(choices.map((game) => game.rarity));
  const tiers = GACHA_RARITIES.filter((tier) => available.has(tier.id));
  let roll = Math.random() * tiers.reduce((sum, tier) => sum + tier.odds, 0);
  for (const tier of tiers) {
    roll -= tier.odds;
    if (roll < 0) return choices.filter((game) => game.rarity === tier.id);
  }
  return choices;
}

/** Reserve the majority of each pack for distinct on-site games, even in a skewed catalogue. */
export function drawGachaGames(pool: GachaPoolGame[], owned: Set<string>, requestedSize: number, themed: boolean) {
  const size = Math.min(requestedSize, pool.length);
  const cards: GachaPoolGame[] = [];
  let remaining = pool;
  for (let i = 0; i < size; i++) {
    let choices = remaining;
    if (!themed && i === size - 1 && cards.every((game) => game.rarity === "common")) {
      const rarePlus = choices.filter((game) => game.rarity !== "common");
      if (rarePlus.length) choices = rarePlus;
    }

    const onSite = choices.filter((game) => game.playsOnSite);
    // Only the final slot may favor a new external game over an owned on-site one.
    if (i < size - 1 && onSite.length) choices = onSite;
    const fresh = choices.filter((game) => !owned.has(game.id));
    if (fresh.length) choices = fresh;
    const playable = choices.filter((game) => game.playsOnSite);
    if (playable.length) choices = playable;

    const tierChoices = themed ? choices : pickRarityTier(choices);
    const game = tierChoices[Math.floor(Math.random() * tierChoices.length)];
    cards.push(game);
    remaining = remaining.filter((candidate) => candidate.id !== game.id);
  }
  return cards;
}
