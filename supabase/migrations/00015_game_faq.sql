-- Per-game FAQ shown on the game page: one H3 question per row under a shared
-- H2, with the same pairs emitted as FAQPage JSON-LD. Edited in the admin
-- (game edit page, "FAQ" section) and saved through /api/admin/games, so a
-- change revalidates the game page like any other field and needs no deploy.
-- NULL or an empty array means the page renders no FAQ block.
ALTER TABLE public.games ADD COLUMN IF NOT EXISTS faq JSONB;

COMMENT ON COLUMN public.games.faq IS 'Array of {"question": text, "answer": text} rendered on the game page; NULL or empty = no FAQ block.';

ALTER TABLE public.games DROP CONSTRAINT IF EXISTS games_faq_is_array;
ALTER TABLE public.games
  ADD CONSTRAINT games_faq_is_array CHECK (faq IS NULL OR jsonb_typeof(faq) = 'array');
