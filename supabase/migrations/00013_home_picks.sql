-- The "Featured games" strip moves from a hard-coded list (HOME_PICKS in
-- priority-pages.ts) to an admin-curated table: 12 ordered picks, each with
-- a one-line editorial blurb. Seeded from the static list so the homepage
-- renders identically the moment the migration lands; the app falls back to
-- that same static list until the table exists.
CREATE TABLE IF NOT EXISTS public.home_picks (
  position INT PRIMARY KEY CHECK (position BETWEEN 1 AND 12),
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  blurb TEXT NOT NULL DEFAULT '' CHECK (char_length(blurb) <= 200),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.home_picks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read home picks"
  ON public.home_picks FOR SELECT USING (true);

-- Seed only an empty table so re-running never clobbers admin edits.
INSERT INTO public.home_picks (position, game_id, blurb)
SELECT v.position, g.id, v.blurb
FROM (
  VALUES
    (1,  'last-flag-standing',      'Capture-the-flag brawls vs bots and friends.'),
    (2,  'escape-road-3',           'The third Escape Road chase — play it right here.'),
    (3,  'eggy-car',                'Drive carefully: the egg is very fragile.'),
    (4,  'wave-rider',              'Timing-based riding, increasingly mean surf.'),
    (5,  'odio-el-chocolate',       'A bite-sized Spanish indie, runs in-browser.'),
    (6,  'color-block-jam',         'Sort-and-slide puzzles with a full walkthrough.'),
    (7,  'drift-rush',              'Score-chain drifting against the clock.'),
    (8,  'escape-road-city-2',      'Tighter streets, louder sirens.'),
    (9,  'undead-corridor',         'Horde survival down one long hallway.'),
    (10, 'wheeljumper',             'Precision wheel-flipping platforming.'),
    (11, 'goodbye-doggy',           'A short, kind game about saying goodbye.'),
    (12, 'dearest-darling-dragon',  'Raise the world''s most dangerous sweetheart.')
) AS v(position, slug, blurb)
JOIN public.games g ON g.slug = v.slug
WHERE g.is_published = true
  AND NOT EXISTS (SELECT 1 FROM public.home_picks);
