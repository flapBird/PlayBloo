import type { GuideTopic } from "./types";

// Fortnite Infinite — a six-page topic hub (overview + codes / map / skins /
// weapons / update). Facts assembled on 2026-12-02 from the launch-event
// schedule (corroborated across fortnite.com news and two independent fan-run
// trackers, fortniteinfinite.net and fortniteinfinite.org) plus fan-reported
// mode, map, cosmetic and portal-code details. Confidence is called out inline:
// the Dec 5 launch schedule and mode lineup match the official event page,
// while specific POIs, skins, Battle Pass tiers and the portal code are
// fan-reported / leaked and marked as such. The Codes and Update pages are the
// two meant for daily upkeep.

const updatedAt = "2026-12-02T00:00:00.000Z";

const cover = (file: string, alt: string) => ({
  src: `/images/guides/${file}`,
  alt,
  credit: "Key art via fortniteinfinite.net (editorial; not PlayBloo original)",
  sourceUrl: "https://fortniteinfinite.net/",
  width: 1600,
  height: 900,
});

export const fortniteInfinite: GuideTopic = {
  slug: "fortnite-infinite",
  name: "Fortnite Infinite",
  officialName: "Fortnite Infinite (∞ S1) — permanent era after Chapter 7",
  title: "Fortnite Infinite: Launch Date, Codes and Map",
  description:
    "Fortnite Infinite launches December 5, 2026 as a permanent era replacing numbered chapters. Launch times, portal codes, map, skins and update plan.",
  status: "published",
  kind: "collection",
  heroFact: "Fortnite Infinite (∞ S1) · launches December 5, 2026 after the Out of Time finale",
  platforms: ["PlayStation", "Xbox", "Nintendo Switch", "PC", "Mobile"],
  releaseDate: "2026-12-05",
  releaseStatus: "upcoming",
  publisher: "Epic Games",
  cover: cover("fortnite-infinite-cover.webp", "Fortnite Infinite key art: the Giant Wall between snow-capped peaks and autumn ridges above Barrier Bay"),
  publishedAt: updatedAt,
  updatedAt,
  verifiedAt: "2026-12-02",
  sources: [
    { id: "fortnite-news", label: "Fortnite — Out of Time Chapter Finale Event, December 5 (official launch-event page)", url: "https://www.fortnite.com/news" },
    { id: "fortnite-home", label: "Fortnite — official home", url: "https://www.fortnite.com/" },
    { id: "fi-net", label: "FortniteInfinite.net — independent fan-run tracker (compiled 2026-12-01)", url: "https://fortniteinfinite.net/" },
    { id: "fi-org", label: "FortniteInfinite.org — fan-run Season 1 companion tracker (compiled 2026-12-01)", url: "https://fortniteinfinite.org/" },
  ],
  sections: [
    {
      id: "what-is-infinite",
      title: "What Fortnite Infinite is",
      paragraphs: [
        "Fortnite Infinite (∞ S1) is the permanent era that opens right after Chapter 7. It replaces the numbered chapters: instead of a Chapter 8, Epic is retiring the number and branding the new era with the infinity symbol — a stylized sideways 8. It is not a separate game or sequel; it installs as a direct update inside your existing Fortnite client on PC, PlayStation, Xbox, Switch and mobile.",
        "Nothing resets. Your locker cosmetics, V-Bucks, Fortnite Crew membership and Epic account progress all carry over. Epic calls it a new permanent era, and the fan trackers describe the working tagline as “The Future Has a Beginning.”",
      ],
      sourceIds: ["fortnite-news", "fi-net"],
    },
    {
      id: "release",
      title: "Launch date and schedule",
      releaseFacts: true,
      paragraphs: [
        "Fortnite Infinite arrives on December 5, 2026, immediately after the Chapter 7 finale event, Out of Time. The finale event playlist opens 40 minutes early at 1:20 PM ET / 10:20 AM PT / 6:20 PM UTC, with the Out of Time event itself starting at 2:00 PM ET / 11:00 AM PT / 7:00 PM UTC. Downtime begins right after the event, and the exact length had not been announced at the time of writing.",
        "The patch ships as part of the client (reported as build v44.00), so there is no separate download or store listing. Epic had not announced hardware cutoffs for PS4, Xbox One, Switch or Performance Mode PCs; fan trackers still advise keeping 25–45 GB of free space for the update.",
      ],
      sourceIds: ["fortnite-news", "fi-net", "fi-org"],
    },
    {
      id: "modes",
      title: "The three modes",
      bullets: [
        "Fortnite Infinite — the new flagship Battle Royale on an evolving map and story, the heart of the era.",
        "Fortnite OG — a nostalgia playlist with classic-era maps and loot.",
        "Fortnite Reload — a compact mode with reboot mechanics and tighter storm circles.",
        "All three share the same client and account, so you can switch between them without downloading anything.",
      ],
      sourceIds: ["fi-net", "fi-org"],
    },
    {
      id: "free-rewards",
      title: "December 5 free rewards",
      bullets: [
        "Out of Time event — one random unowned Solid Gold Captain outfit (A$AP Rocky, Lil Uzi Vert, Hatsune Miku, Kasane Teto, or Captain X) plus a loading screen.",
        "Log in December 5, 9 AM–3 PM ET — the Golden Community 'Brella, Gold Streak Wrap and Hope's Rucksack back bling return.",
        "Twitch Drop, December 5 9 AM ET to December 7 9 AM ET — the Solid Gold Jonesy outfit.",
      ],
      sourceIds: ["fi-net"],
    },
    {
      id: "pages",
      title: "The pages in this guide",
      bullets: [
        "Overview — what Fortnite Infinite is, the launch schedule and the three modes.",
        "Daily puzzle codes — the portal ARG code and its verification status, updated daily.",
        "Map and POIs — the new continent, its Giant Wall and the points of interest.",
        "Skins and Battle Pass — new outfits like Armored Brite Bomber and Armored Peely.",
        "Weapons — the new arsenal as Epic reveals it.",
        "Update and downtime — the launch-day timeline, patch build and Winterfest plan.",
      ],
      link: { label: "See the daily puzzle codes", href: "/guides/fortnite-infinite/codes" },
      sourceIds: ["fi-net", "fi-org"],
    },
    {
      id: "status",
      title: "Editorial status and sources",
      paragraphs: [
        "The December 5 launch schedule and mode lineup line up with Fortnite's own event page, so those are treated as reliable. The specific map locations, skins, Battle Pass tiers and the portal code come from independent fan trackers and leak coverage and are marked as fan-reported or unconfirmed where they appear. This hub is kept current as Epic confirms details.",
      ],
      sourceIds: ["fortnite-news", "fi-net", "fi-org"],
    },
  ],
  articles: [
    {
      slug: "codes",
      title: "Fortnite Infinite Daily Puzzle Codes",
      shortTitle: "Puzzle codes",
      description:
        "The Fortnite Infinite portal ARG code and where to redeem it, with a daily verification-status table. Updated each day through the cipher period.",
      category: "Codes",
      status: "published",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["map", "weapons", "update"],
      cover: cover("fortnite-infinite-codes-cover.webp", "Fortnite Infinite portal anomaly key art"),
      sections: [
        {
          id: "portal-code",
          title: "The portal puzzle code",
          paragraphs: [
            "Fortnite Infinite runs a portal ARG on portals.fortnite.com. The community-found teaser code is “1NC-0M1-NG!” (also accepted as “1NC0M1NG!”), which fans tie to the phrase “For the wall! For Barrier Bay!”. New ciphers were expected daily through the December 1–4 window ahead of the December 5 launch.",
            "This is a portal teaser, not a daily login reward code. We list each code with a verification status below and update the table daily while the cipher period runs.",
          ],
          table: {
            headers: ["Date", "Code", "Where", "Status"],
            rows: [
              ["2026-12-01", "1NC-0M1-NG!", "portals.fortnite.com", "Community-found"],
              ["2026-12-02", "1NC-0M1-NG!", "portals.fortnite.com", "Community-found"],
              ["2026-12-03", "Awaiting daily cipher", "portals.fortnite.com", "Unconfirmed"],
              ["2026-12-04", "Awaiting daily cipher", "portals.fortnite.com", "Unconfirmed"],
            ],
          },
          sourceIds: ["fi-net", "fi-org"],
        },
        {
          id: "how-verified",
          title: "How we mark a code",
          paragraphs: [
            "A code is marked verified only after someone confirms it redeemed successfully. Codes that are rumored but not yet confirmed stay marked unconfirmed, and expired portal codes are removed from the top of the list. Portal ciphers are time-boxed, so the same code rarely works across multiple days.",
          ],
          bullets: [
            "Redeem portal codes at portals.fortnite.com, in a browser, while signed into your Epic account.",
            "If a code does not work, check the date — ciphers are usually single-day.",
          ],
          sourceIds: ["fi-net"],
        },
      ],
    },
    {
      slug: "map",
      title: "Fortnite Infinite Map, Locations and POIs",
      shortTitle: "Map and POIs",
      description:
        "The Fortnite Infinite continent: the Giant Wall to the north and the POIs, from Barrier Bay and Brite Landing to the Crimson Woods and River Valley.",
      category: "Map",
      status: "published",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["codes", "skins", "weapons"],
      cover: cover("fortnite-infinite-map-cover.webp", "Fortnite Infinite map key art of the Giant Wall and Barrier Bay"),
      sections: [
        {
          id: "continent",
          title: "A continent, not an island",
          paragraphs: [
            "The first thing that sets the new map apart is its shape: instead of a circular island, Fortnite Infinite is a non-island continent walled off to the north by a colossal structure fans call the Giant Wall. Teased biomes include snowy peaks, autumn ridges and a turquoise coastal harbor, with a “Zero Point Sliver” descending near the wall as a link back to Chapter 7.",
            "The location names below come from key art and leak coverage, so treat them as fan-reported until Epic confirms them in-game.",
          ],
          sourceIds: ["fi-net", "fi-org"],
        },
        {
          id: "pois",
          title: "Locations and POIs",
          table: {
            headers: ["Name", "Biome / area", "What it offers"],
            rows: [
              ["Barrier Bay", "North Wall — Snow Peaks", "The fan-slogan “For the Wall! For Barrier Bay!” points here; harbor and northern-wall vantage."],
              ["Brite Landing", "Teased landing", "Named in the reveal coverage; exact layout unconfirmed."],
              ["Crimson Woods", "Red Forest biome", "Dense red-forest terrain reported from key art."],
              ["River Valley", "Winding Rivers and Foothills", "Open river-and-hills terrain between biomes."],
              ["Turquoise Coast", "Southern Shoreline and Bays", "The turquoise coastal harbor along the southern shore."],
            ],
          },
          sourceIds: ["fi-net", "fi-org"],
        },
      ],
    },
    {
      slug: "skins",
      title: "Fortnite Infinite Skins and Battle Pass",
      shortTitle: "Skins and Battle Pass",
      description:
        "The new Fortnite Infinite cosmetics, from the Armored Brite Bomber and Armored Peely to the Season 1 Battle Pass, with what is confirmed versus leaked.",
      category: "Cosmetics",
      status: "published",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["map", "weapons", "update"],
      cover: cover("fortnite-infinite-skins-cover.webp", "Fortnite Infinite cosmetics key art at the Winterfest lodge"),
      sections: [
        {
          id: "new-skins",
          title: "New outfits",
          paragraphs: [
            "Leak coverage points to an “Armored Brite Bomber” — a hooded outfit in dark tactical gear with metallic blue and violet armor and a glowing sword — alongside “Armored Peely,” which appears in the reveal art. Both are fan-reported and not yet confirmed in the client.",
          ],
          bullets: [
            "Armored Brite Bomber — dark tactical hood, metallic blue and violet armor, glowing sword (leaked).",
            "Armored Peely — shown in the reveal art (leaked).",
            "Full Battle Pass tier list and prices beyond the V-Buck cost are not published yet.",
          ],
          sourceIds: ["fi-net"],
        },
        {
          id: "battle-pass",
          title: "Battle Pass",
          paragraphs: [
            "The Season 1 Battle Pass is reported at the standard 1,000 V-Bucks. Its full free and premium tier list had not been released at the time of writing, so we will update this page as Epic reveals the tiers rather than guessing at them.",
          ],
          sourceIds: ["fi-net"],
        },
      ],
    },
    {
      slug: "weapons",
      title: "Fortnite Infinite New Weapons",
      shortTitle: "Weapons",
      description:
        "The new Fortnite Infinite weapons and gear. Epic has not yet published a detailed list, so this page tracks the arsenal as it is revealed.",
      category: "Weapons",
      status: "published",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["map", "skins", "update"],
      cover: cover("fortnite-infinite-weapons-cover.webp", "Fortnite Infinite action key art"),
      sections: [
        {
          id: "current-status",
          title: "Where the weapons stand",
          paragraphs: [
            "As of December 2, 2026, Epic has not published a specific Fortnite Infinite weapon list, damage values or loot-pool breakdown. Fan trackers note that chests across the new map yield shield and weapon upgrades, but no named weapons are confirmed.",
            "We will fill this page with the confirmed arsenal — new guns, gear and any changed loot rules — as Epic reveals them at or after the December 5 launch. Until then, there is nothing reliable to list, so we would rather leave this honest than publish guesses.",
          ],
          table: {
            headers: ["Weapon", "Type", "Status"],
            rows: [
              ["—", "—", "Awaiting official reveal"],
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
        "The Fortnite Infinite launch-day timeline, patch build, downtime and download guidance, plus the reported Winterfest plan.",
      category: "Update",
      status: "published",
      publishedAt: updatedAt,
      updatedAt,
      relatedSlugs: ["codes", "weapons"],
      cover: cover("fortnite-infinite-update-cover.webp", "Fortnite Infinite download and system requirements art"),
      sections: [
        {
          id: "launch-timeline",
          title: "Launch-day timeline",
          paragraphs: [
            "On December 5, 2026, the Chapter 7 finale event Out of Time kicks off the era. The event playlist opens 40 minutes early at 1:20 PM ET / 10:20 AM PT / 6:20 PM UTC; the Out of Time event starts at 2:00 PM ET / 11:00 AM PT / 7:00 PM UTC. Server downtime begins immediately after the event, and the exact duration was unannounced at the time of writing.",
          ],
          table: {
            headers: ["Time (ET)", "Time (UTC)", "What happens"],
            rows: [
              ["1:20 PM ET", "6:20 PM UTC", "Event playlist opens (40 minutes early)"],
              ["2:00 PM ET", "7:00 PM UTC", "Out of Time Chapter 7 finale event begins"],
              ["After 2:00 PM ET", "After 7:00 PM UTC", "Downtime while Fortnite Infinite installs (length unannounced)"],
            ],
          },
          sourceIds: ["fortnite-news", "fi-net", "fi-org"],
        },
        {
          id: "patch-download",
          title: "Patch and download",
          paragraphs: [
            "The era installs in-client (reported as build v44.00) — there is no separate app or store page. Epic had not announced hardware cutoffs for PS4, Xbox One, Switch or Performance Mode PCs, but fan trackers recommend keeping 25–45 GB of free space for the update.",
          ],
          sourceIds: ["fi-net"],
        },
        {
          id: "winterfest",
          title: "Winterfest plan (leaked)",
          paragraphs: [
            "Leak coverage points to a Fortnite Winterfest running December 17, 2026 through January 7, 2027, with two free outfits, two pickaxes, two back blings, one contrail, one emoji and three sprays. This is fan-reported and unconfirmed.",
          ],
          bullets: [
            "Winterfest window: December 17, 2026 – January 7, 2027 (leaked, unconfirmed).",
            "Reported free items: 2 outfits, 2 pickaxes, 2 back blings, 1 contrail, 1 emoji, 3 sprays.",
          ],
          sourceIds: ["fi-net"],
        },
      ],
    },
  ],
};
