"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, X, Save, Loader2, Sparkles } from "lucide-react";

interface PickGame {
  id: string;
  title: string;
  slug: string;
  thumbnail_url: string | null;
  is_published: boolean;
}

interface Pick {
  position: number;
  game: PickGame | null;
  blurb: string;
}

const PICK_COUNT = 12;

export default function AdminHomePicks() {
  const [picks, setPicks] = useState<Pick[]>([]); // working copy being edited
  const [saved, setSaved] = useState<Pick[]>([]); // last persisted state
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [activeSlot, setActiveSlot] = useState<number | null>(null); // slot whose picker is open
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickGame[]>([]);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);

  const loadPicks = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/home-picks");
    const json = await res.json();
    const rows: Pick[] = Array.isArray(json.picks) ? json.picks : [];
    const current = Array.from({ length: PICK_COUNT }, (_, i) => {
      const row = rows.find((r) => r.position === i + 1);
      return { position: i + 1, game: row?.game ?? null, blurb: row?.blurb ?? "" };
    });
    setPicks(current);
    setSaved(current);
    setLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => { void loadPicks(); });
  }, [loadPicks]);

  useEffect(() => {
    if (activeSlot === null) return;
    const seq = ++searchSeq.current;
    const trimmed = query.trim();
    // Debounced (or immediate for an empty query reset) and entirely inside
    // the timer callback so no state updates synchronously in the effect.
    const timer = setTimeout(async () => {
      if (!trimmed) { setResults([]); setSearching(false); return; }
      setSearching(true);
      const res = await fetch("/api/admin/games?q=" + encodeURIComponent(trimmed));
      const json = await res.json();
      if (searchSeq.current === seq) {
        setResults((json.data || []).slice(0, 6));
        setSearching(false);
      }
    }, trimmed ? 250 : 0);
    return () => clearTimeout(timer);
  }, [activeSlot, query]);

  const dirty = JSON.stringify(picks) !== JSON.stringify(saved);

  function assign(slotIndex: number, game: PickGame) {
    setPicks((prev) => prev.map((pick, i) => (
      i === slotIndex
        ? { ...pick, game, blurb: pick.blurb }
        : pick.game?.id === game.id ? { ...pick, game: null } : pick
    )));
    setActiveSlot(null);
    setQuery("");
    setResults([]);
    setNotice(null);
  }

  function clearSlot(slotIndex: number) {
    setPicks((prev) => prev.map((pick, i) => (i === slotIndex ? { ...pick, game: null, blurb: "" } : pick)));
    setNotice(null);
  }

  function setBlurb(slotIndex: number, blurb: string) {
    setPicks((prev) => prev.map((pick, i) => (i === slotIndex ? { ...pick, blurb } : pick)));
    setNotice(null);
  }

  async function save() {
    setSaving(true);
    setNotice(null);
    const payload = { picks: picks.filter((pick) => pick.game).map((pick) => ({ position: pick.position, game_id: pick.game!.id, blurb: pick.blurb })) };
    const res = await fetch("/api/admin/home-picks", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      setNotice({ kind: "error", text: json.error || "Save failed" });
    } else {
      setNotice({ kind: "ok", text: "Saved. The Featured games strip refreshes right away." });
      await loadPicks();
    }
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Sparkles className="h-6 w-6" /> Home Picks</h1>
        <p className="text-sm text-muted-foreground">
          Curate the homepage “Featured games” strip: up to {PICK_COUNT} ordered picks. A pick that is already on screen in
          a row above gives way to another game playable on PlayBloo. The blurb is a note for editors; it is not shown on
          the homepage. Unfilled positions don&apos;t render, unpublished games stay hidden.
        </p>
      </div>

      {loading ? (
        <div className="rounded-xl border bg-card py-10 text-center text-sm text-muted-foreground">Loading…</div>
      ) : (
        <div className="space-y-3">
          {picks.map((pick, i) => (
            <div key={pick.position} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant={pick.game ? "default" : "secondary"} className="shrink-0">#{pick.position}</Badge>
                {pick.game ? (
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md border bg-secondary">
                      {pick.game.thumbnail_url && (
                        <Image src={pick.game.thumbnail_url} alt="" fill unoptimized className="object-cover" sizes="80px" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{pick.game.title}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        /game/{pick.game.slug}
                        {!pick.game.is_published && <span className="ml-2 text-destructive">draft — hidden on the homepage</span>}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 text-sm text-muted-foreground">Empty — not rendered</div>
                )}
                <div className="flex shrink-0 items-center gap-2">
                  {pick.game && (
                    <Button variant="ghost" size="icon" title="Clear slot" onClick={() => clearSlot(i)}><X className="h-4 w-4" /></Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => { setActiveSlot(activeSlot === i ? null : i); setQuery(""); setResults([]); }}
                  >
                    <Search className="mr-1.5 h-3.5 w-3.5" /> {pick.game ? "Replace" : "Pick a game"}
                  </Button>
                </div>
              </div>

              {pick.game && (
                <div className="mt-3">
                  <Input
                    value={pick.blurb}
                    maxLength={120}
                    placeholder="Note for editors, not shown on the homepage — e.g. “Drive carefully: the egg is very fragile.”"
                    onChange={(e) => setBlurb(i, e.target.value)}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">{pick.blurb.length}/120 characters</p>
                </div>
              )}

              {activeSlot === i && (
                <div className="mt-3 border-t pt-3">
                  <div className="relative max-w-md">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      autoFocus
                      placeholder="Search by title or slug…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="mt-2 space-y-1">
                    {searching && <div className="px-1 py-2 text-sm text-muted-foreground"><Loader2 className="mr-2 inline h-3.5 w-3.5 animate-spin" />Searching…</div>}
                    {!searching && query.trim() && results.length === 0 && (
                      <div className="px-1 py-2 text-sm text-muted-foreground">No games match “{query.trim()}”.</div>
                    )}
                    {!searching && results.map((game) => (
                      <button
                        key={game.id}
                        type="button"
                        onClick={() => assign(i, game)}
                        className="flex w-full items-center gap-3 rounded-lg border bg-background p-2 text-left transition-colors hover:border-primary/60"
                      >
                        <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-md border bg-secondary">
                          {game.thumbnail_url && (
                            <Image src={game.thumbnail_url} alt="" fill unoptimized className="object-cover" sizes="64px" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{game.title}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            /game/{game.slug}{!game.is_published && <span className="ml-2 text-destructive">draft</span>}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {notice && (
        <div
          className={`rounded-lg p-3 text-sm ${
            notice.kind === "ok"
              ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600"
              : "border-destructive/20 bg-destructive/10 text-destructive"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving || loading || !dirty}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saving ? "Saving…" : "Save picks"}
        </Button>
        {dirty && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
      </div>
    </div>
  );
}
