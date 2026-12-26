#!/usr/bin/env python3
"""Download a Ren'Py 8.5 "progressive download" web build from itch into a local directory.

Usage: python3 -I renpy_progressive_download.py <dest_dir> <base_url> [--missing-only] [--referer <url>]

<base_url> is the itch HTML build root, e.g. https://html-classic.itch.zone/html/<id>.
In these builds game.zip only carries scripts, the GUI and 0-byte placeholders under
_placeholders/, while the real images and all audio are fetched on demand from
<base>/game/<path>. The remote images are read from the zip's placeholder entries and
the audio names from the game/*.rpy scripts. Every file is checked against
Content-Length and its magic bytes. Nothing from the download is executed.

Deliberately not fetched: service-worker.js (removed before hosting, see pitfalls #11),
index.html.symbols (wasm debug symbols), pwa_catalog.json (recreated for the hosted set).
First used for the-puppet-complex (2026-12-26).
"""
import concurrent.futures
import io
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

argv = sys.argv[1:]
REFERER = None
if "--referer" in argv:
    at = argv.index("--referer")
    REFERER = argv[at + 1]
    del argv[at:at + 2]
POSITIONAL = [a for a in argv if not a.startswith("--")]
DEST, BASE = POSITIONAL[0], POSITIONAL[1].rstrip("/")
SKIP_EXISTING = "--missing-only" in argv  # only fetch files that are absent locally
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
PROXY = "http://127.0.0.1:7890"
ICON_SIZES = ("72x72", "96x96", "128x128", "144x144", "152x152", "192x192", "384x384", "512x512")
CORE = ["index.html", "renpy-pre.js", "renpy.js", "renpy.wasm", "renpy.data",
        "game.zip", "web-presplash.jpg", "manifest.json"] + \
       [f"icons/icon-{s}.png" for s in ICON_SIZES] + \
       [f"icons/icon-{s}-maskable.png" for s in ICON_SIZES]
# Files that are fetched on demand but are neither images nor audio (movies above all)
# do not show up in index.html or the placeholder list. pwa_catalog.json at the build
# root is the authoritative list of every hosted file: diff it against what you have.

_openers = {}


def opener(use_proxy):
    if use_proxy not in _openers:
        handlers = [urllib.request.ProxyHandler({"http": PROXY, "https": PROXY})] if use_proxy else [urllib.request.ProxyHandler({})]
        op = urllib.request.build_opener(*handlers)
        op.addheaders = [("User-Agent", UA)] + ([("Referer", REFERER)] if REFERER else [])
        _openers[use_proxy] = op
    return _openers[use_proxy]


def fetch(path):
    """GET <base>/<path>; returns (bytes, content_length_or_None, via_proxy)."""
    url = BASE + "/" + urllib.parse.quote(path, safe="/")
    err = None
    for attempt in range(8):
        use_proxy = attempt >= 3  # direct first, fall back to the local proxy if it keeps failing
        try:
            with opener(use_proxy).open(url, timeout=180) as r:
                data = r.read()
                return data, r.headers.get("Content-Length"), use_proxy
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None, "404", use_proxy
            err = e
        except Exception as e:
            err = e
        time.sleep(1.5 * (attempt + 1))
    raise IOError(f"{path}: {err}")


MAGIC = {
    ".png": b"\x89PNG\r\n\x1a\n", ".webp": b"RIFF", ".ogg": b"OggS", ".wasm": b"\x00asm",
    ".zip": b"PK\x03\x04", ".jpg": b"\xff\xd8\xff", ".mp3": (b"ID3", b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"),
    ".data": bytes.fromhex("cb0d0d0a"),  # Emscripten package header
    ".webm": bytes.fromhex("1a45dfa3"),  # EBML header
}


def save(path, data):
    full = os.path.join(DEST, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    with open(full, "wb") as fh:
        fh.write(data)


def check(path, data):
    ext = os.path.splitext(path)[1].lower()
    if not data:
        return "empty"
    # Ren'Py's default presplash is PNG data under a .jpg name.
    if ext == ".jpg" and data.startswith(MAGIC[".png"]):
        return None
    m = MAGIC.get(ext)
    if not m:
        return None
    ok = data.startswith(m) if isinstance(m, bytes) else any(data.startswith(x) for x in m)
    if ext == ".webp" and ok:
        ok = data[8:12] == b"WEBP"
    return None if ok else f"bad magic {data[:8].hex()}"


def remote_paths(zf):
    images = [n[len("_placeholders/"):] for n in zf.namelist() if n.startswith("_placeholders/") and not n.endswith("/")]
    audio = set()
    pat = re.compile(r"""["'](audio/[A-Za-z0-9_./-]+\.(?:ogg|mp3|wav|opus))["']""", re.I)
    for n in zf.namelist():
        if n.startswith("game/") and n.endswith((".rpy", ".rpym")):
            for m in pat.finditer(zf.read(n).decode("utf-8", "replace")):
                audio.add(m.group(1))
    return images, sorted(audio - set(images))


def run(label, paths):
    rows, fails = [], []
    if SKIP_EXISTING:
        paths = [p for p in paths if not (os.path.exists(os.path.join(DEST, p)) and os.path.getsize(os.path.join(DEST, p)) > 0)]
        if not paths:
            print(f"[{label}] nothing missing")
            return fails
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fetch, p): p for p in paths}
        for fut in concurrent.futures.as_completed(futs):
            p = futs[fut]
            try:
                data, clen, proxied = fut.result()
            except Exception as e:
                fails.append((p, str(e)[:120]))
                continue
            if data is None:
                rows.append((p, None, clen, False, "404"))
                continue
            bad = check(p, data)
            if clen and clen.isdigit() and int(clen) != len(data):
                # We send no Accept-Encoding, so the body is identity-encoded and its
                # length must match Content-Length; a mismatch means a truncated body.
                bad = bad or f"length {len(data)} != Content-Length {clen}"
            save(p, data)
            rows.append((p, len(data), clen, proxied, bad))
            if bad:
                fails.append((p, bad))
    ok = [r for r in rows if r[1] and not r[4]]
    missing = [r for r in rows if r[1] is None]
    print(f"[{label}] {len(ok)}/{len(paths)} saved ({sum(r[1] for r in ok)} bytes), {len(missing)} 404, {len(fails)} failed", flush=True)
    for r in missing:
        print("   404:", r[0], "(commented-out references in the script 404 as well; check before treating as missing)")
    for r in fails:
        print("   FAIL:", r)
    return fails


t0 = time.time()
fails = run("core", CORE)
zbytes = open(os.path.join(DEST, "game.zip"), "rb").read()
images, audio = remote_paths(zipfile.ZipFile(io.BytesIO(zbytes)))
print(f"remote: {len(images)} images, {len(audio)} audio candidates", flush=True)
fails += run("images", ["game/" + p for p in images])
fails += run("audio", ["game/" + p for p in audio])
total = sum(os.path.getsize(os.path.join(r, f)) for r, _d, fs in os.walk(DEST) for f in fs if f != ".DS_Store")
count = sum(1 for r, _d, fs in os.walk(DEST) for f in fs if f != ".DS_Store")
print(f"done in {time.time() - t0:.0f}s: {count} files, {total} bytes ({total/1048576:.2f} MiB); failures: {len(fails)}")
print("Next: diff the local set against <base>/pwa_catalog.json (the build's own file manifest) for on-demand files that are not images or audio.")
sys.exit(1 if fails else 0)
