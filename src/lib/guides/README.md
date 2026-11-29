# Guides content

Since 2026-11-28 guides live in Supabase (`guide_topics` / `guide_articles`,
migration 00014) and are edited in the admin panel at `/admin/guides` — new
topics and articles publish without a deployment. The pages render on demand
(ISR, 21600s fallback TTL) and every admin write revalidates the affected
routes, the search index and `/sitemap.xml` immediately. The `*.ts` content
files below were the pre-admin source of truth: they are retired (kept in git
history) and `scripts/migrate-guides-to-db.mjs` imported them verbatim,
including the SEO dates.

## Adding or editing a topic / article

1. Open `/admin/guides` → **New guide** (or pick an existing topic to edit).
2. Topic fields: unique kebab-case `slug`, `name`, `officialName`, SEO title
   (≤49 chars — the rendered `<title>` appends " | PlayBloo" and must stay ≤60),
   meta description (≤160), status, kind, release facts, publisher, platforms,
   cover, optional trailer and sources. `quickAnswers` and `sources` are JSON
   blocks; the server validates every payload and answers with precise errors.
3. Articles live under their topic's page: **New article** sets slug (unique
   per topic), title, shortTitle, category, status, dates, optional own cover
   and related slugs. Sections are edited as structured cards (paragraphs,
   bullets, tables, images, links, interactive flags) with a per-section raw
   JSON escape hatch. Section IDs must be unique within each article and
   `sourceIds` must resolve to the topic's source list.
4. Publishing states (unchanged semantics): topic `draft` = no public pages;
   article `draft` = no route; article `preview` = reachable, `noindex`,
   excluded from listings and sitemap; `published` = everything on. Do not
   publish empty placeholder pages to reserve search positions.
5. SEO dates are editorial: keep `publishedAt` stable, bump `updatedAt` only
   for meaningful content changes, `verifiedAt` records source checking. The
   sitemap `<lastmod>` derives from them and must never drift mechanically.

## Images: R2 CDN only

Guide images are served from `https://cdn.playbloo.net/guides/...` (R2 bucket
`cdn-assets`, `guides/` prefix, mirrored from the retired
`public/images/guides/` folder by `scripts/migrate-guides-images-to-r2.mjs`).
The DB stores CDN URLs for all migrated content (`scripts/
migrate-guides-image-urls-to-cdn.mjs` flipped the 97 legacy paths).

For new artwork:

1. Pre-compress to WebP at the established 1600px-wide cover spec (no image
   optimizer runs on this site).
2. Upload to the bucket: `node scripts/migrate-guides-images-to-r2.mjs` after
   dropping the file into `public/images/guides/`, or upload directly with
   Wrangler to `cdn-assets/guides/<name>.webp`.
3. Paste the `https://cdn.playbloo.net/guides/<name>.webp` URL as the cover
   src in the admin panel. Do not reference `/images/guides/...` in new
   content — it still renders (render-time rewrite) only while the local file
   is mirrored, and local paths are deprecated.
4. Regenerate search thumbnails with `npm run guide:thumbs` (reads covers from
   the DB, resizes to 88x64 and uploads to `guides/thumbs/`). Covers without a
   thumb fall back to an icon in search suggestions.
5. Article covers are shared by the article header, every card surface, OG /
   Twitter and Article JSON-LD; missing article covers fall back to the topic
   cover. A missing R2 object has no onError fallback — broken URL means a
   broken image, so spot-check with a cache-buster query.

## Facts, schema and verification

Maintain shared release date/platform facts on the topic (`releaseFacts: true`
sections display them). Metadata and JSON-LD use the same data as the visible
page; guides use Article schema with a VideoGame subject and no price Offer.
Sitemap excludes drafts and previews.

`node scripts/verify-guides.mjs <local-url> [previous-sitemap.xml]` derives its
route list from the guides tables (admin-published content is covered
automatically) and pins editorial facts per topic — when you change facts in
the admin panel, re-check the corresponding assertions in that script.

## Historical editorial records

The batch records below document the pre-admin era (2026-09 → 2026-11): how
each migrated topic was sourced, which artwork was inspected and what was
verified. They remain the provenance trail for the content now stored in the
database.

## SPLOOB (October 2, 2026)

`sploob` covers the HTML5 game released by Mors and Catonator on September 28,
2026. The hub and `how-to-play` article link to the official itch.io game;
no playable iframe or Supabase game entry is added. Row-clearing advice is based
on the official objective, not a hands-on high-score test. Exact key bindings,
controller behavior and phone touch support remain untested. Do not present
the developer screenshots as original PlayBloo captures.

The cover and in-body screenshot were inspected before conversion to WebP.
Their original asset URLs are retained in `sploob.ts`. The cover uses `contain`
to keep the beaker and score display visible in compact cards.

## Standalone introductions

Standalone topics without published articles appear directly in Latest Updates.
Their cards link to the topic; topics with articles keep showing article updates.

## October 2 visual novel Demos

Remember is Laucifer's creepypasta visual novel, not another same-name game.
Its official Demo covers the prologue, Chapter 1 and half of Chapter 2. The
September 27 date is the itch.io Demo publication date, not a full-game launch.

Next Station: The Moon's September 30 release is a Demo. January 2027 is the
studio's announced full-release target; no exact day is established.
Bite Your Tongue's October 1 release is also a Demo. Its 13 endings and expanded
word count are full-game plans, not current Demo content.

All three pages retain official product/source artwork URLs in their topic data.
Remember uses a still from the developer's animated cover; the other two use
official static covers. No embedded game, hands-on walkthrough or unverified
mobile input promise is added. `releaseKind: "demo"` labels the visible facts
as Demo dates and keeps the full game's development status explicit.

## Hellraiser: Revival (October 11, 2026)

`hellraiser-revival` covers Saber Interactive's single-player first-person action
horror survival game, launched October 8, 2026 on Steam (Windows), PlayStation 5,
Xbox Series X|S and Nintendo Switch 2. It was not added to the Supabase games
module; there is no playable iframe, review score claim or hands-on session.
PlayBloo has not played the game.

Verified facts come from the official game site and its store links (Steam app
1551980, PlayStation concept 10012313, Xbox 9nswrgzbq2mc), the Steam appdetails
API for date/price/specs ($39.99, 80 GB, Windows-only), the official Demo page
(app 5184670, September 17, 2026) and the Deluxe Content DLC page (app 4664770,
$14.99, item list quoted from the store). The Switch 2 release rests on two
official sources: Nintendo of America's launch trailer upload and
Nintendo Everything's same-day coverage; the eShop listing was not checked
directly.

The launch trailer embed (`JCeq-T1Q4FM`) is Nintendo of America's official
upload, verified via oEmbed; it is labeled as such in the sources. If a
Saber-channel trailer URL is confirmed later, swapping the ID is enough.

Gameplay advice (suffering economy, armor targeting, healing loop, stealth
caveat, Chatterer avoidance, late-game crashes) is summarized and quoted from
GamingTrend's October 8, 2026 PC review (85/100) and attributed to it in-text.
It is one reviewer's experience, not a PlayBloo test; difficulty options and
exact control bindings remain unverified and are not described.

The cover and two in-body images are official Steam store screenshots,
inspected before conversion to WebP; their original asset URLs are retained in
`hellraiser-revival.ts`. The combat screenshot shows gore; it is official
marketing material for an adults-rated horror game and illustrates the armor
advice directly.

## Vox Seas Wiki (November 16, 2026)

`vox-seas` uses the standard Guides topic and article routes with `kind: "wiki"`.
Its four published articles are `codes`, `fruits`, `tier-list` and `beginner-guide`;
do not add Map, Bosses, Trello or other placeholder routes without verified content.
The fruit and tier tables are reusable client components fed by local JSON snapshots,
not a database or live-stock service. Wiki cards display article categories while
retaining the shared breadcrumbs, related links, metadata and sitemap generation.

The canonical experience is Roblox place 104067066727140, universe 7174773198,
created by the Vox Seas! group with 20-player servers. Its January 31, 2025 universe
creation date is not presented as the November 2026 relaunch date. PlayBloo has not
played the game and has not verified an active code, complete redemption result,
live dealer stock, exact fruit prices, Boss statistics or mastery thresholds.
Do not publish guessed code strings or turn community commentary into official data.

The 14-fruit roster and rarities are cross-checked against BloxInformer's community
reference and Roblofix's November 15 videos. Fruit uses, acquisition rules and S–D
placements are explicitly attributed community reporting. The five WebP covers were
visually inspected before publication; source URLs and credits remain in `vox-seas.ts`.
All five URLs use November 16 as their actual PlayBloo first-publication date.

## Checks

Run `npm run lint` and `npm run build`. Against a local running server, run
`node scripts/verify-guides.mjs http://localhost:3000` to check route boundaries,
metadata, sitemap, internal links and navigation. Also inspect a hub and article
at desktop/mobile widths and test the trailer control.

## Modern Warfare 4 (October 18, 2026)

`modern-warfare-4` consolidates the MW4 / COD MW4 game-name variants. The
`release-date` article serves the release-date and “when does MW4 come out”
queries; `campaign-early-access` answers eligibility and the 16-mission count.
The hub summarizes announced gameplay. Do not create separate pages for each
spelling of the same release-date intent, or a placeholder full mission list.
“Call of Duty” is too broad to establish MW4 intent; “IGN” is a publisher-navigation
query rather than a PlayBloo guide topic. The supplied rising queries are an
editorial lead, without verified country, period, volume or traffic estimates.

Sources were checked October 18. The full release remains upcoming on October 23,
while campaign early access is live from October 16. Both Standard Digital and
Vault preorders qualify; DMZ has a separate October 20 opening. The October 15
standalone-release announcement supersedes assumptions about Game Pass: separate
purchase at launch, subscription inclusion announced for Holiday 2027. PC midnight
local-time wording is scoped to the PC announcement, not a verified universal
store-by-store unlock table. Exact campaign unlock hours and a full ordered mission
list are not established here. PlayBloo has not played MW4.

The official reveal cover was inspected before resizing to 1600 × 901 WebP;
`cover.sourceUrl` retains the original asset. `contain` preserves the logo across
card crops. No trailer, browser-game entry or Supabase mutation is added. The original
three pages were published October 18, independently of the October 23 game release.
Existing game timestamps stay unchanged.

### DMZ and FOB expansion (October 21, 2026)

`modern-warfare-4-dmz.ts` adds `dmz` for the extraction-mode overview and
`dmz-fob` for the facilities reference. Both use the existing article route and
link to each other; access details point to the existing release-date article.
Do not create a duplicate game entity or a separate DMZ release-date page.

The October 5 Hajin and October 9 FOB publisher guides take precedence over
the June systems overview. The October 19 Expel guide cross-checks crafting
and facilities. October 20 is the announced early-access opening, not evidence
of current server health. Advice about first runs and upgrades is explicitly
editorial; no live playthrough, maximum storage capacity or fastest route is claimed.
The official DMZ skyline and FOB overview assets were inspected and compressed
to 1600 × 900 WebP; original URLs and credits remain in each article cover.

The hub keeps its original publication date and receives a substantive-update
date. The two new articles have their own publication dates. Existing release-date
and campaign articles remain unchanged. Run verify-guides with a pre-change
sitemap as its third argument to verify all other game/guide timestamps.
`llms.txt` describes both new routes. Publication in this data requires deployment
before it becomes available on the live site.

## Castlevania: Belmont's Curse and Enshrouded (October 18, 2026)

Both games' publishers confirm October 15 full releases. The six published URLs
use October 18 as the PlayBloo publication date; it is independent of each game's
release date. The supplied trend screenshots are research leads, without verified
search volume or a traffic forecast. Routes retain the nested topic/article form.

`castlevania-belmonts-curse` includes `getting-started` and `launch-fixes`.
The first-boss and Arcana material draws on Konami, PlayStation's firsthand
preview, the developer interview and a limited part of KeenGamer's launch route.
The preview's version is identified; this is not a PlayBloo playthrough. The
troubleshooting page follows Konami's October 14 known-issues notice. Complete
walkthrough, map and true-ending pages are not published without further checks.

`enshrouded` includes `beginners-guide` and `skill-tree`, based on the launch FAQ,
1.0 changelog, combat announcement and support documentation. Early Access tips
are used for basic systems with their scope recorded; current changes take
precedence. Do not publish old node allocations, best-build rankings or precise
resource coordinates as 1.0-tested data. Individual skill resets were introduced
in Pact of the Flame; the current game displays the cost to confirm.

Covers are an official Castlevania promotional still from PlayStation Blog and
Enshrouded's official 1.0 press-kit key art. Both originals were visually inspected
and compressed to 1600 × 900 WebP; `cover.sourceUrl` preserves their source URLs.
No playable catalog entry or Supabase mutation is involved. The existing sitemap
generator picks up all six URLs; existing topic and game timestamps are retained.
Pass a pre-change XML snapshot as the optional third argument to
`verify-guides.mjs` to check timestamp preservation as well as the route checks.

## September 15 topics

World of Warcraft Forever and Marvel’s Wolverine use official promotional artwork
from their publisher product pages. Source records remain in the content data for
editorial maintenance; the public pages omit source links and image credit overlays.
Trailers are optional; do not add an embed without a verified official video.
The Forever beta article distinguishes launch subscription access from beta pack
eligibility. Wolverine coverage does not assert unverified file sizes, frame-rate
targets, completion times or trophy requirements. Keep these in the hub until
substantive, verified standalone coverage is ready.

Official cover assets:

- Forever: https://blz-contentstack-images.akamaized.net/v3/assets/blt9c12f249ac15c7ec/blt766f7698aedb7b7f/6a9bc5882437ed5612d4878f/Open_Graph_-_Camelot.jpg
- Wolverine: https://gmedia.playstation.com/is/image/SIEPDC/marvels-wolverine-hero-desktop-01-en-30sep25?wid=1600&fmt=jpg

## SHAPE web Demo (September 23, 2026)

`shape-walkthrough` covers the browser Demo only. Do not apply its route to the
complete SHAPE game included with TRACE Definitive Edition. September 13 is the
web Demo publication date, not TRACE Definitive Edition's release date.
Colorbomb's official reply confirms the underwater red-block puzzle is full-game
content and cannot be solved in the Demo. Platform promises for the complete game
must be checked separately from browser support.

Official Demo cover asset (reviewed before use):
https://img.itch.zone/aW1nLzI5OTUyMzQ5LnBuZw==/original/w1b49k.png

Puzzle sections support a location image, a visible gentle hint, and native
`details` disclosures for the stronger hint and full solution. Keep solution
screenshots out of the visible location image. Preserve native keyboard access.

Hands-on notes (September 20; resumed September 22): web v17 starts in the metal
room numbered 12. Shopping-list words OXIDE / BOXES / XENON / EPOXY / XYLOL map
O and X positions directly onto the five-by-five wall panel. Other letters remain
blank. Solving it releases the blue key from the slot beneath the panel.
Inventory items follow the pointer after selection; move the pointer out of the
drawer and let it close before clicking the target. Browser screenshots should
use distinct filenames and be saved only after the relevant scene has settled.

The September 23 puzzle-order check used the full browser-Demo playthrough from
EscapeGamesWalkthrough, linked by EscapeGames24:
https://www.youtube.com/watch?v=FC-H18PKE2w
The eight location images are compressed frames from that playthrough, not captures
from the separate Steam game. Keep this provenance with the content if replacing
images. The own browser session verified the shopping-list answer; later steps were
checked against video frames and EscapeGames24 player notes. The four-pad color
interaction is deliberately described by its observable behavior rather than a
fixed color code, since the footage does not establish a single stable sequence.

## Enshrouded starter build (October 21, 2026)

`enshrouded-early-game-build.ts` adds a 35-point solo melee route to the existing
Enshrouded topic. The inline planner uses total points or level plus earned
exploration points and leaves unaffordable ranks or points above 35 unallocated.
The exact costs and connected path are checked against a pinned community 1.0
export; the suggested purchase order has not been playtested. See
`docs/enshrouded-build.md` for provenance, scope and revalidation commands.
The new article has its own inspected official WebP cover. `llms.txt` and route
checks include it; the hub update changes only that topic's sitemap timestamp,
while existing sibling articles and playable game timestamps stay unchanged.

## Phantom Blade Zero (October 28, 2026)

`phantom-blade-zero` covers S-GAME's single-player wuxia action RPG on PS5 and PC.
It is not added to the Supabase catalog; there is no playable iframe, and the pages
state that PlayBloo has not played the game. Three launch articles ship with the hub:

- `release-time` answers the regional unlock question. S-GAME unlocks the game at one
  moment: October 28, 7:00 PM PDT, which is October 29, 10:00 AM Beijing. The date
  difference between storefronts is time zones, not a staggered release.
- `pc-requirements` carries the Steam spec table and explains the official request for
  300 GB of free space for a 145 GB preload, including what to do when the drive or the
  unpack fails.
- `difficulty-modes` maps Wayfarer, Gamechanger, Hellwalker and Sixty-Six Days using
  IGN China's preview and the producer's comments on AI-driven difficulty.

Verified facts: the October 26 Steam announcement (preload time, 300 GB, SSD, driver
advice, launch time), the Steam appdetails API (release date, specs, editions, quoted
review scores), PlayStation Blog (platforms, preorder items, Donnie Yen) and Metacritic
(Metascore 88 from 43 reviews, PS5 87, PC 88, checked October 28). PS5 download size,
driver build 621.01 and the 2027 disc editions come from Chinese coverage of S-GAME's
notice and final trailer; they are attributed in-text rather than presented as direct
quotes.

Do not publish boss, weapon or beginner guides before the retail build has been checked.
The earlier preview claim that Hellwalker only unlocks in New Game+ is flagged as
unconfirmed rather than repeated as fact.

Covers are the official Steam key art and three distinct store screenshots, inspected
before conversion to 1600 × 900 WebP; `sourceUrl` keeps the original asset URLs. No
trailer embed is added. `llms.txt`, the sitemap generator and `verify-guides.mjs`
include all four routes; existing guide and game timestamps are unchanged.

## WikiGacha (October 31, 2026)

`wikigacha` covers the browser game Wikipedia Gacha by Harusugi (wikigacha.com), released
February 24, 2026. It is not added to the Supabase catalog; there is no playable iframe, and
the pages state the service is unofficial and not affiliated with Wikipedia. PlayBloo is not
affiliated with it either.

Facts were verified hands-on October 31, 2026 against the live English UI: the in-game Rule
Book (seven rarity ranks with exact Q-Score thresholds, WikiRank as the quality source, ATK/DEF
formulas with 15,000 caps, the February 2026 data snapshot), the pack screen (10-pack cap,
one-per-minute refill, "pulls until Gold Pack"), the daily missions list (+2 packs each, and the
counter reading 11/10 after one mission proves mission packs exceed the cap), the Battle menu
(Daily Raid Battle up to 50 cards with HP carry-over, Single Random, 5-card Team Battle, Story
Expedition) and the hundred-million-pack campaign dialog. Launch history, the LLM-authored
flavor text and reception come from the English Wikipedia article on the game, cross-checked
with GamesRadar+ and Destructoid; those two articles are retained as sources.

Deliberate omissions: no pull percentages exist (the guide states "No drop rates are published");
campaign bonuses (Rainbow/Black packs) are labeled event content that can end; the article routes
`best-cards` and `drop-rates` are intentionally absent — both intents are served inside the
rarity article, and verify-guides asserts their 404s.

All four covers are screenshots taken by PlayBloo on October 31, 2026 (three of wikigacha.com's
own UI in English, one of thewikigame.com for the alternatives article), converted to
1600 × 900 WebP; `cover.sourceUrl` keeps each page's URL and the hub credit notes Wikipedia's
CC BY-SA 4.0 card content. `wikigacha.webp` uses `contain` to keep all five pulled cards visible
in compact cards. `llms.txt` and verify-guides include the hub and three articles; the newest-
topic assertions in verify-guides and the homepage feature were updated to the new topic.
Meta titles and the hub description follow the AGENTS.md 60/160 rendered-length rule
(`content.title` + " | PlayBloo" must stay within 60; description within 160); verify-guides
asserts the rendered lengths for these pages.

## October 29, 2026 topics and launch update

`monster-hunter-outlanders` covers TiMi's free-to-play iOS/Android hunting game,
released October 29. The hub links `release-date`, `beginners-guide` and `weapons`.
Official site and Google Play sources establish the launch, seven-weapon roster,
Adventurer pairings, Buddies and four-player co-op. Control and weapon suggestions
are editorial starting advice, not a retail-build playtest, damage ranking or combo
list. Regional store availability and unlock times are not treated as universal.
The hub and three article covers are distinct inspected official assets, compressed
to 1600 × 900 WebP; original asset URLs remain in the topic data.

`steam-free-games-2026` is a standalone evergreen collection, not a VideoGame topic.
`kind: "collection"` keeps its Article schema from declaring a game subject, while
`heroFact` replaces the irrelevant release-date chip. Its current-update module
lists four October free-to-play releases checked through Steam store data. The
long-lived sections distinguish Free To Play, free-to-keep promotions, free weekends,
Demos and free DLC. Future edits must recheck store status, remove expired claims
and preserve this stable URL instead of creating monthly keyword duplicates.

`ocarina-of-time-remake/launch-checklist` adds Nintendo's October product details:
November 5 game launch, October 29 accessory dates, current US $69.99 physical
listing, one-player support, play modes, HDR/VRR and the still-unconfirmed download
size and unlock time. The hub and existing release-date article receive substantive
update timestamps; all other Ocarina articles retain their original dates. Its
independent official cover is a precompressed 1600 × 900 WebP.

## November 8, 2026 trend topics

Three pages shipped against the November 8 search-trend shortlist, in priority order. All three
follow the same sourcing discipline: official publisher material first, press coverage attributed
in text, no hands-on claims, and covers are distinct inspected official assets compressed to
1600 × 900 WebP with original URLs kept in the topic data.

`fortnite-pirate-token` (P0) covers the Treasure Hunters mini-season reward. The odds table, the
Treasure Hour schedule and the November 7 reveal story come from Vice and IGN's reporting of Epic's
Fortnite Status post; the season, island and end-event facts come from Epic's own announcement. The
expected-chests arithmetic converts Epic's published ratios only. PlayBloo has not pulled a token
and the hub says so; no calculator page was built (the math lives in the drop-rate article), and
"power hour" is answered as the informal name for Treasure Hours.

`gta-6` first covered pre-orders on November 8. The November 19 launch update keeps the hub and
`pre-order` URL and their original publication dates. Launch-day coverage is five published articles:
`pc-release-date` (the unannounced PC version and Steam status, the GTA V / RDR2 PC-port pattern and
the missing PC specs), `pre-order`, `platforms` (console support, Xbox One cloud play, Remote Play
and PS5 sharing), `reviews` and `story`. A drafted `release-time` unlock-schedule article was removed
before deployment: the game is out, the unlock-time keyword dies right after launch day, and its
still-useful content folded into the hub's out-now section and the shared download tool. Download
planning lives in `/tools/download-time-calculator` (a generic estimator with a GTA 6 preset and the
published speed table), embedded in the buying guide's storage section via the
`downloadCalculator` section flag. Tools routes stay outside the sitemap per the 2026-11-12
curation; the calculator is reached through internal links from the hub and the buying guide. The
US unlock facts that remain on the hub use the PlayStation and Xbox store timestamps. Xbox Cloud
Gaming has a separate launch time and device eligibility. The review scores are dated to the
November 19 check. All covers are official Rockstar gallery screenshots (the former release-time
cover was renamed for the PC article). The hub retains Rockstar's official Trailer 2
(`VQRLujxTm3c`).

`ocarina-of-time-remake/master-quest-dlc` (P0, same-day) adds the Master Quest rumor article to the
existing topic. Facts come from Nintendo Life's November 7 rumour piece (MrCheeze's Bluesky finds:
MQ-labeled data next to DodongoCavern; exefs strings HasMQ, IsMQModeExist, NewGameMQ, ReleaseMQ),
with Master Quest history carried by the topic's existing Iwata Asks and 3DS sources. The article
states plainly that the data could be cancelled work, that nothing is confirmed, and that Aonuma's
IGN answer (as quoted by Nintendo Life) is a non-answer. The hub gains a rumor section; the hub's
updatedAt moves to 2026-11-08 while every existing article keeps its own dates except the
related-link addition on `new-features`, which is navigation only and keeps its timestamps.
`llms.txt` and verify-guides cover all three.

## November 11, 2026 trend batch: Playrooms, Moon Sweepers, Unstable SMP FFA, Break Glass If Bored

Four pages shipped against the November 11 search-trend shortlist (a fifth keyword,
"shibuya roblox codes", was deliberately skipped: it is a cross-game rotating code-list
intent we cannot maintain honestly — codes expire within days, official sources are
per-game Discords, and established competitors already own the query).

`playrooms` (Steam app 5037510, Two Pixels UG, released November 4, 2026, $6.99 with a
20% discount at check, Overwhelmingly Positive 97% of 1,002) ships hub + `getting-started`
(difficulty modes Crazy/Normal/Hardcore read from the official screenshot), `demo` (the
store's Demo Available flag; community scope descriptions attributed to the fan-run
playrooms.xyz) and `achievements` (30 achievements from the appdetails API, highlighted
names quoted, unlock conditions explicitly undocumented).

`moon-sweepers` (Steam app 5335510, DragDrop Games, released October 23, 2026, €8.99,
Mostly Positive 78% of 4,341 English reviews) ships hub + `getting-started` (the
sweep-store-ship loop and editorial upgrade priorities, labeled as such) + `co-op`
(16-player online lobbies, online-only flags, undocumented hosting details stated as
undocumented). The keyword's spelling "sweep the moon" is carried via officialName.

`unstable-smp-ffa` (Roblox place 76870565041704, universe 10772281976, group
[IS] Insomnia Studios, created October 21, 2026, ~7.4M visits and 24K+ concurrent at check)
ships hub + `how-to-play` (join via the official page, copycat warning, modes: FFA, Duels,
Practice Dummy, Simulator with up-to-10 parties vs up-to-100 healing soldiers, three arenas
on a 15-minute rotation, 28 characters plus unlockable The Wraith) + `pvp-tips` (editorial,
labeled). The guide explicitly refuses scripts/exploits (Roblox ToS) and fake "server IPs"
(Roblox matchmaking has none); verify-guides asserts those routes stay 404. Series context
is attributed to the community-run Unstable Universe Fandom wiki.

`break-glass-if-bored` (Roblox place 139016063432102, universe 10772618968, group Nebula,
created October 23, 2026, ~976K visits at check) ships hub + `getting-started` (controls
and buy order credited to the fan wiki, not presented as PlayBloo testing) + `secrets`
(official rule: one hidden weapon per wing; community count of 26 attributed and marked as
moving with updates; Nebula group reward and Roblox Premium Force Push perk from the official
page). Individual secret locations are deliberately left to the wiki rather than copied
secondhand.

Roblox facts were pulled from the official games API (`games.roblox.com/v1/games`) and the
official game pages in the browser on November 11, 2026 — both experiences carry explicit
not-affiliated disclaimers that the guides repeat. Steam facts come from the store pages and
appdetails APIs (release state, prices, 30/33 achievements, screenshots). All covers are
official assets: Steam store screenshots at 1600 × 900 WebP and official Roblox game
thumbnails at their native 768 × 432; original asset URLs stay in each topic's
`cover.sourceUrl`. `llms.txt` gains four bullets ahead of the Shrek one; the homepage
guides-card cover and first-hub assertions in verify-guides moved to `playrooms`, now the
newest topic by publication date. All four topics insert at the front of the `topics`
array; no existing topic file is edited, so prior sitemap timestamps stay unchanged
(verify with a pre-change XML snapshot as the third argument). Publication requires
deployment before it is live.

## Niệm Phật Online (November 7, 2026)

`niem-phat-online` covers Vietnam's viral 3D temple browser game (niemphat.online), known
colloquially as the đi chùa online game. It is not added to the Supabase catalog; there is no
playable iframe. The hub's "Where to play it" section states outright that the multiplayer
service runs on the official site only (five servers with per-server subdomains, accounts,
queues) and that PlayBloo links out instead of hosting or framing it.

Facts were checked hands-on on the evening of November 7, 2026: PlayBloo created one throwaway
character on the suggested S1 server (Chùa Vô Lượng), joined the main hall, tried the practice
screens, opened the pilgrimage map and read the in-game Cách chơi help plus the site's
Điều khoản & Chính sách (updated November 2, 2026). Server online counts are labeled as a
single-evening snapshot. The exact launch date is not announced anywhere; `releaseDate` holds
an internal approximation that never renders (heroFact replaces the hub date chip and the topic
has no releaseFacts section). The Korean Sansa temple's 600,000-visit figure belongs to the
Korean original, not to this game — do not copy it over.

All four covers are PlayBloo screenshots taken November 7, 2026 (character creation, main hall
with the top announcement ticker cropped off, the chanting screen and the pilgrimage map),
converted to WebP; `cover.sourceUrl` keeps each page's URL. Player dharma names visible in the
shots are public in-game labels; the wish-lamp wall was deliberately not captured as it holds
user-written prayers. `llms.txt` gained bullets for this topic and the previously missing
Fight Karo topic. The homepage guides-card and first-hub assertions in verify-guides moved to
this topic, which is now the newest by publication date.

## Shrek 2 Remastered (November 11, 2026)

`shrek-2-remastered` covers Aspyr Media's remaster of the 2004 Luxoflux/Activision Shrek 2
game, released November 10, 2026 on PC (Steam), PS5, Xbox Series X|S, Switch and Switch 2.
It is not added to the Supabase catalog; there is no playable iframe, and the pages state
that PlayBloo has not played the game. Three published articles ship with the hub:

- `co-op` explains couch (shared/split screen), online and mixed play for up to four players,
  hero swapping, the Epic Online Services account requirement (Steam-account linking, third-party
  EULA) and the Remote Play Together / Family Sharing flags. Online co-op is attributed to press
  coverage as a first for this game, not asserted from a playthrough.
- `cheats` documents the officially confirmed wording only: the Steam description's "unlock
  cheats in Cheat Mode" line, Photo Mode's menu as shown in an official screenshot, and the
  Steam API's 45-achievement count with highlighted names. The cheat list and unlock conditions
  were not documented anywhere checked on November 11, 2026 — the article says so and asserts
  `cheat-codes` stays a 404 until they are. The 2004 game's pause-menu Scrap Book codes are
  kept as clearly labeled original-build context; no sequence is reprinted and legacy codes are
  explicitly unconfirmed for the remaster.
- `where-to-buy` carries the $29.99 price, the 10% Steam discount to $26.99 ending November 17,
  the store table, the Windows 11-only PC spec quirk, 15 GB install size, 12-language support
  and the day-one Steam review snapshot (Mixed, 47% of 325, November 11) marked as a live figure.

Verified sources: Steam store page and appdetails API (app 2523740: release state, price,
discount end, 45 achievements, category flags, system requirements, 12 languages, 1920×1080
screenshots), PlayStation Store and Nintendo eShop listing URLs, and announcement coverage
(Gematsu's October Microsoft Store leak, XboxAchievements, Polygon, Bleeding Cool). The
2004 original's structure (11 levels, four-character team, Hero Time, four-million-plus units)
comes from Wikipedia. No trailer embed is added: no official YouTube upload ID was verified.
Physical-release availability was not established and is flagged as check-your-region.

The hub cover is Steam's page background key art; the three article covers and three in-body
images are distinct official Steam screenshots, inspected before conversion to 1600 × 900 WebP.
Original asset URLs (base, without cache parameters):

- Hub key art: `.../store_item_assets/steam/apps/2523740/4e349ac74d4b443654bccfebf6b1e2665ccf559f/page_bg_raw.jpg`
- Co-op cover: `.../store_item_assets/steam/apps/2523740/b731e4625e47d8c441aae2f98f50a2b378107744/ss_...1920x1080.jpg`
- Cheats cover: `.../store_item_assets/steam/apps/2523740/611847cd2878d3ffb2efcffb9f896bfa84fcf595/ss_...1920x1080.jpg`
- Buy cover: `.../store_item_assets/steam/apps/2523740/d0d409245641e953ca7f8759b7c98830f98115ab/ss_...1920x1080.jpg`
- Co-op in-body: `.../store_item_assets/steam/apps/2523740/4726600b8a59d90c3444d50e89f0ae9f4bba7c08/ss_...1920x1080.jpg`
- Photo Mode in-body: `.../store_item_assets/steam/apps/2523740/d5a8c107e541d4a4ff25729c6e60c7829792b86e/ss_...1920x1080.jpg`
- Swamp in-body: `.../store_item_assets/steam/apps/2523740/60c65a1cc845e889e6c25cb0abbaaf542355fe47/ss_...1920x1080.jpg`

`llms.txt` gains a Shrek bullet ahead of the Fortnite one. The homepage guides-card cover and
first-hub assertions in verify-guides moved to this topic, now newest by publication date.
The topic inserts at the front of the `topics` array; no existing topic file is edited, so all
prior guide sitemap timestamps stay unchanged (verify with a pre-change XML snapshot as the
third argument). Publication requires deployment before it is live.
