#!/usr/bin/env python3
"""Import the first-party Middle Word game into the PlayBloo Supabase DB.

Writes:
  games            — one row (slug=middle-word, iframe_url=cdn package)
  game_categories  — puzzle, casual
  game_updates     — one "Added to PlayBloo" row

Also uploads the generated cover to the public `game-media` Storage bucket
(covers/<date>/middle-word.webp) unless --skip-cover.

Usage:
  python3 scripts/import-middle-word.py [--dry-run] [--skip-cover] [--env /path/.env.local]

Notes learned from itch-game-import (still true):
  * supabase.co traffic goes DIRECT (no system proxy).
  * .env.local in the PlayBloo repo IS the production database.
"""

import datetime
import json
import pathlib
import sys
import urllib.error
import urllib.request

PLAYBLOO_URL = "https://playbloo.net/game/middle-word"
IFRAME_URL = "https://cdn.playbloo.net/games/middle-word/index.html"
TITLE = "Middle Word"
META_TITLE = "Middle Word: Daily Alphabetical Word Puzzle"  # 43 + 11 suffix = 54 <= 60
META_DESCRIPTION = (
    "Two dictionary words bracket a secret word. Guess it in 10 tries with "
    "distance clues — daily board, unlimited mode and a built-in solver. Free on PlayBloo."
)
SHORT_DESCRIPTION = "Guess the secret word hiding between two dictionary words."
DESCRIPTION = (
    "Middle Word is a daily alphabetical word puzzle about dictionary order. Two words "
    "surround a secret answer in strict A-to-Z order, and every guess reports which "
    "direction to search next and exactly how many dictionary entries separate you from "
    "the target. It is a binary-search hunt you play with vocabulary instead of colors: "
    "misses are still clues, because every accepted guess becomes the new boundary on its "
    "side.\n\n"
    "The board resets at 00:00 UTC and is the same for every visitor that day. Beyond the "
    "daily round, the toolbar hides a full practice gym: unlimited rounds in three "
    "difficulty spans (Easy 8-28 words, Standard 40-110, Hard 150-400), a 10-tries or "
    "no-limit mode, a midpoint hint, and a built-in solver that computes the remaining "
    "bracket and the minimax-optimal next word. Streaks, averages and a 14-day record "
    "stay in your browser — no account, nothing uploaded.\n\n"
    "The word list is compiled by PlayBloo from public word-frequency sources, and the "
    "game plays free on desktop and mobile."
)
HOW_TO_PLAY = (
    "Two dictionary words bracket a secret answer. Every guess must be a real English "
    "word that sorts strictly between your current bounds.\n"
    "1. Look at the two boundary words — the answer sorts alphabetically between them.\n"
    "2. Type any common English word inside the bracket and press Enter.\n"
    "3. Each accepted guess reports which direction to search and how many dictionary "
    "words separate it from the answer; your word then becomes the new bound on that side.\n"
    "4. Words outside the bracket or outside the word list never cost a guess. "
    "Inflections count as their base form (cats → cat).\n"
    "5. Find the exact word within 10 guesses — or switch to No limit in the toolbar.\n"
    "Open the Solver panel any time for the best split of your current bracket."
)
CONTROLS = (
    "Keyboard: type a word, press Enter. Mobile: tap the field and use the on-screen "
    "keyboard. All progress is saved in your browser."
)
TIPS = (
    "Split the remaining bracket near its dictionary midpoint — with exact distance "
    "feedback, the best play is always the word closest to the middle index of your "
    "bounds. Letters like C, P and S hold far more words than J, Q or Z, so trust word "
    "counts over letter intuition. Words outside the bracket cost nothing, so "
    "experiment freely."
)
FEATURES = (
    "Daily board with 00:00 UTC reset · Unlimited practice · Easy / Standard / Hard · "
    "10 tries or no limit · Minimax solver panel · Midpoint hints · Guess history · "
    "Local streak stats · Emoji share cards"
)
UPDATE_SUMMARY = (
    "PlayBloo's original daily alphabetical word puzzle: guess the word hiding between "
    "two others. Ships with unlimited practice, three difficulties and a built-in solver."
)
CATEGORIES = ["puzzle", "casual"]
COVER_DATE = "2026-11-28"

# Sanity: SEO length rules from AGENTS.md (rendered title keeps " | PlayBloo").
assert len(META_TITLE) + len(" | PlayBloo") <= 60, len(META_TITLE)
assert len(META_DESCRIPTION) <= 160, len(META_DESCRIPTION)


def find_env(cli_path):
    candidates = [pathlib.Path(cli_path)] if cli_path else []
    candidates.append(pathlib.Path.cwd() / ".env.local")
    for c in candidates:
        if c.exists():
            return c
    sys.exit("env file not found — pass --env /path/to/PlayBloo/.env.local")


def load_env(path):
    env = {}
    for line in open(path, encoding="utf-8"):
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.strip().split("=", 1)
            env[k] = v.strip().strip('"')
    return env["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/"), env["SUPABASE_SERVICE_ROLE_KEY"]


def make_opener():
    # Direct connection ON PURPOSE — supabase.co via local proxy fails randomly.
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def rest(opener, base, key, path, body=None, method=None, prefer=None, raw=False):
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if prefer:
        headers["Prefer"] = prefer
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(base + path, headers=headers, method=method or ("POST" if body is not None else "GET"), data=data)
    try:
        payload = opener.open(req, timeout=60).read()
        if raw:
            return payload
        return json.loads(payload) if payload else None
    except urllib.error.HTTPError as e:
        sys.exit(f"REST {method or 'GET'} {path} failed: {e.code} {e.read().decode()[:400]}")


def upload_cover(opener, base, key, file_path):
    storage_path = f"covers/{COVER_DATE}/middle-word.webp"
    body = file_path.read_bytes()
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "image/webp",
               "x-upsert": "true"}
    req = urllib.request.Request(f"{base}/storage/v1/object/game-media/{storage_path}",
                                 headers=headers, data=body, method="POST")
    try:
        opener.open(req, timeout=60).read()
    except urllib.error.HTTPError as e:
        sys.exit(f"cover upload failed: {e.code} {e.read().decode()[:300]}")
    return f"{base}/storage/v1/object/public/game-media/{storage_path}"


def main():
    args = sys.argv[1:]
    dry = "--dry-run" in args
    skip_cover = "--skip-cover" in args
    env_path = find_env(args[args.index("--env") + 1] if "--env" in args else None)
    base, key = load_env(env_path)
    opener = make_opener()
    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")

    cover_path = pathlib.Path.cwd() / "public/images/games/middle-word-cover.webp"
    thumbnail_url = "" if skip_cover or not cover_path.exists() else upload_cover(opener, base, key, cover_path)

    row = {
        "slug": "middle-word",
        "title": TITLE,
        "thumbnail_url": thumbnail_url,
        "cover_url": "",
        "iframe_url": IFRAME_URL,
        "external_url": None,
        "short_description": SHORT_DESCRIPTION,
        "description": DESCRIPTION,
        "how_to_play": HOW_TO_PLAY,
        "controls": CONTROLS,
        "tips": TIPS,
        "features": FEATURES,
        "meta_title": META_TITLE,
        "meta_description": META_DESCRIPTION,
        "developer": "PlayBloo",
        "publisher": "PlayBloo",
        "engine": "HTML5",
        "graphics": "2D",
        "multiplayer": "single-player",
        "monetization": "free",
        "development_status": "released",
        "platforms": ["browser"],
        "release_date": COVER_DATE,
        "source_type": "self-hosted",
        "source_url": PLAYBLOO_URL,
        "original_game_url": None,
        "is_published": True,
        "is_featured": False,
        "is_trending": False,
        "content_verified": True,
        "last_verified_at": now,
    }

    cats = {c["slug"]: c["id"] for c in rest(opener, base, key, "/rest/v1/categories?select=id,slug")}
    missing = [c for c in CATEGORIES if c not in cats]
    if missing:
        sys.exit(f"unknown category slugs: {missing}")
    cat_links = [{"slug": "middle-word", "category_id": cats[c]} for c in CATEGORIES]

    update = {
        "slug": "middle-word",
        "title": "Added to PlayBloo",
        "summary": UPDATE_SUMMARY,
        "published_at": now,
        "source_url": PLAYBLOO_URL,
    }

    print(json.dumps({"row": {k: v for k, v in row.items() if k != "description"},
                      "meta_title_len": len(META_TITLE) + 11,
                      "meta_desc_len": len(META_DESCRIPTION)}, ensure_ascii=False, indent=1)[:2000])

    if dry:
        print("DRY RUN — nothing written.")
        return

    # Dedupe: refuse to double-insert.
    existing = rest(opener, base, key, "/rest/v1/games?slug=eq.middle-word&select=id,slug")
    if existing:
        sys.exit(f"game middle-word already exists (id={existing[0]['id']}) — nothing inserted")

    inserted = rest(opener, base, key, "/rest/v1/games?select=id,slug", [row], prefer="return=representation")
    game_id = inserted[0]["id"]
    print(f"inserted games row id={game_id}")

    for link in cat_links:
        link["game_id"] = game_id
        del link["slug"]
    rest(opener, base, key, "/rest/v1/game_categories?select=game_id,category_id", cat_links, prefer="return=representation")
    print(f"linked {len(cat_links)} categories: {CATEGORIES}")

    update["game_id"] = game_id
    del update["slug"]
    rest(opener, base, key, "/rest/v1/game_updates?select=id,game_id", [update], prefer="return=representation")
    print("inserted 'Added to PlayBloo' update row")
    print("DONE — verify /game/middle-word and the sitemap.")


if __name__ == "__main__":
    main()
