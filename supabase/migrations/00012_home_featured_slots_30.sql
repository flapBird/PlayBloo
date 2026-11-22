-- The homepage top bar grows from the 1-big-4-small mosaic (5 curated slots)
-- to a six-group strip of 1 big + 4 small covers each: 6 big + 24 small = 30
-- curated positions. Unset positions keep falling back to the trending feed,
-- so applying this migration is safe before any of the new slots are filled.
ALTER TABLE public.home_featured_slots
  DROP CONSTRAINT IF EXISTS home_featured_slots_position_check;

ALTER TABLE public.home_featured_slots
  ADD CONSTRAINT home_featured_slots_position_check CHECK (position BETWEEN 1 AND 30);
