import type { GuideTopic } from "./types";

// Fortnite Infinite — a six-page topic hub (overview + codes / map / skins /
// weapons / update). STATUS IS "preview" ON PURPOSE: as of 2026-12-02 the
// concrete facts (release date, POIs, weapons, skins, daily puzzle codes) are
// NOT yet confirmed against an official source, so this ships as an
// unreachable-from-search, noindex preview with clearly-marked placeholder
// sections. Flip status to "published" only after filling the real facts and
// pinning them in scripts/verify-guides.mjs (see the fiFact block there).
// Cover art is generated placeholder (scripts/gen-fortnite-infinite-covers.mjs)
// — replace with official artwork before publishing.

const updatedAt = "2026-12-02T00:00:00+08:00";

const unverifiedNote = [
  "This page is a working preview. The specifics below are placeholders and have not yet been confirmed against an official Fortnite source. Details — the release timing, locations, weapons, skins and any daily puzzle codes — will be filled in as Epic confirms them.",
  "Nothing here should be treated as final. Check back, or watch the official Fortnite news page linked in the sources, for the confirmed details.",
];

const cover = (file: string, alt: string) => ({
  src: `/images/guides/${file}`,
  alt,
  credit: "PlayBloo placeholder cover — replace with official artwork",
  sourceUrl: "https://www.fortnite.com/",
  width: 1600,
  height: 900,
});

export const fortniteInfinite: GuideTopic = {
  slug: "fortnite-infinite",
  name: "Fortnite Infinite",
  officialName: "Fortnite — Infinite (Chapter 6)",
  title: "Fortnite Infinite Guide: Overview, Codes, Map, Skins, Weapons",
  description:
    "A working hub for Fortnite Infinite: the overview, daily puzzle codes, the new map and POIs, skins and Battle Pass, new weapons, and the update and downtime schedule. Details fill in as Epic confirms them.",
  status: "draft",
  kind: "collection",
  heroFact: "Fortnite Infinite · overview, codes, map, skins, weapons and update pages",
  platforms: ["PlayStation", "Xbox", "Nintendo Switch", "PC", "Mobile"],
  releaseDate: "2026-12-02",
  releaseStatus: "upcoming",
  publisher: "Epic Games",
  cover: cover("fortnite-infinite.webp", "Fortnite Infinite overview placeholder cover with the title Fortnite Infinite"),
  publishedAt: updatedAt,
  updatedAt,
  verifiedAt: "2026-12-02",
  sources: [
    { id: "fortnite-news", label: "Fortnite — official news (confirm Infinite details here)", url: "https://www.fortnite.com/news" },
    { id: "fortnite-home", label: "Fortnite — official home", url: "https://www.fortnite.com/" },
  ],
  sections: [
    {
      id: "what-is-infinite",
      title: "What Fortnite Infinite is",
      paragraphs: [
        "Fortnite Infinite is the working name for the next chapter of Fortnite. This hub collects the pages we will keep updated as Epic confirms the details: an overview with the release timing and an introduction to the mode, daily puzzle codes with their verification status, the new map and its points of interest, the new skins and Battle Pass items, the new weapons, and the update and downtime schedule.",
        "Because the specifics are still being confirmed, treat every page here as a preview. We will replace the placeholders with verified facts and cite the official source on each one.",
      ],
    },
    {
      id: "pages",
      title: "The pages in this guide",
      bullets: [
        "Overview — release timing and an introduction to Fortnite Infinite.",
        "Daily puzzle codes — today's puzzle code and whether it has been verified to work.",
        "Map and POIs — the new map, its locations and points of interest.",
        "Skins and Battle Pass — new outfits and Battle Pass items.",
        "Weapons — new guns and gear added in the update.",
        "Update and downtime — patch notes, server downtime windows and go-live times.",
      ],
      link: { label: "See the daily puzzle codes", href: "/guides/fortnite-infinite/codes" },
    },
    {
      id: "status",
      title: "Editorial status",
      paragraphs: unverifiedNote,
    },
  ],
  articles: [
    {
      slug: "codes",
      title: "Fortnite Infinite Daily Puzzle Codes and Verification",
      shortTitle: "Puzzle codes",
      description:
        "Today's Fortnite Infinite daily puzzle code and whether it has been verified to work, plus how we confirm each code. Updated daily.",
      category: "Codes",
      status: "preview",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["overview", "map"],
      cover: cover("fortnite-infinite-codes.webp", "Fortnite Infinite daily puzzle codes placeholder cover"),
      sections: [
        {
          id: "today",
          title: "Today's puzzle code",
          paragraphs: [
            "The daily puzzle code for Fortnite Infinite goes here. Each day we list the code and mark whether it has been confirmed to redeem successfully.",
            "Status today: awaiting the first confirmed code. This section is updated every day.",
          ],
          table: {
            headers: ["Date", "Code", "Status"],
            rows: [
              ["2026-12-02", "—", "Unverified"],
            ],
          },
        },
        {
          id: "how-verified",
          title: "How we verify a code",
          paragraphs: [
            "A code is only marked verified after someone has redeemed it successfully on the official Fortnite servers. Codes that are rumored but not yet confirmed stay marked unverified, and expired codes are removed from the top of the list.",
          ],
        },
      ],
    },
    {
      slug: "map",
      title: "Fortnite Infinite Map, Locations and POIs",
      shortTitle: "Map and POIs",
      description:
        "The Fortnite Infinite map: new locations, named points of interest and how the terrain is laid out, updated as Epic reveals the map.",
      category: "Map",
      status: "preview",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["overview", "weapons"],
      cover: cover("fortnite-infinite-map.webp", "Fortnite Infinite map and points of interest placeholder cover"),
      sections: [
        {
          id: "overview-map",
          title: "The map at a glance",
          paragraphs: unverifiedNote,
        },
        {
          id: "pois",
          title: "Locations and POIs",
          bullets: [
            "Named locations will be listed here as Epic reveals them.",
            "Each point of interest will note what it offers — loot, landmarks and named spots.",
          ],
        },
      ],
    },
    {
      slug: "skins",
      title: "Fortnite Infinite Skins and Battle Pass",
      shortTitle: "Skins and Battle Pass",
      description:
        "New Fortnite Infinite outfits and Battle Pass items, updated as the cosmetics are revealed.",
      category: "Cosmetics",
      status: "preview",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["overview", "weapons"],
      cover: cover("fortnite-infinite-skins.webp", "Fortnite Infinite skins and Battle Pass placeholder cover"),
      sections: [
        {
          id: "new-skins",
          title: "New outfits",
          paragraphs: unverifiedNote,
        },
        {
          id: "battle-pass",
          title: "Battle Pass items",
          bullets: [
            "Free and Premium Battle Pass items will be listed here as they are revealed.",
          ],
        },
      ],
    },
    {
      slug: "weapons",
      title: "Fortnite Infinite New Weapons",
      shortTitle: "Weapons",
      description:
        "The new guns and gear added in Fortnite Infinite, updated as the arsenal is revealed.",
      category: "Weapons",
      status: "preview",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["map", "overview"],
      cover: cover("fortnite-infinite-weapons.webp", "Fortnite Infinite new weapons placeholder cover"),
      sections: [
        {
          id: "new-weapons",
          title: "New guns and gear",
          paragraphs: unverifiedNote,
          table: {
            headers: ["Weapon", "Type", "Rarity", "Notes"],
            rows: [
              ["—", "—", "—", "Awaiting official reveal"],
            ],
          },
        },
      ],
    },
    {
      slug: "update",
      title: "Fortnite Infinite Update and Downtime",
      shortTitle: "Update and downtime",
      description:
        "Fortnite Infinite patch notes, server downtime windows and go-live times, kept current through each update.",
      category: "Update",
      status: "preview",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["overview", "codes"],
      cover: cover("fortnite-infinite-update.webp", "Fortnite Infinite update and downtime placeholder cover"),
      sections: [
        {
          id: "patch-notes",
          title: "Patch notes",
          paragraphs: unverifiedNote,
        },
        {
          id: "downtime",
          title: "Downtime and go-live times",
          paragraphs: [
            "Scheduled server maintenance windows and the time servers come back online will be listed here ahead of each update.",
          ],
        },
      ],
    },
  ],
};
